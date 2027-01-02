import { hexSideStepsAt, ORTHOGONAL_STEPS } from '@axe/domain/tabletop/cell-steps';
import {
  cellCenterOf,
  cellColRow,
  type CellGrid,
  cellIndexOf,
  type CellPoint,
  cellPolygonOf,
} from '@axe/domain/tabletop/fog/cell-grid';
import { isFlatTopGrid, isHexGrid } from '@axe/domain/tabletop/hex-geometry';

/** The cells something is built on, as far as telling whether one of them is goes. */
export interface BuiltOver {
  has(cell: number): boolean;
}

/** What is built on some cells, with whether that on one runs on to that beside it (see `WallLines`). */
interface BuiltAlong extends BuiltOver {
  joins(cell: number, next: number): boolean;
}

/** The cells sharing a side with a cell, -1 for each way that leaves the board. */
export function besideCell(grid: CellGrid, cell: number): number[] {
  const { col, row } = cellColRow(grid, cell);
  const steps = isHexGrid(grid.type) ? hexSideStepsAt(isFlatTopGrid(grid.type), col, row) : ORTHOGONAL_STEPS;
  return steps.map(([dx, dy]) => cellIndexOf(grid, col + dx, row + dy));
}

/**
 * The cells beside a cell, in the order of its sides, clockwise from the one after the first corner of its outline; less
 * than nought for one off the board.
 */
export function cellsBySide(grid: CellGrid, cell: number): number[] {
  const beside = besideCell(grid, cell);
  if (!isHexGrid(grid.type)) return beside;
  const outline = cellPolygonOf(grid, cell);
  const middle = cellCenterOf(grid, cell);
  const { col, row } = cellColRow(grid, cell);
  const steps = hexSideStepsAt(isFlatTopGrid(grid.type), col, row);
  const wayTo = (x: number, y: number) => Math.atan2(y - middle.y, x - middle.x);
  // Every other column or row lies half a cell on, told as the cells of a board that goes on past its edge.
  const far = { ...grid, cols: grid.cols + 4, rows: grid.rows + 4 };
  const lift = { col: col + 2, row: row + 2 };
  const from = cellCenterOf(far, cellIndexOf(far, lift.col, lift.row));
  const ways = steps.map(([dx, dy]) => {
    const { x, y } = cellCenterOf(far, cellIndexOf(far, lift.col + dx, lift.row + dy));
    return Math.atan2(y - from.y, x - from.x);
  });
  return outline.map((corner, at) => {
    const next = outline[(at + 1) % outline.length];
    const way = wayTo((corner.x + next.x) / 2, (corner.y + next.y) / 2);
    const off = ways.map((one) => Math.abs(Math.atan2(Math.sin(one - way), Math.cos(one - way))));
    return beside[off.indexOf(Math.min(...off))];
  });
}

/**
 * Which corner of a cell, by its outline clockwise, a point lies at, where the cell is parted from one point of it to the
 * middles of its sides, as the walls that meet there part it.
 */
export function cornerToward(outline: readonly CellPoint[], meet: CellPoint, at: CellPoint): number {
  const count = outline.length;
  const round = (turn: number) => ((turn % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const wayTo = ({ x, y }: CellPoint) => Math.atan2(y - meet.y, x - meet.x);
  const to = wayTo(at);
  let best = 0;
  let least = Infinity;
  for (let corner = 0; corner < count; corner++) {
    // Each corner lies between the side before it and the one after, clockwise.
    const [from, here] = [outline[(corner + count - 1) % count], outline[corner]];
    const past = round(to - wayTo({ x: (from.x + here.x) / 2, y: (from.y + here.y) / 2 }));
    if (past < least) [best, least] = [corner, past];
  }
  return best;
}

/** What a corner of a cell of wall looks to where no cell of the board lies there. */
export const OFF_BOARD = -1;
/** What a corner of a cell of wall looks to where the walls themselves close it in. */
export const WITHIN_WALLS = -2;

/**
 * The cell each corner of a cell of wall looks to. The walls that go on from a cell run from where they meet in it through
 * the middles of its sides, and part it so; each corner of it, clockwise from the first of its outline, lies on one side of
 * them and is open to a cell there.
 */
export function cellsLookedTo(cell: number, walls: BuiltAlong, grid: CellGrid): readonly number[] {
  const looks = cellsReached(cell, walls, grid);
  if (!looks.includes(WITHIN_WALLS)) return looks;
  if (!isHexGrid(grid.type)) return looksAslant(cell, looks, walls, grid);
  // Where three cells of wall touch at a corner, and one of them is open there, so are the other two past it.
  const beside = cellsBySide(grid, cell);
  const outline = cellPolygonOf(grid, cell);
  return looks.map((look, corner) => {
    if (look !== WITHIN_WALLS) return look;
    const at = outline[corner];
    const past = [beside[(corner + beside.length - 1) % beside.length], beside[corner]].map((near) => {
      const same = cellPolygonOf(grid, near).findIndex(
        ({ x, y }) => Math.hypot(x - at.x, y - at.y) < grid.sizePx * 0.1
      );
      return same < 0 ? WITHIN_WALLS : cellsReached(near, walls, grid)[same];
    });
    return past.find((one) => one >= 0) ?? past.find((one) => one !== WITHIN_WALLS) ?? WITHIN_WALLS;
  });
}

/** The cell each corner of a cell of wall is open to past the sides of that cell, with no wall between. */
function cellsReached(cell: number, walls: BuiltAlong, grid: CellGrid): readonly number[] {
  const beside = cellsBySide(grid, cell);
  const count = beside.length;
  const isBuilt = (side: number) => beside[side] >= 0 && walls.has(beside[side]);
  const isWall = (side: number) => isBuilt(side) && walls.joins(cell, beside[side]);
  return Array.from({ length: count }, (_, corner) => {
    // The side a corner lies after, and the one it lies before.
    const [before, after] = [(corner + count - 1) % count, corner];
    // Of all the corners reached from this one with no wall between, the nearest that is open to a cell.
    for (let step = 0; step < count; step++) {
      const open = [(after + step) % count, (before - step + count * 2) % count].filter((side, way) => {
        for (let k = 0; k <= step; k++) {
          const passed = way === 0 ? (after + k) % count : (before - k + count * 2) % count;
          if (isWall(passed)) return false;
        }
        return !isBuilt(side);
      });
      if (open.length > 0) return beside[open.find((side) => beside[side] >= 0) ?? open[0]];
    }
    return WITHIN_WALLS;
  });
}

/**
 * What the corners of a square look to with those closed in between two walls that meet squarely told by the cell that
 * lies past them aslant.
 */
function looksAslant(cell: number, looks: readonly number[], walls: BuiltAlong, grid: CellGrid): readonly number[] {
  const { sizePx } = grid;
  const middle = cellCenterOf(grid, cell);
  return looks.map((look, corner) => {
    if (look !== WITHIN_WALLS) return look;
    const at = cellPolygonOf(grid, cell)[corner];
    const [x, y] = [at.x + Math.sign(at.x - middle.x) * sizePx * 0.5, at.y + Math.sign(at.y - middle.y) * sizePx * 0.5];
    if (x < 0 || y < 0 || x >= grid.cols * sizePx || y >= grid.rows * sizePx) return OFF_BOARD;
    const past = Math.floor(y / sizePx) * grid.cols + Math.floor(x / sizePx);
    return walls.has(past) ? WITHIN_WALLS : past;
  });
}
