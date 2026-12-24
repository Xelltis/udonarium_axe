import { clamp } from '@axe/core/util/clamp';

const LATTICE_SIDE = 256;
const MASK = LATTICE_SIDE - 1;

export interface ValueNoise {
  at(x: number, y: number): number;
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

/** What `seededRandom` adds to its state before each number it gives. */
const STATE_STEP = 0x6d2b79f5;

/** The number `seededRandom` gives after so many others from a state it starts in, worked out without those others. */
function numberAfter(start: number, others: number): number {
  const state = (start + Math.imul(others + 1, STATE_STEP)) >>> 0;
  let value = Math.imul(state ^ (state >>> 15), 1 | state);
  value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
  return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
}

/**
 * Value noise on a lattice, which is what gives open ground its shape.
 *
 * White noise per cell gives static, and static is not a landscape. Reading a coarse
 * lattice and easing between its corners gives hills and hollows of a chosen size.
 *
 * The corners of the lattice hold the numbers `seededRandom` gives for the seed, row by row, each worked
 * out where it is read: a board reads a few hundred of the lattice's 65536.
 */
export function makeValueNoise(seed: number): ValueNoise {
  const start = Math.floor(Math.abs(seed)) % 4294967296 || 1;
  const corner = (cx: number, cy: number) => numberAfter(start, (cy & MASK) * LATTICE_SIDE + (cx & MASK));

  return {
    at(x: number, y: number): number {
      const x0 = Math.floor(x);
      const y0 = Math.floor(y);
      const fx = smooth(x - x0);
      const fy = smooth(y - y0);
      const top = corner(x0, y0) * (1 - fx) + corner(x0 + 1, y0) * fx;
      const bottom = corner(x0, y0 + 1) * (1 - fx) + corner(x0 + 1, y0 + 1) * fx;
      return top * (1 - fy) + bottom * fy;
    },
  };
}

/**
 * Several octaves of the same noise, each half the size and half the weight of the last.
 *
 * One octave alone is too smooth to read as ground: rolling hills with no detail on them.
 * Too many and the smallest is finer than a cell, which is static rather than detail.
 */
export function fbm(noise: ValueNoise, x: number, y: number, octaves: number): number {
  let total = 0;
  let amplitude = 1;
  let frequency = 1;
  let sum = 0;
  for (let i = 0; i < octaves; i++) {
    total += noise.at(x * frequency, y * frequency) * amplitude;
    sum += amplitude;
    amplitude /= 2;
    frequency *= 2;
  }
  return sum > 0 ? total / sum : 0;
}

/**
 * The same noise, read at a place the noise itself has moved.
 *
 * Read straight, octaves of noise give rounded blobs one inside the next, like the rings on
 * a contour map, and ground made of those reads as a rash rather than as country. Displacing
 * where each point is read by another sample of noise pulls those rings into the folds,
 * peninsulas and inlets that ground actually has - domain warping, after Inigo Quilez.
 */
export function warpedFbm(
  land: ValueNoise,
  drift: ValueNoise,
  x: number,
  y: number,
  octaves: number,
  warp: number
): number {
  const dx = fbm(drift, x, y, 2) - 0.5;
  const dy = fbm(drift, x + 5.2, y + 1.3, 2) - 0.5;
  return fbm(land, x + warp * dx, y + warp * dy, octaves);
}

/** The height two octaves of noise stand over so much of a board, which lie about their middle as a bell does. */
export function levelOfShare(share: number): number {
  const over = clamp(share, 0.001, 0.999);
  return 0.5 + 0.145 * 1.7 * Math.log((1 - over) / over) * 0.62;
}
