/** A point on the board. */
interface Point {
  readonly x: number;
  readonly y: number;
}

/** How near the line of a side a point is to be on it. */
const ON_LINE = 1e-6;

/** A side of an outline by how far to the inner side of it a point lies: so much for each step across and down, and from the start. */
type Side = readonly [across: number, down: number, from: number];

/** The sides of the outlines met so far, each held against thousands of points. */
const sidesFound = new WeakMap<readonly Point[], readonly Side[]>();

/** The sides of a convex outline running clockwise on the screen, each from the corner of its place to the next. */
export function sidesOf(outline: readonly Point[]): readonly Side[] {
  const found = sidesFound.get(outline);
  if (found) return found;
  const sides = outline.map(({ x, y }, at): Side => {
    const next = outline[(at + 1) % outline.length];
    const length = Math.max(1e-9, Math.hypot(next.x - x, next.y - y));
    const [across, down] = [(y - next.y) / length, (next.x - x) / length];
    return [across, down, -x * across - y * down];
  });
  sidesFound.set(outline, sides);
  return sides;
}

/** How far to the inner side of a side a point lies. */
function insideOf([across, down, from]: Side, { x, y }: Point): number {
  return across * x + down * y + from;
}

/** Whether a point lies within a convex outline, no less far in than the margin. */
export function isWithin(outline: readonly Point[], point: Point, margin = 0): boolean {
  for (const side of sidesOf(outline)) if (insideOf(side, point) < margin) return false;
  return true;
}

/** What of a convex polygon lies to the inner side of a side, or to the outer where `sign` is less than nought. */
function keptBeside(polygon: readonly Point[], side: Side, sign: 1 | -1): Point[] {
  const kept: Point[] = [];
  let from = polygon[polygon.length - 1];
  let a = insideOf(side, from) * sign;
  for (const to of polygon) {
    const b = insideOf(side, to) * sign;
    if ((a > ON_LINE && b < -ON_LINE) || (a < -ON_LINE && b > ON_LINE)) {
      const t = a / (a - b);
      kept.push({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t });
    }
    if (b >= -ON_LINE) kept.push(to);
    [from, a] = [to, b];
  }
  return kept;
}

/** What of a convex polygon lies within a convex outline. */
export function cutTo(outline: readonly Point[], polygon: readonly Point[]): readonly Point[] {
  let kept = polygon;
  for (const side of sidesOf(outline)) {
    if (kept.length < 1) return kept;
    kept = keptBeside(kept, side, 1);
  }
  return kept;
}

/** How much of the board a polygon covers. */
export function areaOf(polygon: readonly Point[]): number {
  return Math.abs(
    polygon.reduce((sum, { x, y }, at) => {
      const next = polygon[(at + 1) % polygon.length];
      return sum + x * next.y - next.x * y;
    }, 0) / 2
  );
}

/**
 * What of a convex polygon lies out of a convex outline, in as few convex pieces as it is cut into along the sides of
 * that, none smaller than `least`: the very polygon where the outline takes no more than that of it.
 */
export function cutOut(outline: readonly Point[], polygon: readonly Point[], least: number): (readonly Point[])[] {
  const sides = sidesOf(outline);
  if (sides.some((side) => polygon.every((point) => insideOf(side, point) <= ON_LINE))) return [polygon];
  if (polygon.every((point) => isWithin(outline, point))) return [];
  if (areaOf(cutTo(outline, polygon)) <= least) return [polygon];
  let fewest: (readonly Point[])[] | null = null;
  for (let first = 0; first < sides.length; first++) {
    const pieces: (readonly Point[])[] = [];
    let rest = polygon;
    for (let k = 0; k < sides.length && rest.length > 2; k++) {
      const side = sides[(first + k) % sides.length];
      const beyond = keptBeside(rest, side, -1);
      if (beyond.length > 2 && areaOf(beyond) > least) pieces.push(beyond);
      rest = keptBeside(rest, side, 1);
    }
    if (!fewest || pieces.length < fewest.length) fewest = pieces;
  }
  return fewest ?? [];
}

/** What of a line lies within a convex outline, or null where none of it does. */
export function lineWithin(outline: readonly Point[], from: Point, to: Point): readonly [Point, Point] | null {
  let [t0, t1] = [0, 1];
  for (const side of sidesOf(outline)) {
    const [a, b] = [insideOf(side, from), insideOf(side, to)];
    if (a < 0 && b < 0) return null;
    if (a < 0) t0 = Math.max(t0, a / (a - b));
    else if (b < 0) t1 = Math.min(t1, a / (a - b));
  }
  if (t1 - t0 < 1e-3) return null;
  const at = (t: number): Point => ({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t });
  return [at(t0), at(t1)];
}
