/** A point of a map, in squares from its top left corner. */
export interface UvttPoint {
  readonly x: number;
  readonly y: number;
}

/** A straight stretch of something that stands in the way. */
export interface UvttLine {
  readonly from: UvttPoint;
  readonly to: UvttPoint;
}

export interface UvttDoor extends UvttLine {
  readonly isOpen: boolean;
}

export interface UvttLight {
  readonly at: UvttPoint;
  /** How far it shines, in squares. */
  readonly range: number;
  /** As `#rrggbb`, or null where the map says none that can be read. */
  readonly color: string | null;
}

/** A map as a drawing tool writes it for a virtual table: its picture, and what stands in the way on it. */
export interface UvttMap {
  readonly cols: number;
  readonly rows: number;
  readonly pixelsPerSquare: number;
  /** The picture as the file holds it, in base64; empty for a map written without one. */
  readonly picture: string;
  readonly walls: readonly UvttLine[];
  /** The outlines of things that stand on it, as pillars and trees, which a tool writes apart from the walls. */
  readonly things: readonly UvttLine[];
  readonly doors: readonly UvttDoor[];
  readonly lights: readonly UvttLight[];
  /** How many walls, doors and lights could not be read and are left out. */
  readonly skipped: number;
}

/** As many squares as a map may have either way, past which the numbers are taken for a broken file's. */
const MOST_SQUARES = 1000;

/** Reads the text of a map, or answers null where it is none, or says no size that makes sense. */
export function readUvtt(text: string): UvttMap | null {
  const file = parsed(text);
  const size = pointOf(fieldOf(fieldOf(file, 'resolution'), 'map_size'));
  const picture = fieldOf(file, 'image');
  if (!size) return null;
  const cols = Math.round(size.x);
  const rows = Math.round(size.y);
  if (!isSquares(cols) || !isSquares(rows)) return null;

  const origin = pointOf(fieldOf(fieldOf(file, 'resolution'), 'map_origin')) ?? { x: 0, y: 0 };
  // The picture covers the size as written, so what stands on one a little off whole squares is drawn out with it.
  const scale = { x: cols / size.x, y: rows / size.y };
  const place = (value: unknown): UvttPoint | null => {
    const point = pointOf(value);
    return point && { x: (point.x - origin.x) * scale.x, y: (point.y - origin.y) * scale.y };
  };
  let skipped = 0;
  const kept = <T>(values: readonly unknown[], read: (value: unknown) => readonly T[] | null): T[] =>
    values.flatMap((value) => {
      const made = read(value);
      if (!made) skipped += 1;
      return made ?? [];
    });
  const linesOf = (value: unknown) => linesThrough(listOf(value).map(place));

  const map = {
    cols,
    rows,
    pixelsPerSquare: numberOf(fieldOf(fieldOf(file, 'resolution'), 'pixels_per_grid')) ?? 0,
    picture: typeof picture === 'string' ? picture.replace(/^data:[^,]*,/, '') : '',
    walls: kept(listOf(fieldOf(file, 'line_of_sight')), linesOf),
    things: kept(listOf(fieldOf(file, 'objects_line_of_sight')), linesOf),
    doors: kept(listOf(fieldOf(file, 'portals')), (value) => doorOf(value, place)),
    lights: kept(listOf(fieldOf(file, 'lights')), (value) => lightOf(value, place)),
  };
  return { ...map, skipped };
}

/** The stretches between points one after another; null where a point cannot be read or they go nowhere. */
function linesThrough(points: readonly (UvttPoint | null)[]): UvttLine[] | null {
  if (points.length < 2 || points.some((point) => point === null)) return null;
  const lines = points
    .slice(1)
    .map((to, index) => ({ from: points[index]!, to: to! }))
    .filter(({ from, to }) => from.x !== to.x || from.y !== to.y);
  return lines.length > 0 ? lines : null;
}

/** Every opening in a wall is a door here; one written as not closed stands open. */
function doorOf(value: unknown, place: (point: unknown) => UvttPoint | null): UvttDoor[] | null {
  const lines = linesThrough(listOf(fieldOf(value, 'bounds')).map(place));
  if (!lines) return null;
  const isOpen = fieldOf(value, 'closed') === false;
  return [{ from: lines[0].from, to: lines[lines.length - 1].to, isOpen }];
}

function lightOf(value: unknown, place: (point: unknown) => UvttPoint | null): UvttLight[] | null {
  const at = place(fieldOf(value, 'position'));
  const range = numberOf(fieldOf(value, 'range'));
  if (!at || range === null || range <= 0) return null;
  return [{ at, range, color: uvttColorOf(fieldOf(value, 'color')) }];
}

/**
 * A colour as `#rrggbb`. The tools do not agree on where in eight letters the opacity stands: it is taken for
 * the two of them that say wholly opaque, the first where neither or both do. One of them writes the colour as
 * `RGBA(…)` instead, each part out of one.
 */
export function uvttColorOf(value: unknown): string | null {
  const parts = typeof value === 'string' ? /rgba?\(([^)]*)\)/i.exec(value)?.[1].split(',').map(Number) : null;
  if (parts) return colorOfParts(parts);
  const letters = typeof value === 'string' ? value.replace(/^#/, '').toLowerCase() : '';
  if (/^[0-9a-f]{6}$/.test(letters)) return `#${letters}`;
  if (!/^[0-9a-f]{8}$/.test(letters)) return null;
  const opacityIsLast = !letters.startsWith('ff') && letters.endsWith('ff');
  return `#${opacityIsLast ? letters.slice(0, 6) : letters.slice(2)}`;
}

function colorOfParts(parts: readonly number[]): string | null {
  if (parts.length < 3 || !parts.every((part) => part >= 0 && part <= 1)) return null;
  const letters = parts.slice(0, 3).map((part) =>
    Math.round(part * 255)
      .toString(16)
      .padStart(2, '0')
  );
  return `#${letters.join('')}`;
}

function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function fieldOf(value: unknown, name: string): unknown {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>)[name] : undefined;
}

function listOf(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : [];
}

function numberOf(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function pointOf(value: unknown): UvttPoint | null {
  const x = numberOf(fieldOf(value, 'x'));
  const y = numberOf(fieldOf(value, 'y'));
  return x === null || y === null ? null : { x, y };
}

function isSquares(count: number): boolean {
  return count >= 1 && count <= MOST_SQUARES;
}
