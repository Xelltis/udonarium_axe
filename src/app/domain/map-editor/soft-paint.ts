import type { SoftStroke } from '@axe/domain/map-editor/scene';
import type { TextureId } from '@axe/domain/media/texture-catalog';

/** How much of each sample of a rectangle of the map a stroke covers, from 0 to 255. */
export interface SoftMask {
  /** The first sample of the rectangle, counted from the corner of the map. */
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly cover: Uint8ClampedArray;
}

/** How many samples a cell is told by along each side. */
export const SOFT_SAMPLES = 16;
/** The narrowest and the widest a soft brush is, in cells from its middle. */
export const LEAST_SOFT_RADIUS = 0.25;
export const MOST_SOFT_RADIUS = 6;

/** How far past its radius a stroke may reach where its edge is broken outward, as a share of the radius. */
const PAST = 0.45;
/** The square the unevenness of the edges comes round again in, in samples. */
const GRAIN = 512;

/** The waves the unevenness is made of: how many of them go into the square, and how much each counts. */
const WAVES: readonly (readonly [number, number])[] = [
  [16, 0.45],
  [40, 0.33],
  [110, 0.22],
];

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

/** Numbers from 0 to 1 at the corners of a square lattice, always the same ones. */
function lattice(across: number, seed: number): Float32Array {
  const values = new Float32Array(across * across);
  for (let i = 0; i < values.length; i++) {
    let mixed = Math.imul(i + seed * 7919, 2654435761);
    mixed = Math.imul(mixed ^ (mixed >>> 15), 2246822519);
    mixed = Math.imul(mixed ^ (mixed >>> 13), 3266489917);
    values[i] = ((mixed ^ (mixed >>> 16)) >>> 0) / 4294967295;
  }
  return values;
}

let grain: Float32Array | null = null;

/** The unevenness of the edges, from 0 to 1, the same on every device and for every map; made once, as it is first asked for. */
function grainOf(): Float32Array {
  if (grain) return grain;
  const made = new Float32Array(GRAIN * GRAIN);
  WAVES.forEach(([across, share], wave) => {
    const values = lattice(across, wave + 1);
    const at = (x: number, y: number) => values[(y % across) * across + (x % across)];
    for (let y = 0; y < GRAIN; y++) {
      const fy = (y / GRAIN) * across;
      const y0 = Math.floor(fy);
      const v = smooth(fy - y0);
      for (let x = 0; x < GRAIN; x++) {
        const fx = (x / GRAIN) * across;
        const x0 = Math.floor(fx);
        const u = smooth(fx - x0);
        const over = at(x0, y0) * (1 - u) + at(x0 + 1, y0) * u;
        const under = at(x0, y0 + 1) * (1 - u) + at(x0 + 1, y0 + 1) * u;
        made[y * GRAIN + x] += (over * (1 - v) + under * v) * share;
      }
    }
  });
  grain = made;
  return made;
}

/** How far past the way of the hand a stroke may cover anything, in cells. */
export function reachOfStroke({ radius }: SoftStroke): number {
  return radius * (1 + PAST);
}

/** How far a point is from the way between two others, squared. */
function farFrom(x: number, y: number, ax: number, ay: number, bx: number, by: number): number {
  const [dx, dy] = [bx - ax, by - ay];
  const long = dx * dx + dy * dy;
  const along = long === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / long));
  const [ox, oy] = [x - ax - dx * along, y - ay - dy * along];
  return ox * ox + oy * oy;
}

/** Whether a point of the map, in cells, lies within the radius of a stroke all along the way of the hand. */
export function isUnderStroke({ points, radius }: SoftStroke, x: number, y: number): boolean {
  const near = radius * radius;
  if (points.length === 2) return farFrom(x, y, points[0], points[1], points[0], points[1]) <= near;
  for (let i = 0; i + 3 < points.length; i += 2) {
    if (farFrom(x, y, points[i], points[i + 1], points[i + 2], points[i + 3]) <= near) return true;
  }
  return false;
}

/** Which of some points strokes were found to cover, by the stroke: how far along its way that was looked at, and up to where. */
const coveredBefore = new WeakMap<
  SoftStroke,
  { points: readonly number[]; radius: number; looked: number; end: string; readonly covered: Set<number> }
>();

/**
 * Which of the points given, two numbers to each, lie under a stroke, by their places among them. A stroke still being
 * painted goes on in the same list, and only what was added to its way since is looked along.
 */
export function pointsUnder(stroke: SoftStroke, points: readonly number[]): ReadonlySet<number> {
  const { points: way, radius } = stroke;
  const endOf = (looked: number) =>
    way
      .slice(0, 2)
      .concat(way.slice(Math.max(0, looked - 2), looked))
      .join();
  let known = coveredBefore.get(stroke);
  const isKnown =
    known?.points === points &&
    known.radius === radius &&
    way.length >= known.looked &&
    known.end === endOf(known.looked);
  if (!known || !isKnown) {
    known = { points, radius, looked: 0, end: '', covered: new Set() };
    coveredBefore.set(stroke, known);
  }
  const { covered } = known;
  const near = radius * radius;
  for (let i = Math.max(0, known.looked - 2); i + 1 < way.length; i += 2) {
    const next = i + 3 < way.length ? i + 2 : i;
    if (next === i && i > 0) break;
    const [ax, ay, bx, by] = [way[i], way[i + 1], way[next], way[next + 1]];
    const [left, right] = [Math.min(ax, bx) - radius, Math.max(ax, bx) + radius];
    const [top, foot] = [Math.min(ay, by) - radius, Math.max(ay, by) + radius];
    for (let at = 0; at < points.length; at += 2) {
      const [x, y] = [points[at], points[at + 1]];
      if (x < left || x > right || y < top || y > foot) continue;
      if (farFrom(x, y, ax, ay, bx, by) <= near) covered.add(at / 2);
    }
  }
  known.looked = way.length;
  known.end = endOf(way.length);
  return covered;
}

