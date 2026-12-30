import { cellCenterOf, cellColRow, type CellGrid, type CellPoint } from '@axe/domain/tabletop/fog/cell-grid';
import {
  hexCircumradius,
  hexStartAngle,
  hexVertices,
  isFlatTopGrid,
  isHexGrid,
} from '@axe/domain/tabletop/hex-geometry';

/** What a hand that builds has to do with the map now. */
export interface RoomMarks {
  /** The room being drawn: the cells its walls go on, those of its floor, and what is written over it of its size. */
  readonly draft: {
    readonly edge: readonly number[];
    readonly inside: readonly number[];
    readonly size: string;
    readonly isTooSmall: boolean;
  } | null;
  /** All of the cells of the room picked, or the one cell of wall. */
  readonly picked: ReadonlySet<number> | null;
  /** The cell a press would be on. */
  readonly over: number | null;
}

const MARK = '#4aa0ff';
const FAINT = 'rgba(74, 160, 255, 0.16)';
const STRONG = 'rgba(74, 160, 255, 0.5)';
const REFUSED = '#e05252';
const REFUSED_FAINT = 'rgba(224, 82, 82, 0.22)';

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

function fillCells(ctx: CanvasRenderingContext2D, grid: CellGrid, cells: Iterable<number>, fill: string): void {
  ctx.beginPath();
  for (const cell of cells) {
    cornersOf(grid, cell).forEach(({ x, y }, at) => (at === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();
  }
  ctx.fillStyle = fill;
  ctx.fill();
}

/** Draws a line round cells taken together: the sides no two of them share. */
function outlineCells(ctx: CanvasRenderingContext2D, grid: CellGrid, cells: Iterable<number>, stroke: string): void {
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
  ctx.lineWidth = Math.max(2, grid.sizePx / 16);
  ctx.lineCap = 'round';
  ctx.stroke();
}

function writeSize(ctx: CanvasRenderingContext2D, grid: CellGrid, cells: readonly number[], size: string): void {
  const middles = cells.map((cell) => cellCenterOf(grid, cell));
  const middle = (read: (at: CellPoint) => number) => {
    const all = middles.map(read);
    return (Math.min(...all) + Math.max(...all)) / 2;
  };
  const [x, y] = [middle((at) => at.x), middle((at) => at.y)];
  ctx.font = `bold ${Math.max(12, Math.round(grid.sizePx * 0.5))}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(3, grid.sizePx / 12);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(20, 24, 32, 0.8)';
  ctx.strokeText(size, x, y);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(size, x, y);
}

/** Draws the room being drawn, the room or the cell of wall picked, and the cell a press would be on. */
export function renderRoomMarks(ctx: CanvasRenderingContext2D, marks: RoomMarks, grid: CellGrid): void {
  const { draft, picked, over } = marks;
  ctx.save();
  if (over !== null) fillCells(ctx, grid, [over], FAINT);
  if (picked) {
    fillCells(ctx, grid, picked, FAINT);
    outlineCells(ctx, grid, picked, MARK);
  }
  if (draft) {
    const { edge, inside, size, isTooSmall } = draft;
    fillCells(ctx, grid, edge, isTooSmall ? REFUSED_FAINT : STRONG);
    fillCells(ctx, grid, inside, isTooSmall ? REFUSED_FAINT : FAINT);
    outlineCells(ctx, grid, [...edge, ...inside], isTooSmall ? REFUSED : MARK);
    writeSize(ctx, grid, [...edge, ...inside], size);
  }
  ctx.restore();
}
