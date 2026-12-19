import { hexSideStepsAt, ORTHOGONAL_STEPS } from '@axe/domain/tabletop/cell-steps';
import {
  cellCenterOf,
  cellColRow,
  type CellGrid,
  cellIndexAt,
  cellIndexOf,
  type CellPoint,
} from '@axe/domain/tabletop/fog/cell-grid';
import { isFlatTopGrid, isHexGrid } from '@axe/domain/tabletop/hex-geometry';

/** The walls that stand between the eye and the ground behind them, which are drawn low: their cells on a board. */
export interface LowWalls {
  readonly grid: CellGrid;
  readonly cells: ReadonlySet<number>;
  /**
   * The cells of the doors drawn low as well, which stand otherwise to be found and opened: those in
   * front of a piece a hand is carrying, for where it is put down to be seen. Left out for none.
   */
  readonly doors?: ReadonlySet<number>;
}

/** How high a wall drawn low stands, in cells. */
export const LOW_WALL_CELLS = 0.34;

/** Whether a wall of a height, in cells, hides enough of the ground behind it to be drawn low. */
export function hidesWhatIsBehind(heightCells: number): boolean {
  return heightCells > 1;
}

/** How near a wall the middle of a thing hung on it lies, in cells, and how many ways round it the wall is looked for. */
const HUNG_WITHIN = 0.2;
const HUNG_WAYS = 12;

/**
 * The cells a thing held up over the board may hang on a wall of: the one its middle lies over, and
 * those it all but touches. A lamp put up on a wall stands in the room, pushed back to the stone.
 */
export function cellsHungOn(grid: CellGrid, middle: CellPoint): number[] {
  const cells = new Set([cellIndexAt(grid, middle.x, middle.y)]);
  for (let way = 0; way < HUNG_WAYS; way++) {
    const turn = (way / HUNG_WAYS) * 2 * Math.PI;
    const reach = HUNG_WITHIN * grid.sizePx;
    cells.add(cellIndexAt(grid, middle.x + Math.cos(turn) * reach, middle.y + Math.sin(turn) * reach));
  }
  cells.delete(-1);
  return [...cells];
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

/** How far in front of a piece a post stands in the way of it, in cells, and how far to either side of it. */
const POST_HIDES_AHEAD = 3;
const POST_HIDES_ASIDE = 0.55;
/** How far a post reaches to either side of its middle, in cells, which `POST_HIDES_ASIDE` is told with. */
const POST_REACH = 0.25;

/**
 * The walls that hide, from an eye looking down over the board aslant, the ground the pieces stand on:
 * of the walls and the gaps in them, as doors and arches, round each stretch of open ground a piece
 * stands on, those on the sides of it towards the eye, and at a corner of squares the wall between two
 * such sides. A piece standing in a gap stands on the ground on either side of it.
 *
 * A post standing by itself hides little, and is what a hall is held up by: it is drawn low only while it
 * stands right in front of a piece, a few cells towards the eye from it.
 *
 * The ground is followed from each piece's cell across the sides of the cells, as far as the walls and
 * the gaps, so that the walls of a room nobody is in, and of one beyond an arch, stand. It is followed
 * over no ground the seat is not shown: a wall still under the fog is not among those given, and through
 * the hole it leaves the ground would be followed out of the room and round the outside of the others.
 */
export function nearWallsOf(
  grid: CellGrid,
  walls: ReadonlySet<number>,
  gaps: ReadonlySet<number>,
  posts: ReadonlySet<number>,
  standing: readonly number[],
  towardEye: CellPoint,
  isShown: (index: number) => boolean = () => true
): ReadonlySet<number> {
  const hex = isHexGrid(grid.type);
  const flatTop = isFlatTopGrid(grid.type);
  const shut = (index: number) => walls.has(index) || gaps.has(index);
  const barred = (index: number) => shut(index) || posts.has(index);
  const besides = (index: number) => {
    const { col, row } = cellColRow(grid, index);
    return (hex ? hexSideStepsAt(flatTop, col, row) : ORTHOGONAL_STEPS)
      .map(([dx, dy]) => cellIndexOf(grid, col + dx, row + dy))
      .filter((beside) => beside >= 0);
  };
  const open = new Set<number>();
  const waiting: number[] = [];
  const reach = (index: number) => {
    if (barred(index) || open.has(index)) return;
    open.add(index);
    waiting.push(index);
  };
  for (const index of standing) (gaps.has(index) ? besides(index) : [index]).forEach(reach);
  while (waiting.length > 0) besides(waiting.pop()!).filter(isShown).forEach(reach);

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
  for (const post of posts)
    if (standsInFront(grid, cellCenterOf(grid, post), POST_REACH, standing, towardEye)) low.add(post);
  return low;
}

/**
 * Whether a thing standing on the board stands right in front of any of the pieces, as the eye sees
 * them: a few cells towards the eye from one, and no further to either side of it than a post that
 * would hide it, past how far the thing reaches to either side of its middle, in cells. The thing is
 * told by its middle, in table pixels, and the pieces by the cells they stand on.
 */
export function standsInFront(
  grid: CellGrid,
  middle: CellPoint,
  reach: number,
  standing: readonly number[],
  towardEye: CellPoint
): boolean {
  return standing.some((index) => {
    const from = cellCenterOf(grid, index);
    const [dx, dy] = [(middle.x - from.x) / grid.sizePx, (middle.y - from.y) / grid.sizePx];
    const ahead = dx * towardEye.x + dy * towardEye.y;
    const aside = Math.abs(dx * towardEye.y - dy * towardEye.x);
    return ahead > 0 && ahead <= POST_HIDES_AHEAD && aside <= POST_HIDES_ASIDE + Math.max(0, reach - POST_REACH);
  });
}