/**
 * What a stroke covers of a map so many cells wide and high, or null for one that misses it. Under the middle of the
 * brush all of it is covered; toward the edge it is covered less and less, sooner here and later there. Given a part of
 * the map, in cells, no more of it is told than lies there.
 */
export function softMaskOf(
  stroke: SoftStroke,
  cols: number,
  rows: number,
  within: { readonly x: number; readonly y: number; readonly width: number; readonly height: number } | null = null
): SoftMask | null {
  const { points, radius, rough } = stroke;
  if (points.length < 2) return null;
  const reach = reachOfStroke(stroke);
  const xs = points.filter((_, i) => i % 2 === 0);
  const ys = points.filter((_, i) => i % 2 === 1);
  const part = within ?? { x: 0, y: 0, width: cols, height: rows };
  const first = (all: readonly number[], least: number) =>
    Math.floor(Math.max(0, least, Math.min(...all) - reach) * SOFT_SAMPLES);
  const last = (all: readonly number[], most: number) =>
    Math.ceil(Math.min(most, Math.max(...all) + reach) * SOFT_SAMPLES);
  const [left, top] = [first(xs, part.x), first(ys, part.y)];
  const width = last(xs, Math.min(cols, part.x + part.width)) - left;
  const height = last(ys, Math.min(rows, part.y + part.height)) - top;
  if (width <= 0 || height <= 0) return null;

  // How far each sample is from the way of the hand, squared: from the nearest stretch of it, each looked at only round itself.
  const far = new Float32Array(width * height).fill(Infinity);
  for (let i = 0; i + 1 < points.length; i += 2) {
    const [ax, ay] = [points[i], points[i + 1]];
    const isLast = i + 3 >= points.length;
    if (isLast && points.length > 2) break;
    const [bx, by] = isLast ? [ax, ay] : [points[i + 2], points[i + 3]];
    const x0 = Math.max(0, Math.floor((Math.min(ax, bx) - reach) * SOFT_SAMPLES) - left);
    const x1 = Math.min(width, Math.ceil((Math.max(ax, bx) + reach) * SOFT_SAMPLES) - left);
    const y0 = Math.max(0, Math.floor((Math.min(ay, by) - reach) * SOFT_SAMPLES) - top);
    const y1 = Math.min(height, Math.ceil((Math.max(ay, by) + reach) * SOFT_SAMPLES) - top);
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const d = farFrom((left + x + 0.5) / SOFT_SAMPLES, (top + y + 0.5) / SOFT_SAMPLES, ax, ay, bx, by);
        if (d < far[y * width + x]) far[y * width + x] = d;
      }
    }
  }

  const uneven = grainOf();
  const cover = new Uint8ClampedArray(width * height);
  // A smooth edge fades over a third of the brush; a rough one is cut sharper, along the unevenness.
  const [bite, fade] = [rough * PAST * 2, 0.34 - rough * 0.2];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const away = Math.sqrt(far[y * width + x]) / radius;
      if (away > 1 + PAST) continue;
      const grained = uneven[((top + y) % GRAIN) * GRAIN + ((left + x) % GRAIN)] - 0.5;
      const depth = (1 - fade / 2 + grained * bite - away) / fade + 0.5;
      cover[y * width + x] = smooth(Math.max(0, Math.min(1, depth))) * 255;
    }
  }
  return { left, top, width, height, cover };
}

/** The points of a stroke without those too near the one before them to tell apart, by a share of the width of the brush. */
export function thinnedPoints(points: readonly number[], radius: number): number[] {
  const kept = points.slice(0, 2);
  const least = Math.max(0.05, radius * 0.18);
  for (let i = 2; i + 1 < points.length; i += 2) {
    const isEnd = i + 3 >= points.length;
    const [x, y] = [kept[kept.length - 2], kept[kept.length - 1]];
    if (isEnd || Math.hypot(points[i] - x, points[i + 1] - y) >= least) kept.push(points[i], points[i + 1]);
  }
  return kept.map((value) => Math.round(value * 1000) / 1000);
}

/**
 * Grounds that go into one another out of doors, painted free of the cells unless asked otherwise; what is laid by hand
 * keeps to them.
 */
export const NATURAL_GROUNDS: ReadonlySet<string> = new Set<TextureId>([
  ...(['meadow', 'forest_litter', 'dirt_track', 'rocky_ground', 'marsh_ground'] as const),
  ...(['snow_field', 'sand_ripples', 'fine_gravel', 'lunar_dust', 'red_desert', 'school_yard'] as const),
  ...(['steppe', 'forest', 'desert', 'sand', 'gravel', 'packed_earth', 'black_soil', 'swamp_mud'] as const),
  ...(['rock', 'rock_moss', 'cave_floor', 'lava', 'lava_crust', 'ice', 'blue_ice', 'sea', 'shallows'] as const),
  ...(['poison_pool', 'blood_stone', 'slum_ground', 'rubble_floor'] as const),
]);
