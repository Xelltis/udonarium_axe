import { type BattleGround, FEET_A_CELL, GROUND } from '@axe/domain/rules5e/battle-ground';
import type { IceOver } from '@axe/domain/rules5e/ice';
import type { CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import type { GameTable } from '@axe/domain/tabletop/game-table';
import { groundFieldOn } from '@axe/domain/tabletop/ground/ground-field';
import { ICE_BEARS_AT } from '@axe/domain/tabletop/ground/ground-over-ice';
import { FLAT_GROUND, groundSurfaceOf } from '@axe/domain/tabletop/ground/ground-surface';
import { landingHeightsOn } from '@axe/domain/tabletop/move/landing-height';
import { waterAreaOf } from '@axe/domain/tabletop/water/ambience-water';
import { standsWet, waterCellsOf } from '@axe/domain/tabletop/water/water-cells';

/**
 * The water standing and running on a table, for the rules to go by: how many feet deep it is in each cell of it, and
 * in which it runs. What is frozen hard enough to stand on is ice to them, thin where there is any open water about in it,
 * and no water; water with floes in it is as cold as ice; and what is less than a foot deep is none of either.
 */
export function watersOfTable(
  grid: CellGrid,
  table: GameTable
): Pick<BattleGround, 'waters' | 'running' | 'ices' | 'icy'> {
  if (!(grid.sizePx > 0)) return {};
  const areas = table.ambiences
    .filter((area) => area.kind === 'water' && area.isVisibleOnTable)
    .map((area) => waterAreaOf(area, grid.sizePx));
  if (areas.length < 1) return {};
  const field = groundFieldOn(table);
  const heights = landingHeightsOn(grid, table.terrains, field ? groundSurfaceOf(field.readChunks()) : FLAT_GROUND);
  const waters = new Map<number, number>();
  const running = new Set<number>();
  const ices = new Map<number, IceOver>();
  const icy = new Set<number>();
  for (const cell of waterCellsOf(grid, areas, (at) => heights[at] ?? 0).values()) {
    const deep = Math.floor(((cell.surfacePx - cell.floorPx) / grid.sizePx) * FEET_A_CELL);
    if (!standsWet(cell) || deep < 1 || cell.index >= heights.length) continue;
    if (cell.ice >= ICE_BEARS_AT) {
      ices.set(cell.index, { deep, ...(cell.ice < 1 ? { thin: true as const } : {}) });
      continue;
    }
    waters.set(cell.index, deep);
    if (cell.flowSpeed > 0) running.add(cell.index);
    if (cell.ice > 0) icy.add(cell.index);
  }
  return {
    ...(waters.size > 0 ? { waters } : {}),
    ...(running.size > 0 ? { running } : {}),
    ...(ices.size > 0 ? { ices } : {}),
    ...(icy.size > 0 ? { icy } : {}),
  };
}

/** The ground of a table with the water and the ice on it, which is hard to go over wherever somebody stands on that. */
export function withWaters(ground: BattleGround, grid: CellGrid, table: GameTable): BattleGround {
  const waters = watersOfTable(grid, table);
  if (!waters.ices) return { ...ground, ...waters };
  const cells = Uint16Array.from(ground.cells);
  for (const cell of waters.ices.keys()) cells[cell] |= GROUND.rough;
  return { ...ground, ...waters, cells };
}
