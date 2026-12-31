/** A point on the board. */
interface Point {
  readonly x: number;
  readonly y: number;
}

/** How near the line of a side a point is to be on it. */
const ON_LINE = 1e-6;

/** How far to the inner side of one of its edges, told by the corner it runs from, of a convex outline running clockwise on the screen a point lies. */
export function insideOf(outline: readonly Point[], at: number, { x, y }: Point): number {
  const a = outline[at];
  const b = outline[(at + 1) % outline.length];
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  return ((b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x)) / Math.max(1e-9, length);
}

/** Whether a point lies within a convex outline, no less far in than the margin. */
export function isWithin(outline: readonly Point[], point: Point, margin = 0): boolean {
  return outline.every((_, at) => insideOf(outline, at, point) >= margin);
}

/** What of a convex polygon lies on the side of a line `sideOf` is not below nought on. */
function keptBeside(polygon: readonly Point[], sideOf: (point: Point) => number): Point[] {
  const kept: Point[] = [];
  polygon.forEach((from, k) => {
    const to = polygon[(k + 1) % polygon.length];
    const [a, b] = [sideOf(from), sideOf(to)];
    if (a >= -ON_LINE) kept.push(from);
    if ((a > ON_LINE && b < -ON_LINE) || (a < -ON_LINE && b > ON_LINE)) {
      const t = a / (a - b);
      kept.push({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t });
    }
  });
  return kept;
}

/** What of a convex polygon lies within a convex outline. */
export function cutTo(outline: readonly Point[], polygon: readonly Point[]): Point[] {
  let kept = [...polygon];
  for (let at = 0; at < outline.length && kept.length > 0; at++) {
    kept = keptBeside(kept, (point) => insideOf(outline, at, point));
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
  if (areaOf(cutTo(outline, polygon)) <= least) return [polygon];
  let fewest: (readonly Point[])[] | null = null;
  for (let first = 0; first < outline.length; first++) {
    const pieces: (readonly Point[])[] = [];
    let rest: Point[] = [...polygon];
    for (let k = 0; k < outline.length && rest.length > 2; k++) {
      const side = (first + k) % outline.length;
      const beyond = keptBeside(rest, (point) => -insideOf(outline, side, point));
      if (beyond.length > 2 && areaOf(beyond) > least) pieces.push(beyond);
      rest = keptBeside(rest, (point) => insideOf(outline, side, point));
    }
    if (!fewest || pieces.length < fewest.length) fewest = pieces;
  }
  return fewest ?? [];
}

/** What of a line lies within a convex outline, or null where none of it does. */
export function lineWithin(outline: readonly Point[], from: Point, to: Point): readonly [Point, Point] | null {
  let [t0, t1] = [0, 1];
  for (let at = 0; at < outline.length; at++) {
    const [a, b] = [insideOf(outline, at, from), insideOf(outline, at, to)];
    if (a < 0 && b < 0) return null;
    if (a < 0) t0 = Math.max(t0, a / (a - b));
    else if (b < 0) t1 = Math.min(t1, a / (a - b));
  }
  if (t1 - t0 < 1e-3) return null;
  const at = (t: number): Point => ({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t });
  return [at(t0), at(t1)];
}
