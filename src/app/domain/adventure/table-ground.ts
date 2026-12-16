import { type BattleGround, GROUND } from '@axe/domain/rules5e/battle-ground';
import { cellCount, type CellGrid, forEachCellInBox } from '@axe/domain/tabletop/fog/cell-grid';
import { terrainBlocksMovement } from '@axe/domain/tabletop/move/blocked-cells';
import { moveCostCells } from '@axe/domain/tabletop/move/move-cost-cells';
import type { TableMoveCost } from '@axe/domain/tabletop/table-move-cost';
import { surfaceOf } from '@axe/domain/tabletop/tabletop-object';
import type { Terrain } from '@axe/domain/tabletop/terrain';
import { terrainBoxOf } from '@axe/domain/tabletop/terrain-box';

/** How tall something has to stand, in cells, to be shot round rather than over. */
const TALL_CELLS = 1;

/**
 * The ground a fight takes place on, read off a table: its walls, its shut doors, what stands in the
 * way, and the ground that is slow to cross.
 *
 * A door that is shut may be opened by whoever has hands for it, and one that is locked is a wall.
 * What keeps nobody's eyes out, a grating or a row of pillars, is seen and shot through; what is no
 * taller than a table is in nobody's way but to walk through.
 */
export function groundOfTable(
  grid: CellGrid,
  terrains: readonly Terrain[],
  slow: readonly TableMoveCost[] = []
): BattleGround {
  const cells = new Uint8Array(cellCount(grid));
  for (const terrain of terrains) {
    const kind = kindOf(terrain);
    if (kind === 0) continue;
    const box = terrainBoxOf(terrain, grid.sizePx);
    forEachCellInBox(grid, box.minX, box.minY, box.maxX, box.maxY, (cell) => (cells[cell] |= kind));
  }
  const costs = moveCostCells(grid, slow);
  if (costs) for (let cell = 0; cell < cells.length; cell++) if (costs[cell] > 0) cells[cell] |= GROUND.rough;
  return { grid, cells };
}

/** The same ground with those of its cells marked out, of the ones asked about, that are dark to eyes not made for it. */
export function darkenGround(
  ground: BattleGround,
  isDark: (cell: number) => boolean,
  asked: Iterable<number> = ground.cells.keys()
): BattleGround {
  const cells = ground.cells.slice();
  for (const cell of asked) {
    if ((cells[cell] & GROUND.solid) === 0 && isDark(cell)) cells[cell] |= GROUND.dark;
  }
  return { grid: ground.grid, cells };
}

function kindOf(terrain: Terrain): number {
  if (surfaceOf(terrain) !== 'floor') return 0;
  const opaque = terrain.hasWall && terrain.blocksSightNow ? GROUND.opaque : 0;
  if (terrain.isDoor) {
    if (terrain.isDoorOpen) return 0;
    return terrain.isDoorLocked ? GROUND.solid | opaque : GROUND.door | opaque;
  }
  if (!terrainBlocksMovement(terrain)) return 0;
  if (opaque) return GROUND.solid | opaque;
  return terrain.height >= TALL_CELLS ? GROUND.solid | GROUND.barred : GROUND.solid;
}
