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

/** All the stretches of the levelled ground of a map. */
export function stretchesOf(treads: GroundTreadField): TreadStretch[] {
  const { i0, j0, i1, j1 } = treads.extent;
  const seen = new Set<number>();
  const across = i1 - i0 + 1;
  const keyOf = (a: number, b: number) => (b - j0) * across + (a - i0);
  const found: TreadStretch[] = [];
  for (let b = j0; b <= j1; b++) {
    for (let a = i0; a <= i1; a++) {
      if (seen.has(keyOf(a, b))) continue;
      const first = treads.at(a, b);
      if (!first) continue;
      const stretch: [number, number][] = [];
      const waiting: [number, number][] = [[a, b]];
      seen.add(keyOf(a, b));
      while (waiting.length > 0) {
        const [x, y] = waiting.pop()!;
        stretch.push([x, y]);
        for (const [dx, dy] of SIDES) {
          const [nx, ny] = [x + dx, y + dy];
          if (nx < i0 || ny < j0 || nx > i1 || ny > j1 || seen.has(keyOf(nx, ny))) continue;
          const beside = treads.at(nx, ny);
          if (!beside || isClimb(beside) !== isClimb(first) || beside.sloped !== first.sloped) continue;
          if (!isClimb(first) && beside.height !== first.height) continue;
          seen.add(keyOf(nx, ny));
          waiting.push([nx, ny]);
        }
      }
      found.push({ first, stretch });
    }
  }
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

/** The treads of a stretch furthest in from its edge, where there is the most room to write on it. */
function roomiestOf(stretch: readonly (readonly [number, number])[]): readonly (readonly [number, number])[] {
  let inner = stretch;
  for (;;) {
    const kept = new Set(inner.map(([a, b]) => `${a},${b}`));
    const next = inner.filter(([a, b]) => SIDES.every(([dx, dy]) => kept.has(`${a + dx},${b + dy}`)));
    if (next.length < 1) return inner;
    inner = next;
  }
}

function heightOf(stretch: readonly (readonly [number, number])[], height: number): StepMark | null {
  if (stretch.length < LEAST_TREADS || height === 0) return null;
  return { kind: 'height', ...middleOf(roomiestOf(stretch)), height };
}

function climbOf(stretch: readonly (readonly [number, number])[], treads: GroundTreadField): StepMark | null {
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
  if (far < 1e-6) return null;
  const way = { x: x / far, y: y / far };
  const reach = stretch.map(([a, b]) => (a * way.x + b * way.y) / GROUND_TREADS_PER_CELL);
  return { kind: 'climb', ...middleOf(stretch), way, length: Math.max(...reach) - Math.min(...reach) + 0.25 };
}
