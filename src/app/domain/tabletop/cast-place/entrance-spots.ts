import type { GameCharacter } from '@axe/domain/character/game-character';
import { isOnStage, pointOffStage, type StageGround } from '@axe/domain/tabletop/cast-place/stage-ground';
import type { CellBits } from '@axe/domain/tabletop/fog/cell-bits';
import { cellCenterOf, cellCount, type CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import { gatherSpotsAround } from '@axe/domain/tabletop/move/gather-cells';
import { pieceCentreOffsetPx } from '@axe/domain/tabletop/move/piece-on-grid';

/** A point of the floor, in pixels. */
export interface FloorPoint {
  readonly x: number;
  readonly y: number;
}

/** The ground pieces come into the scene on. */
export interface EntranceGround {
  readonly grid: CellGrid;
  readonly cellPx: number;
  /** The cells those staying on the table stand in. */
  readonly taken: CellBits;
  /** The stages marked out on the table; where there is any, nobody comes in anywhere else. */
  readonly stages: readonly StageGround[];
  /** How many pieces stand on the stages already. */
  readonly onStages: number;
}

/** Where a piece coming in is set down, by its corner. */
export interface EntranceSpot extends FloorPoint {
  readonly piece: GameCharacter;
}

/**
 * Where pieces coming into the scene stand: in the free cells nearest a point, within the stages where the
 * table has any. One too large for the room left is set down all the same, on the first stage or, on a
 * table with none, at the point itself, since being in the scene says more than standing clear of the rest.
 */
export function entranceSpots(
  ground: EntranceGround,
  pieces: readonly GameCharacter[],
  near: FloorPoint
): EntranceSpot[] {
  const { grid, cellPx, stages } = ground;
  const free = stages.length > 0 ? keptToStages(ground) : ground.taken;
  const start = nearestCell(grid, near, (cell) => stages.length < 1 || !free.get(cell));
  const found = new Map(
    gatherSpotsAround(grid, cellPx, start, pieces, free).map(({ character, x, y }) => [character, { x, y }])
  );
  let squeezed = ground.onStages + found.size;
  return pieces.map((piece) => {
    const spot = found.get(piece);
    if (spot) return { piece, ...spot };
    const half = pieceCentreOffsetPx(piece, cellPx);
    const middle = stages.length > 0 ? cellOfStage(stages[0], squeezed++, cellPx) : near;
    return { piece, x: middle.x - half, y: middle.y - half };
  });
}

/** The cells nobody may be set down in: those taken, and all that no stage marks out. */
function keptToStages({ grid, cellPx, taken, stages }: EntranceGround): CellBits {
  const kept = taken.copy();
  for (let cell = 0; cell < cellCount(grid); cell++) {
    const middle = cellCenterOf(grid, cell);
    if (!stages.some((stage) => isOnStage(stage, middle, cellPx))) kept.set(cell);
  }
  return kept;
}

/** The cell nearest a point among those offered, or -1 where none is. */
function nearestCell(grid: CellGrid, point: FloorPoint, offered: (cell: number) => boolean): number {
  let nearest = -1;
  let least = Infinity;
  for (let cell = 0; cell < cellCount(grid); cell++) {
    if (!offered(cell)) continue;
    const middle = cellCenterOf(grid, cell);
    const apart = (middle.x - point.x) ** 2 + (middle.y - point.y) ** 2;
    if (apart < least) [nearest, least] = [cell, apart];
  }
  return nearest;
}

/** The middle of a cell of a stage counted from its top left along its rows, over again past the last. */
function cellOfStage(stage: StageGround, index: number, cellPx: number): FloorPoint {
  const width = Math.max(1, Math.floor(stage.width));
  const height = Math.max(1, Math.floor(stage.height));
  const at = index % (width * height);
  return pointOffStage(stage, { x: ((at % width) + 0.5) * cellPx, y: (Math.floor(at / width) + 0.5) * cellPx }, cellPx);
}
