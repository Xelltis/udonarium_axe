import { seededRandom } from '@axe/core/util/seeded-random';

/** How many pixels across the tile of noise is. */
export const WEATHER_NOISE_PX = 256;

/** One kind of noise: how many cells across its coarsest layer is, where its chance starts and how many layers it has. */
interface Noise {
  readonly cells: number;
  readonly seed: number;
  readonly layers: number;
}

/** What each channel of the tile holds: wide clouds, finer ones, the finest, and soft lone patches. */
const CHANNELS: readonly Noise[] = [
  { cells: 4, seed: 11, layers: 5 },
  { cells: 8, seed: 77, layers: 5 },
  { cells: 16, seed: 5, layers: 4 },
  { cells: 3, seed: 201, layers: 3 },
];
/** How much each finer layer adds beside the one before it. */
const FINER = 0.55;
/** How far the noise is spread out from its middle, so its clouds and its gaps are told apart. */
const SPREAD = 1.9;

/**
 * A tile of cloudy noise that repeats without a seam, four kinds of it in the four channels of its
 * pixels, for the clouds of fog, the drifts of snow and everything of the weather that is uneven.
 */
export function weatherNoiseTile(): Uint8Array {
  const size = WEATHER_NOISE_PX;
  const pixels = new Uint8Array(size * size * 4);
  CHANNELS.forEach(({ cells, seed, layers }, channel) => {
    const sum = new Float32Array(size * size);
    let whole = 0;
    let share = 0.5;
    for (let layer = 0; layer < layers; layer++, share *= FINER) {
      addLattice(sum, size, cells * 2 ** layer, seed + layer * 31, share);
      whole += share;
    }
    for (let at = 0; at < sum.length; at++) {
      const spread = (sum[at] / whole - 0.5) * SPREAD + 0.5;
      pixels[at * 4 + channel] = Math.round(Math.min(Math.max(spread, 0), 1) * 255);
    }
  });
  return pixels;
}

/** Adds one layer of noise to a tile: chance at the corners of a lattice, eased between them and round the edges. */
function addLattice(sum: Float32Array, size: number, cells: number, seed: number, share: number): void {
  const random = seededRandom(seed);
  const corners = Float32Array.from({ length: cells * cells }, random);
  const left = new Int32Array(size);
  const eased = new Float32Array(size);
  for (let at = 0; at < size; at++) {
    const along = (at / size) * cells;
    left[at] = Math.floor(along);
    const through = along - left[at];
    eased[at] = through * through * (3 - 2 * through);
  }
  for (let y = 0; y < size; y++) {
    const above = left[y] * cells;
    const below = ((left[y] + 1) % cells) * cells;
    for (let x = 0; x < size; x++) {
      const near = left[x];
      const far = (near + 1) % cells;
      const top = corners[above + near] + (corners[above + far] - corners[above + near]) * eased[x];
      const foot = corners[below + near] + (corners[below + far] - corners[below + near]) * eased[x];
      sum[y * size + x] += (top + (foot - top) * eased[y]) * share;
    }
  }
}
