import { cellCenterOf, cellColRow, type CellGrid, type CellPoint } from '@axe/domain/tabletop/fog/cell-grid';
import {
  hexCircumradius,
  hexStartAngle,
  hexVertices,
  isFlatTopGrid,
  isHexGrid,
} from '@axe/domain/tabletop/hex-geometry';

/** The corners of a cell, in table pixels, one after another round it. */
function cornersOf(grid: CellGrid, cell: number): CellPoint[] {
  const { sizePx, type } = grid;
  if (isHexGrid(type)) {
    const { x, y } = cellCenterOf(grid, cell);
    return hexVertices(x, y, hexCircumradius(sizePx), hexStartAngle(isFlatTopGrid(type)));
  }
  const { col, row } = cellColRow(grid, cell);
  const [left, top] = [col * sizePx, row * sizePx];
  return [
    { x: left, y: top },
    { x: left + sizePx, y: top },
    { x: left + sizePx, y: top + sizePx },
    { x: left, y: top + sizePx },
  ];
}

/** Traces the cells given as one path, to be filled. */
export function cellsPath(ctx: CanvasRenderingContext2D, grid: CellGrid, cells: Iterable<number>): void {
  ctx.beginPath();
  for (const cell of cells) {
    cornersOf(grid, cell).forEach(({ x, y }, at) => (at === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();
  }
}

/** Draws a line round cells taken together: the sides no two of them share. */
export function outlineCells(
  ctx: CanvasRenderingContext2D,
  grid: CellGrid,
  cells: Iterable<number>,
  stroke: string,
  width = Math.max(2, grid.sizePx / 16)
): void {
  const sides = new Map<string, readonly [CellPoint, CellPoint]>();
  for (const cell of cells) {
    const corners = cornersOf(grid, cell);
    corners.forEach((from, at) => {
      const to = corners[(at + 1) % corners.length];
      const middle = `${Math.round(from.x + to.x)},${Math.round(from.y + to.y)}`;
      if (!sides.delete(middle)) sides.set(middle, [from, to]);
    });
  }
  ctx.beginPath();
  for (const [from, to] of sides.values()) {
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
  }
  ctx.strokeStyle = stroke;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.stroke();
}
