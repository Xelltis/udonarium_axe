import { besideCell, type BuiltOver } from '@axe/domain/tabletop/cell-sides';
import { cellCenterOf, type CellGrid, type CellPoint } from '@axe/domain/tabletop/fog/cell-grid';
import { isFlatTopGrid, isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import { STRAIGHT_WALLS } from '@axe/domain/tabletop/wall-look';

/**
 * What is built on a cell, as far as how its walls run goes: the name of the model a wall is of, empty for a door or an
 * arch, which is of the wall it hangs in; undefined where nothing is.
 */
export type WallAt = (cell: number) => string | undefined;

/**
 * How the walls built on the cells of a board run: from where they meet in each cell through the middles of its sides.
 *
 * On squares they meet in the middle of the cell, and so do most of them on hexes, where a wall going along the way no
 * line of hexes goes is bent in every cell. Some run straight there instead (see `STRAIGHT_WALLS`): such a wall goes
 * from the middle of one side to that of the next but one, all of which lie on one line, and the corners of its rooms
 * are square.
 */
export interface WallLines extends BuiltOver {
  /** Whether the walls on a cell are of those that run straight on hexes. */
  isStraight(cell: number): boolean;
  /** Whether what is built on a cell runs on to what is built on one beside it. */
  joins(cell: number, next: number): boolean;
  /** Where in a cell its walls meet, in table pixels. */
  middleOf(cell: number): CellPoint;
}

/** One cell the wall of another may run on to across a slanting side: to which side along the line, and to which across it. */
interface Slant {
  readonly next: number;
  readonly along: number;
  readonly across: number;
}

const NEAR = 1e-3;

/** How the walls of a board run, by what is built on its cells. */
export function wallLinesOf(grid: CellGrid, wallAt: WallAt): WallLines {
  const has = (cell: number) => cell >= 0 && wallAt(cell) !== undefined;
  const plain: WallLines = {
    has,
    isStraight: () => false,
    joins: (_, next) => has(next),
    middleOf: (cell) => cellCenterOf(grid, cell),
  };
  if (!isHexGrid(grid.type)) return plain;
  const isLevel = isFlatTopGrid(grid.type);
  const told = <T>(tell: (cell: number) => T) => {
    const known = new Map<number, T>();
    return (cell: number): T => {
      if (!known.has(cell)) known.set(cell, tell(cell));
      return known.get(cell)!;
    };
  };
  const kitAt = told((cell) => {
    const own = wallAt(cell);
    if (own !== '') return own;
    return besideCell(grid, cell)
      .map((next) => (next < 0 ? undefined : wallAt(next)))
      .find((kit) => kit);
  });
  const isStraight = (cell: number) => STRAIGHT_WALLS.has(kitAt(cell) ?? '');
  const alikeBeside = told((cell) =>
    besideCell(grid, cell).filter((next) => next >= 0 && kitAt(next) === kitAt(cell) && kitAt(cell) !== undefined)
  );
  const slantsOf = told((cell): readonly Slant[] => {
    const at = cellCenterOf(grid, cell);
    return alikeBeside(cell).flatMap((next) => {
      const to = cellCenterOf(grid, next);
      const [dx, dy] = [(to.x - at.x) / grid.sizePx, (to.y - at.y) / grid.sizePx];
      const [along, across] = isLevel ? [dx, dy] : [dy, dx];
      return Math.abs(along) < NEAR ? [] : [{ next, along: Math.sign(along), across: Math.sign(across) }];
    });
  });
  /**
   * Whether a wall stops short of one it lies beside: at a corner, where three cells of wall touch one another, the line
   * goes on over the two that lie along it, and the third is left to the wall that turns off there.
   */
  const stopsShortOf = (cell: number, to: number): boolean => {
    const slants = slantsOf(cell);
    const slant = slants.find(({ next }) => next === to);
    const other = slant && slants.find(({ along, across }) => along === slant.along && across !== slant.across);
    if (!other) return false;
    const goesOn = (across: number) => slants.some((one) => one.along !== slant.along && one.across === across);
    if (goesOn(other.across) !== goesOn(slant.across)) return goesOn(other.across);
    return alikeBeside(other.next).length < alikeBeside(to).length;
  };
  const joins = (cell: number, next: number): boolean => {
    if (!has(next)) return false;
    if (!isStraight(cell) || kitAt(cell) !== kitAt(next)) return true;
    return !stopsShortOf(cell, next) && !stopsShortOf(next, cell);
  };
  /** The ways across the line the walls of a cell slant to, one for each it runs on to so. */
  const waysAcross = told((cell) =>
    slantsOf(cell)
      .filter(({ next }) => joins(cell, next))
      .map(({ next, across }) => ({ next, across }))
  );
  const middleOf = told((cell): CellPoint => {
    const middle = cellCenterOf(grid, cell);
    const ways = isStraight(cell) ? waysAcross(cell) : [];
    const [first] = ways;
    if (!first || ways.some(({ across }) => across !== first.across)) return middle;
    // Where a line ends, as in the corner of a room, whether it is one is told by the cell it comes from.
    if (ways.length < 2 && waysAcross(first.next).some(({ across }) => across === first.across)) return middle;
    const to = cellCenterOf(grid, first.next);
    return isLevel ? { x: middle.x, y: (middle.y + to.y) / 2 } : { x: (middle.x + to.x) / 2, y: middle.y };
  });
  return { has, isStraight, joins, middleOf };
}
