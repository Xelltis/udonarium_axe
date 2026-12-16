import { clamp } from '@axe/core/util/clamp';

/** A rectangle lying on the floor of a table, in pixels. */
export interface FloorRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The floor of a table a place for characters is set out on: the room its cells take, and how wide one is, in pixels. */
export interface CastFloor {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
  readonly cellPx: number;
}

/** Where a place for characters is set out: its corner, in pixels, and its sides, in cells. */
export interface CastPlaceRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** How many cells wide a bench is made at the most, however wide the table, so that it is drawn sharp. */
export const WIDEST_BENCH = 40;

/** How many cells deep a place for characters may be made by hand; a bench grows deeper as it fills. */
export const DEEPEST_PLACE = 20;

/** How many cells across and down a stage is made. */
export const STAGE_SIZE = { width: 6, height: 3 } as const;

/**
 * Where a bench is set out: one cell deep along the south edge of the table, a cell clear of it and as
 * wide, in the middle of a table wider than a bench may be. Whatever lies there already, as another
 * bench or a block off the table, is kept clear of by a cell as well, the bench going farther out.
 */
export function benchRect(floor: CastFloor, lying: readonly FloorRect[]): CastPlaceRect {
  const { cellPx } = floor;
  const cols = Math.max(1, Math.round((floor.maxX - floor.minX) / cellPx));
  const width = Math.min(cols, WIDEST_BENCH);
  const x = floor.minX + Math.floor((cols - width) / 2) * cellPx;
  const inWay = lying
    .filter((rect) => rect.x < x + width * cellPx && rect.x + rect.width > x)
    .sort((a, b) => a.y - b.y);
  let y = floor.maxY + cellPx;
  for (const rect of inWay) {
    if (rect.y < y + 2 * cellPx && rect.y + rect.height > y - cellPx) y = Math.max(y, rect.y + rect.height + cellPx);
  }
  return { x, y, width, height: 1 };
}

/**
 * Where a stage is set out: from the cell of a point, across and down, moved in where it would hang
 * over the edge of the table, and no larger than the table.
 */
export function stageRect(floor: CastFloor, at: { readonly x: number; readonly y: number }): CastPlaceRect {
  const { cellPx } = floor;
  const along = (from: number, to: number, side: number, point: number) => {
    const cells = Math.max(1, Math.floor((to - from) / cellPx));
    const length = Math.min(side, cells);
    const first = clamp(Math.floor((point - from) / cellPx), 0, cells - length);
    return { start: from + first * cellPx, length };
  };
  const across = along(floor.minX, floor.maxX, STAGE_SIZE.width, at.x);
  const down = along(floor.minY, floor.maxY, STAGE_SIZE.height, at.y);
  return { x: across.start, y: down.start, width: across.length, height: down.length };
}
