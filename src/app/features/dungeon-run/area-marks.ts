import { CellBits } from '@axe/domain/tabletop/fog/cell-bits';
import { cellCount, type CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import type { Levels } from '@axe/features/dungeon-run/way-marks';
import { moveRangeOutline, moveRangePolygons } from '@axe/features/tabletop/table-move-range-overlay/move-range-render';
import type { FloorFill, FloorMark, FloorMarkLayer, FloorStroke } from '@axe/ui/tabletop/floor-marks';

/** Cells filled in and edged, each where it is told how, those at each height on a layer of their own. */
export function areaLayers(
  grid: CellGrid,
  cells: readonly number[],
  levels: Levels,
  lift: number,
  edge?: FloorStroke,
  fill?: FloorFill
): FloorMarkLayer[] {
  const byHeight = new Map<number, CellBits>();
  for (const cell of cells) {
    const height = levels(cell);
    const bits = byHeight.get(height) ?? new CellBits(cellCount(grid));
    bits.set(cell);
    byHeight.set(height, bits);
  }
  return [...byHeight].map(([height, bits]) => ({
    heightPx: height + lift,
    marks: [
      ...(fill
        ? moveRangePolygons(grid, bits).map((points): FloorMark => ({ kind: 'line', points, closed: true, fill }))
        : []),
      ...(edge ? moveRangeOutline(grid, bits) : []).map(({ x1, y1, x2, y2 }): FloorMark => ({
        kind: 'line',
        points: [
          { x: x1, y: y1 },
          { x: x2, y: y2 },
        ],
        stroke: edge,
      })),
    ],
  }));
}
