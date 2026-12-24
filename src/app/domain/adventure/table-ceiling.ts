import { type BattleGround, FEET_A_CELL } from '@axe/domain/rules5e/battle-ground';
import { enclosedCells } from '@axe/domain/tabletop/first-person/first-person-roof';
import type { CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import { blockedByTerrain } from '@axe/domain/tabletop/move/blocked-cells';
import { pieceModelOf } from '@axe/domain/tabletop/piece-model';
import { surfaceOf } from '@axe/domain/tabletop/tabletop-object';
import type { Terrain } from '@axe/domain/tabletop/terrain';
import { terrainTopPx } from '@axe/domain/tabletop/terrain-height';

/**
 * The ceiling over a table that is not out of doors, for the rules to go by: over all the ground its walls and its
 * doors shut in, as high as the tallest of those walls. It is where the first-person view has its roof (see
 * `firstPersonRoofOf`), so that what comes up against it does so where the players see it.
 */
export function ceilingOfTable(grid: CellGrid, terrains: readonly Terrain[]): Pick<BattleGround, 'ceiling'> {
  const walls = terrains.filter((one) => isWall(one) && !pieceModelOf(one));
  const highest = walls.reduce((top, one) => (one.hasWall ? Math.max(top, terrainTopPx(one, grid.sizePx)) : top), 0);
  if (!(highest > 0) || !(grid.sizePx > 0)) return {};
  const cells = enclosedCells(
    grid,
    blockedByTerrain(grid, walls, () => true)
  );
  return cells.isEmpty ? {} : { ceiling: { high: (highest / grid.sizePx) * FEET_A_CELL, cells } };
}

function isWall(terrain: Terrain): boolean {
  return surfaceOf(terrain) === 'floor' && (terrain.hasWall || terrain.isDoor);
}
