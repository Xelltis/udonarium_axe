import type { GroundTreadField } from '@axe/domain/tabletop/ground/ground-surface';
import { GROUND_TREADS_PER_CELL, type GroundTread } from '@axe/domain/tabletop/ground/ground-treads';

/** What a stretch of levelled ground is told by on a map: how high it lies, or for a stair or a slope which way it climbs, and where that is written, in cells. */
export type StepMark =
  | { readonly kind: 'height'; readonly x: number; readonly y: number; readonly height: number }
  | {
      readonly kind: 'climb';
      readonly x: number;
      readonly y: number;
      /** The way up, of unit length, and how far the stair or the slope goes along it, in cells. */
      readonly way: { readonly x: number; readonly y: number };
      readonly length: number;
    };

/** The least treads a stretch has to come to for its height to be written on it: half a cell's. */
const LEAST_TREADS = 8;
const SIDES = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

/** Levelled ground that goes on from tread to tread: all of one height, or all of one stair or one slope. */
export interface TreadStretch {
  readonly first: GroundTread;
  readonly stretch: readonly (readonly [a: number, b: number])[];
}

/** The marks of all the levelled ground of a map, one for each stretch of a height and one for each stair and slope. */
export function stepMarksOf(treads: GroundTreadField): StepMark[] {
  return stretchesOf(treads).flatMap(
    ({ first, stretch }) => (isClimb(first) ? climbOf(stretch, treads) : heightOf(stretch, first.height)) ?? []
  );
}

/** The stretches found last, by the very treads they were found in. */
const stretchesFound = new WeakMap<GroundTreadField, readonly TreadStretch[]>();

/** All the stretches of the levelled ground of a map, as far as they lie on the board: past its rim the ground only goes on. */
export function stretchesOf(treads: GroundTreadField): readonly TreadStretch[] {
  const found = stretchesFound.get(treads) ?? stretchesIn(treads);
  stretchesFound.set(treads, found);
  return found;
}

function stretchesIn(treads: GroundTreadField): TreadStretch[] {
  const { i1, j1 } = treads.extent;
  const [i0, j0] = [Math.max(0, treads.extent.i0), Math.max(0, treads.extent.j0)];
  const [across, down] = [i1 - i0 + 1, j1 - j0 + 1];
  // Each tread is read once and taken out as it is met: a map has some hundred thousand of them, gone over as a hand shapes it.
  const left: (GroundTread | null)[] = [];
  for (let b = j0; b <= j1; b++) for (let a = i0; a <= i1; a++) left.push(treads.at(a, b));
  const found: TreadStretch[] = [];
  left.forEach((first, start) => {
    if (!first) return;
    const isFlight = isClimb(first);
    const stretch: [number, number][] = [];
    const waiting = [start];
    left[start] = null;
    while (waiting.length > 0) {
      const at = waiting.pop()!;
      const [i, j] = [at % across, Math.floor(at / across)];
      stretch.push([i + i0, j + j0]);
      for (const [dx, dy] of SIDES) {
        if (i + dx < 0 || j + dy < 0 || i + dx >= across || j + dy >= down) continue;
        const beside = left[at + dy * across + dx];
        if (!beside || isClimb(beside) !== isFlight || beside.sloped !== first.sloped) continue;
        if (!isFlight && beside.height !== first.height) continue;
        left[at + dy * across + dx] = null;
        waiting.push(at + dy * across + dx);
      }
    }
    found.push({ first, stretch });
  });
  return found;
}

/** Whether a tread is of a stair or of a slope. */
function isClimb({ dressed, sloped }: GroundTread): boolean {
  return dressed || !!sloped;
}

/** The middle of the treads given, or the one of them nearest there where that lies outside them. */
function middleOf(stretch: readonly (readonly [number, number])[]): { readonly x: number; readonly y: number } {
  const sum = stretch.reduce(([x, y], [a, b]) => [x + a, y + b], [0, 0]);
  const middle = [sum[0] / stretch.length, sum[1] / stretch.length];
  const nearest = stretch.reduce((best, one) =>
    Math.hypot(one[0] - middle[0], one[1] - middle[1]) < Math.hypot(best[0] - middle[0], best[1] - middle[1])
      ? one
      : best
  );
  const isInside = Math.hypot(nearest[0] - middle[0], nearest[1] - middle[1]) < 1;
  const [a, b] = isInside ? middle : nearest;
  return { x: (a + 0.5) / GROUND_TREADS_PER_CELL, y: (b + 0.5) / GROUND_TREADS_PER_CELL };
}

/** The least and the most something told of the treads of a stretch comes to, which may be more than can be given at once. */
function reachOf(
  stretch: readonly (readonly [number, number])[],
  tell: (tread: readonly [number, number]) => number
): readonly [number, number] {
  let [least, most] = [Infinity, -Infinity];
  for (const tread of stretch) {
    const told = tell(tread);
    [least, most] = [Math.min(least, told), Math.max(most, told)];
  }
  return [least, most];
}

/** The treads of a stretch furthest in from its edge, where there is the most room to write on it. */
function roomiestOf(stretch: readonly (readonly [number, number])[]): readonly (readonly [number, number])[] {
  const [left, right] = reachOf(stretch, ([a]) => a);
  const [top, foot] = reachOf(stretch, ([, b]) => b);
  // With a row and a column round it, for every tread to have one beside it to be asked for.
  const across = right - left + 3;
  const inside = new Uint8Array(across * (foot - top + 3));
  const beside = SIDES.map(([dx, dy]) => dy * across + dx);
  const places = stretch.map(([a, b]) => (b - top + 1) * across + (a - left + 1));
  for (const at of places) inside[at] = 1;
  // Taken off ring by ring from the edge in, each ring found from the one round it, so that every tread is met once.
  let ring = places.filter((at) => beside.some((side) => !inside[at + side]));
  for (const at of ring) inside[at] = 0;
  for (;;) {
    const next: number[] = [];
    for (const at of ring) {
      for (const side of beside) {
        if (!inside[at + side]) continue;
        inside[at + side] = 0;
        next.push(at + side);
      }
    }
    if (next.length < 1) return ring.map((at) => [(at % across) + left - 1, Math.floor(at / across) + top - 1]);
    ring = next;
  }
}

function heightOf(stretch: readonly (readonly [number, number])[], height: number): StepMark | null {
  if (stretch.length < LEAST_TREADS || height === 0) return null;
  return { kind: 'height', ...middleOf(roomiestOf(stretch)), height };
}

/** The way up of a stair or a slope, of unit length, or null for one that climbs no way more than another. */
export function climbWayOf(
  stretch: TreadStretch['stretch'],
  treads: GroundTreadField
): { readonly x: number; readonly y: number } | null {
  let [x, y] = [0, 0];
  for (const [a, b] of stretch) {
    const here = treads.heightAt(a, b)!;
    for (const [dx, dy] of [SIDES[0], SIDES[2]]) {
      const beside = treads.at(a + dx, b + dy);
      if (!beside || !isClimb(beside)) continue;
      x += dx * (beside.height - here);
      y += dy * (beside.height - here);
    }
  }
  const far = Math.hypot(x, y);
  return far < 1e-6 ? null : { x: x / far, y: y / far };
}

function climbOf(stretch: TreadStretch['stretch'], treads: GroundTreadField): StepMark | null {
  const way = climbWayOf(stretch, treads);
  if (!way) return null;
  const [from, to] = reachOf(stretch, ([a, b]) => (a * way.x + b * way.y) / GROUND_TREADS_PER_CELL);
  return { kind: 'climb', ...middleOf(stretch), way, length: to - from + 0.25 };
}
