import { hexSideStepsAt, ORTHOGONAL_STEPS } from '@axe/domain/tabletop/cell-steps';
import {
  cellCenterOf,
  cellColRow,
  type CellGrid,
  cellIndexOf,
  type CellPoint,
} from '@axe/domain/tabletop/fog/cell-grid';
import { isFlatTopGrid, isHexGrid } from '@axe/domain/tabletop/hex-geometry';

/** The walls that stand between the eye and the ground behind them, which are drawn low: their cells on a board. */
export interface LowWalls {
  readonly grid: CellGrid;
  readonly cells: ReadonlySet<number>;
}

/** How high a wall drawn low stands, in cells. */
export const LOW_WALL_CELLS = 0.34;

/** Whether a wall of a height, in cells, hides enough of the ground behind it to be drawn low. */
export function hidesWhatIsBehind(heightCells: number): boolean {
  return heightCells > 1;
}

/** How squarely a wall has to stand towards the eye from the ground beside it to hide that ground, from 0 to 1. */
const HIDES_FROM = 0.3;

/** How finely the way towards the eye is told, in degrees, so that a board turned a little lowers the same walls. */
const VIEW_STEP_DEG = 15;

/** The way across a board towards the eye, of unit length, for a board turned so far on the screen, clockwise in degrees. */
export function towardEyeOf(rotateDeg: number): CellPoint {
  const turn = (Math.round(rotateDeg / VIEW_STEP_DEG) * VIEW_STEP_DEG * Math.PI) / 180;
  return { x: Math.sin(turn), y: Math.cos(turn) };
}

/**
 * The walls that hide, from an eye looking down over the board aslant, the ground the pieces stand on:
 * of the walls and the gaps in them, as doors and arches, round each stretch of open ground a piece
 * stands on, those on the sides of it towards the eye, and at a corner of squares the wall between two
 * such sides. A piece standing in a gap stands on the ground on either side of it.
 *
 * The ground is followed from each piece's cell across the sides of the cells, as far as the walls and
 * the gaps, so that the walls of a room nobody is in, and of one beyond an arch, stand.
 */
export function nearWallsOf(
  grid: CellGrid,
  walls: ReadonlySet<number>,
  gaps: ReadonlySet<number>,
  standing: Iterable<number>,
  towardEye: CellPoint
): ReadonlySet<number> {
  const hex = isHexGrid(grid.type);
  const flatTop = isFlatTopGrid(grid.type);
  const shut = (index: number) => walls.has(index) || gaps.has(index);
  const besides = (index: number) => {
    const { col, row } = cellColRow(grid, index);
    return (hex ? hexSideStepsAt(flatTop, col, row) : ORTHOGONAL_STEPS)
      .map(([dx, dy]) => cellIndexOf(grid, col + dx, row + dy))
      .filter((beside) => beside >= 0);
  };
  const open = new Set<number>();
  const waiting: number[] = [];
  const reach = (index: number) => {
    if (shut(index) || open.has(index)) return;
    open.add(index);
    waiting.push(index);
  };
  for (const index of standing) (gaps.has(index) ? besides(index) : [index]).forEach(reach);
  while (waiting.length > 0) besides(waiting.pop()!).forEach(reach);

  const towards = (from: number) => {
    const at = cellCenterOf(grid, from);
    return besides(from).filter((beside) => {
      const to = cellCenterOf(grid, beside);
      const far = Math.hypot(to.x - at.x, to.y - at.y);
      return ((to.x - at.x) * towardEye.x + (to.y - at.y) * towardEye.y) / far >= HIDES_FROM;
    });
  };
  const low = new Set<number>();
  for (const index of open) {
    const near = towards(index);
    for (const beside of near) if (shut(beside)) low.add(beside);
    if (hex || near.length < 2) continue;
    const corner = near[0] + near[1] - index;
    if (shut(corner)) low.add(corner);
  }
  return low;
}
