import type { AgentSquare } from '@axe/application/agent/agent-views.service';

/** The most masks laid over a stretch of the table at once. */
export const MAX_TILED_MASKS = 400;

/** A stretch of squares, its edges the columns and rows counted from 1 that lie in it. */
export interface SquareStretch {
  readonly west: number;
  readonly north: number;
  readonly east: number;
  readonly south: number;
}

/** One mask of a tiling: the square its north-west corner lies in, and how many squares it covers each way. */
export interface MaskTile {
  readonly col: number;
  readonly row: number;
  readonly cols: number;
  readonly rows: number;
}

/** A rectangle of the table, in table pixels, its right and bottom edges left out of it. */
export interface TableRect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** The stretch between two squares at its corners, both in it, whichever way round they are given. */
export function stretchBetween(a: AgentSquare, b: AgentSquare): SquareStretch {
  return {
    west: Math.min(a.col, b.col),
    north: Math.min(a.row, b.row),
    east: Math.max(a.col, b.col),
    south: Math.max(a.row, b.row),
  };
}

/** How many masks of `size` squares a side {@link maskTilesOver} lays over a stretch, counted without laying them out. */
export function maskTileCount(stretch: SquareStretch, size: number): number {
  const across = Math.ceil((stretch.east - stretch.west + 1) / size);
  const down = Math.ceil((stretch.south - stretch.north + 1) / size);
  return across * down;
}

/**
 * The masks that cover a stretch, each `size` squares a side, and smaller along its east and south
 * edges where the stretch runs out first, so that they cover it and nothing beyond it: row by row
 * from the north, each row from the west.
 */
export function maskTilesOver(stretch: SquareStretch, size: number): MaskTile[] {
  const tiles: MaskTile[] = [];
  for (let row = stretch.north; row <= stretch.south; row += size) {
    for (let col = stretch.west; col <= stretch.east; col += size) {
      tiles.push({
        col,
        row,
        cols: Math.min(size, stretch.east - col + 1),
        rows: Math.min(size, stretch.south - row + 1),
      });
    }
  }
  return tiles;
}

/** Whether two rectangles of the table share any of their area; touching at an edge is not sharing. */
export function rectsOverlap(a: TableRect, b: TableRect): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

/**
 * The number a new mask named with a prefix goes on from: one past the largest of the masks already
 * named the prefix followed by a number, and 1 where there is none.
 */
export function nextMaskNumber(prefix: string, names: readonly string[]): number {
  let largest = 0;
  for (const name of names) {
    if (!name.startsWith(prefix)) continue;
    const rest = name.slice(prefix.length);
    if (/^\d+$/.test(rest)) largest = Math.max(largest, Number(rest));
  }
  return largest + 1;
}
