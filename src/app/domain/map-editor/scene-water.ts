import { ambienceColorOf, ambienceKindOf } from '@axe/domain/effect/ambience/ambience-kind';
import { cellCenterOf, type CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import type { AmbienceBlock } from '@axe/domain/tabletop/function-paint';
import type { GroundSurface } from '@axe/domain/tabletop/ground/ground-surface';
import { blockOrigin } from '@axe/domain/tabletop/map-grid';
import { type WaterArea, waterCellsOf } from '@axe/domain/tabletop/water/water-cells';
import { waterFallsOf } from '@axe/domain/tabletop/water/water-falls';
import { waterGridOver } from '@axe/domain/tabletop/water/water-grid';
import { waterShoreOf } from '@axe/domain/tabletop/water/water-shore';
import { waterSidesOf } from '@axe/domain/tabletop/water/water-sides';
import { tableWaterOf, type TableWorldWater } from '@axe/domain/tabletop/world/table-water';

/** Where a look over the ground lies, in table pixels, as the block of it laid on a table would. */
export function lookBoxOf({ col, row, width, height }: AmbienceBlock, grid: CellGrid) {
  const { x, y } = blockOrigin({ x: col, y: row, w: width, h: height }, grid);
  return { left: x, top: y, width: width * grid.sizePx, height: height * grid.sizePx };
}

/** The body of water a block of it painted on a map is, standing on the board. */
export function paintedWaterOf(block: AmbienceBlock, grid: CellGrid): WaterArea {
  const { spec } = block;
  return {
    identifier: `painted ${block.col},${block.row}`,
    ...lookBoxOf(block, grid),
    floorPx: 0,
    surfacePx: spec.surfaceHeight * grid.sizePx,
    color: ambienceColorOf(ambienceKindOf(spec.kind, 'water'), spec.color),
    density: spec.density,
    turbidity: spec.turbidity,
    dirt: spec.dirt,
    leaves: spec.leaves,
    flowSpeed: spec.flowSpeed,
    flowDirection: spec.flowDirection,
    ice: spec.ice,
  };
}

/** Bodies of water as a table would be drawn with them, over the ground of a map as it is shaped. */
export function mapWaterOf(
  areas: readonly WaterArea[],
  board: CellGrid,
  ground: GroundSurface,
  moving: boolean
): TableWorldWater {
  const grid = waterGridOver(board, areas);
  const heightAt = (x: number, y: number) => ground.heightAt(x / grid.sizePx, y / grid.sizePx) * grid.sizePx;
  const heightOf = (index: number) => {
    const { x, y } = cellCenterOf(grid, index);
    return heightAt(x, y);
  };
  const cells = waterCellsOf(grid, areas, heightOf);
  if (cells.size < 1) return tableWaterOf(grid, cells, [], [], moving);
  const bankAt = (_: number, x: number, y: number) => heightAt(x, y);
  return tableWaterOf(
    grid,
    cells,
    waterSidesOf(grid, cells, bankAt),
    waterShoreOf(grid, cells, heightOf, bankAt),
    moving,
    null,
    { falls: waterFallsOf(grid, cells), columns: [] }
  );
}
