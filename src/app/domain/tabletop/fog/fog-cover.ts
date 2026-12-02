import type { CellBits } from '@axe/domain/tabletop/fog/cell-bits';
import { type CellGrid, cellIndexAt } from '@axe/domain/tabletop/fog/cell-grid';
import { forEachCellUnderTurnedBox } from '@axe/domain/tabletop/terrain-box';

/** The ground the party has walked to on a table with the fog on, cell by cell, as one seat reads it. */
export interface ExploredGround {
  readonly grid: CellGrid;
  readonly explored: CellBits;
}

/**
 * Whether a point of the table lies under ground nobody has walked to yet. Never off the grid, and
 * never where no ground is given, as for the game master or on a table with the fog off.
 */
export function isUnexploredAt(ground: ExploredGround | null, x: number, y: number): boolean {
  if (!ground) return false;
  const index = cellIndexAt(ground.grid, x, y);
  if (index < 0) return false;
  return !ground.explored.get(index);
}

/**
 * Whether the fog lies over the whole of a box laid on the floor and turned about its middle, as a
 * block of terrain or a picture laid there is: no cell whose middle it covers has been walked to, nor,
 * for a box covering the middle of none, the ground under its own middle. The box is given by its
 * corner at the north-west and its size before it was turned, in table pixels.
 */
export function isTurnedBoxUnexplored(
  ground: ExploredGround | null,
  box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
  rotateDeg: number
): boolean {
  if (!ground) return false;
  let covers = false;
  let reached = false;
  forEachCellUnderTurnedBox(ground.grid, box, rotateDeg, (index) => {
    covers = true;
    reached ||= ground.explored.get(index);
  });
  if (covers) return !reached;
  return isUnexploredAt(ground, box.x + box.width / 2, box.y + box.height / 2);
}
