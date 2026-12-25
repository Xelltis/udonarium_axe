import type { UvttLine, UvttPoint } from '@axe/domain/map-import/uvtt';

/** How far off one line two stretches may lie and still be one wall, in squares. */
const OFF_LINE = 0.02;
/** How far apart the ends of two stretches on a line may lie and still be one wall, in squares. */
const APART = 0.02;

interface OnLine {
  readonly start: number;
  readonly end: number;
}

/**
 * The fewest walls that stand where these stretches do: those that run on along one line, touching or lying
 * over each other, are one. A tool writes a wall as many short stretches, each of which would be a block of its
 * own on the table.
 */
export function joinedLines(lines: readonly UvttLine[]): UvttLine[] {
  const groups = new Map<string, { origin: UvttPoint; way: UvttPoint; spans: OnLine[] }[]>();
  for (const line of lines) {
    const way = wayOf(line);
    const angle = Math.atan2(way.y, way.x);
    const key = Math.round((angle / Math.PI) * 180);
    const group = [key - 1, key, key + 1]
      .flatMap((near) => groups.get(`${near}`) ?? [])
      .find((held) => liesAlong(held, line));
    const held = group ?? { origin: line.from, way, spans: [] };
    if (!group) groups.set(`${key}`, [...(groups.get(`${key}`) ?? []), held]);
    const [a, b] = [along(held, line.from), along(held, line.to)];
    held.spans.push({ start: Math.min(a, b), end: Math.max(a, b) });
  }
  return [...groups.values()]
    .flat()
    .flatMap(({ origin, way, spans }) =>
      mergedSpans(spans).map(({ start, end }) => ({ from: at(origin, way, start), to: at(origin, way, end) }))
    );
}

/** The way a line runs, one square long and always rightwards, or down where it runs neither way across. */
function wayOf({ from, to }: UvttLine): UvttPoint {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const way = { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
  return way.x < -1e-9 || (Math.abs(way.x) <= 1e-9 && way.y < 0) ? { x: -way.x, y: -way.y } : way;
}

function along({ origin, way }: { origin: UvttPoint; way: UvttPoint }, point: UvttPoint): number {
  return (point.x - origin.x) * way.x + (point.y - origin.y) * way.y;
}

function liesAlong(held: { origin: UvttPoint; way: UvttPoint }, { from, to }: UvttLine): boolean {
  const off = (point: UvttPoint) =>
    Math.abs((point.x - held.origin.x) * held.way.y - (point.y - held.origin.y) * held.way.x);
  return off(from) <= OFF_LINE && off(to) <= OFF_LINE;
}

function at(origin: UvttPoint, way: UvttPoint, distance: number): UvttPoint {
  return { x: origin.x + way.x * distance, y: origin.y + way.y * distance };
}

function mergedSpans(spans: readonly OnLine[]): OnLine[] {
  const merged: OnLine[] = [];
  for (const span of [...spans].sort((a, b) => a.start - b.start)) {
    const last = merged[merged.length - 1];
    if (last && span.start <= last.end + APART)
      merged[merged.length - 1] = { ...last, end: Math.max(last.end, span.end) };
    else merged.push(span);
  }
  return merged;
}
