import { cellColRow, CellGrid, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { isHexGrid } from '@axe/domain/tabletop/hex-geometry';

/**
 * The sides between cells a piece may not step across, as a board laid along the line between two
 * squares makes them: each cell may still be stood in, but the step from one to the other is shut.
 */
export class CellWalls {
  private readonly between = new Set<number>();

  constructor(readonly total: number) {}

  /** Whether no side is shut at all. */
  get isEmpty(): boolean {
    return this.between.size < 1;
  }

  /** Shuts the side between two cells, either way across it. */
  close(a: number, b: number): void {
    if (a === b || a < 0 || b < 0 || a >= this.total || b >= this.total) return;
    this.between.add(this.keyOf(a, b));
  }

  /** Whether the side between two cells is shut. */
  closes(a: number, b: number): boolean {
    if (a === b || a < 0 || b < 0 || a >= this.total || b >= this.total) return false;
    return this.between.has(this.keyOf(a, b));
  }

  private keyOf(a: number, b: number): number {
    return Math.min(a, b) * this.total + Math.max(a, b);
  }
}

/**
 * Whether a step from one cell to the next crosses a shut side.
 *
 * A step along a side crosses that side. A step across a corner of squares crosses none of them
 * but squeezes past the corner, which it may only do where one of the two ways round the corner
 * is open: a straight board runs across both, and so does the corner of a room where two boards
 * meet, while the end of a single board leaves one way round it.
 */
export function crossesWall(grid: CellGrid, walls: CellWalls | null, from: number, to: number): boolean {
  if (!walls || walls.isEmpty) return false;
  if (walls.closes(from, to)) return true;
  if (isHexGrid(grid.type)) return false;
  const start = cellColRow(grid, from);
  const end = cellColRow(grid, to);
  const dx = end.col - start.col;
  const dy = end.row - start.row;
  if (Math.abs(dx) !== 1 || Math.abs(dy) !== 1) return false;
  const across = cellIndexOf(grid, start.col + dx, start.row);
  const down = cellIndexOf(grid, start.col, start.row + dy);
  const acrossShut = walls.closes(from, across) || walls.closes(across, to);
  const downShut = walls.closes(from, down) || walls.closes(down, to);
  return acrossShut && downShut;
}
