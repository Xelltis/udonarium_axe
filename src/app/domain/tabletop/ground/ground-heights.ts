import { cellCenterOf, cellCount, type CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import type { GroundSurface } from '@axe/domain/tabletop/ground/ground-surface';
import { isSquareGrid } from '@axe/domain/tabletop/move/move-grid';

/**
 * How high the table's raised ground stands under the middle of every cell, blocks left out, or null
 * where the ground is flat everywhere. Kept apart from what lands a piece on the blocks, so that what
 * reads a copy of the table, as the video of a recording does, reads the ground the same way.
 */
export function groundHeightsOn(grid: CellGrid, ground: GroundSurface): Float64Array | null {
  if (ground.isFlat || grid.sizePx <= 0) return null;
  const heights = new Float64Array(cellCount(grid));
  const cellPx = isSquareGrid(grid) ? grid.fine.sizePx : grid.sizePx;
  for (let cell = 0; cell < heights.length; cell++) {
    const centre = cellCenterOf(grid, cell);
    heights[cell] = ground.heightAt(centre.x / cellPx, centre.y / cellPx) * cellPx;
  }
  return heights;
}
