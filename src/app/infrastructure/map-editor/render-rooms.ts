import { cellCenterOf, type CellGrid, type CellPoint } from '@axe/domain/tabletop/fog/cell-grid';
import { cellsPath, outlineCells } from '@axe/infrastructure/map-editor/cell-outline';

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

function fillCells(ctx: CanvasRenderingContext2D, grid: CellGrid, cells: Iterable<number>, fill: string): void {
  cellsPath(ctx, grid, cells);
  ctx.fillStyle = fill;
  ctx.fill();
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
