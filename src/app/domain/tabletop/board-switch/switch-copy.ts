import { cellCenterOf, cellCount, CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import { forEachMoveNeighbour } from '@axe/domain/tabletop/move/move-neighbours';
import type { RulerEnd } from '@axe/domain/tabletop/ruler/ruler-line';
import { TableRuler } from '@axe/domain/tabletop/table-ruler';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';

/** How many cells the search for room for copies may look at before it gives up on a heavy table. */
const MOST_CELLS_LOOKED_AT = 4096;

/** How far a thing is moved across the table, in table pixels. */
export interface TableShift {
  readonly x: number;
  readonly y: number;
}

/**
 * The cells copies of a thing that is not a piece are set on round a cell, one apiece: the cell
 * itself first and the rest nearest first, as steps across the board are counted on its squares or
 * hexes. Fewer than asked for where the board runs out first; none for a cell off the board.
 */
export function copyCellsAround(grid: CellGrid, start: number, count: number): number[] {
  const total = cellCount(grid);
  if (start < 0 || start >= total || count < 1) return [];
  const cells: number[] = [];
  const seen = new Set<number>([start]);
  let frontier = [start];
  while (frontier.length > 0 && cells.length < count && seen.size <= MOST_CELLS_LOOKED_AT) {
    const next: number[] = [];
    for (const cell of frontier) {
      if (cells.length < count) cells.push(cell);
      forEachMoveNeighbour(grid, cell, (neighbour) => {
        if (seen.has(neighbour)) return;
        seen.add(neighbour);
        next.push(neighbour);
      });
    }
    frontier = next;
  }
  return cells;
}

/**
 * How far a thing is moved to stand on one cell where it stood on another: from the middle of the
 * one to the middle of the other, so a thing keeps where it stands on its cell as it goes, on hexes
 * as on squares. Nothing for a cell off the board.
 */
export function shiftBetweenCells(grid: CellGrid, from: number, to: number): TableShift {
  const total = cellCount(grid);
  if (from < 0 || to < 0 || from >= total || to >= total) return { x: 0, y: 0 };
  const start = cellCenterOf(grid, from);
  const end = cellCenterOf(grid, to);
  return { x: end.x - start.x, y: end.y - start.y };
}

/**
 * Moves a thing laid on the table by so far, as a hand carrying it would: where it stands, and for a
 * ruler each end no piece holds, an end held to a piece going on measuring from wherever it stands.
 * A ruler stands where its first end is (`TableRuler.rulerLine`).
 */
export function shiftThing(thing: TabletopObject, by: TableShift): void {
  if (by.x === 0 && by.y === 0) return;
  const line = thing instanceof TableRuler ? thing.rulerLine : null;
  if (thing instanceof TableRuler && line) {
    const shifted = (end: RulerEnd): RulerEnd => (end.piece ? end : { ...end, x: end.x + by.x, y: end.y + by.y });
    thing.rulerLine = { from: shifted(line.from), to: shifted(line.to) };
    return;
  }
  thing.location = { name: thing.location.name, x: thing.location.x + by.x, y: thing.location.y + by.y };
}
