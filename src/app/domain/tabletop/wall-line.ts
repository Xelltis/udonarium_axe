import { besideCell, type BuiltOver } from '@axe/domain/tabletop/cell-sides';
import { cellCenterOf, type CellGrid, type CellPoint } from '@axe/domain/tabletop/fog/cell-grid';
import { isFlatTopGrid, isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import { STRAIGHT_WALLS, WALLS_ALIKE } from '@axe/domain/tabletop/wall-look';

/**
 * What is built on a cell, as far as how its walls run goes: the name of the model a wall is of, empty for a door or an
 * arch, which is of the wall it hangs in; undefined where nothing is.
 */
export type WallAt = (cell: number) => string | undefined;

/**
 * How the walls built on the cells of a board run: from where they meet in each cell through the middles of its sides.
 *
 * They meet in the middle of the cell, and so a wall going along a way no line of cells goes is bent in every one: up and
 * down on hexes, and as a stair on squares. Some run straight there instead (see `STRAIGHT_WALLS`): such a wall goes from
 * the middle of one side to that of the next one it goes on over, all of which lie on one line. On hexes the corners of
 * its rooms are square so, and on squares three steps of a stair or more are one wall aslant.
 */
export interface WallLines extends BuiltOver {
  /** Whether the walls on a cell are of those that run straight wherever they go. */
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

/** What keeps what is told of each cell, for it to be worked out once. */
function toldOnce<T>(tell: (cell: number) => T): (cell: number) => T {
  const known = new Map<number, T>();
  return (cell) => {
    if (!known.has(cell)) known.set(cell, tell(cell));
    return known.get(cell)!;
  };
}

/** How the walls of a board run, by what is built on its cells. */
export function wallLinesOf(grid: CellGrid, wallAt: WallAt): WallLines {
  const has = (cell: number) => cell >= 0 && wallAt(cell) !== undefined;
  /** What the walls on a cell are of, those of one house or one ship being alike. */
  const kitAt = toldOnce((cell) => {
    const own = wallAt(cell);
    const kit =
      own !== ''
        ? own
        : besideCell(grid, cell)
            .map((next) => (next < 0 ? undefined : wallAt(next)))
            .find((one) => one);
    return kit === undefined ? undefined : (WALLS_ALIKE[kit] ?? kit);
  });
  const isStraight = (cell: number) => cell >= 0 && STRAIGHT_WALLS.has(kitAt(cell) ?? '');
  const alikeBeside = toldOnce((cell) =>
    besideCell(grid, cell).filter((next) => next >= 0 && kitAt(next) === kitAt(cell) && kitAt(cell) !== undefined)
  );
  const lines = { has, isStraight };
  return isHexGrid(grid.type)
    ? { ...lines, ...straightOnHexes(grid, lines, kitAt, alikeBeside) }
    : { ...lines, joins: (_, next) => has(next), middleOf: aslantOnSquares(grid, isStraight, alikeBeside) };
}

/** How many steps of a stair in a row are one wall aslant rather than a wall set back by a cell. */
const LEAST_STEPS = 3;

/**
 * Where the walls of a cell of squares meet: in its middle, or for a step of a stair that is one wall aslant, halfway
 * between the middles of the two sides it goes over.
 */
function aslantOnSquares(
  grid: CellGrid,
  isStraight: (cell: number) => boolean,
  alikeBeside: (cell: number) => readonly number[]
): WallLines['middleOf'] {
  const wayTo = (cell: number, next: number) => {
    const [at, to] = [cellCenterOf(grid, cell), cellCenterOf(grid, next)];
    return { x: Math.sign(Math.round(to.x - at.x)), y: Math.sign(Math.round(to.y - at.y)) };
  };
  /** The two cells a wall turns between in a cell; null where it goes straight on, ends, or is met by another. */
  const turnOf = toldOnce((cell): readonly [number, number] | null => {
    const beside = isStraight(cell) ? alikeBeside(cell) : [];
    if (beside.length !== 2) return null;
    const [one, other] = beside.map((next) => wayTo(cell, next));
    return one.x * other.x + one.y * other.y === 0 ? [beside[0], beside[1]] : null;
  });
  /** How many steps of the same stair follow a cell on the side of one beside it. */
  const stepsPast = (cell: number, next: number): number => {
    let count = 0;
    let [from, at] = [cell, next];
    while (count < LEAST_STEPS) {
      const [before, turn] = [turnOf(from)!, turnOf(at)];
      if (!turn) return count;
      const [back, on] = [before.find((one) => one !== at)!, turn.find((one) => one !== from)!];
      const [came, goes] = [wayTo(from, back), wayTo(at, on)];
      if (came.x !== -goes.x || came.y !== -goes.y) return count;
      count++;
      [from, at] = [at, on];
    }
    return count;
  };
  return toldOnce((cell) => {
    const middle = cellCenterOf(grid, cell);
    const turn = turnOf(cell);
    if (!turn || 1 + stepsPast(cell, turn[0]) + stepsPast(cell, turn[1]) < LEAST_STEPS) return middle;
    const [one, other] = turn.map((next) => cellCenterOf(grid, next));
    return { x: middle.x / 2 + (one.x + other.x) / 4, y: middle.y / 2 + (one.y + other.y) / 4 };
  });
}

/** How walls run on hexes, those that run straight going so along the way no line of hexes goes. */
function straightOnHexes(
  grid: CellGrid,
  { has, isStraight }: Pick<WallLines, 'has' | 'isStraight'>,
  kitAt: (cell: number) => string | undefined,
  alikeBeside: (cell: number) => readonly number[]
): Pick<WallLines, 'joins' | 'middleOf'> {
  const isLevel = isFlatTopGrid(grid.type);
  const slantsOf = toldOnce((cell): readonly Slant[] => {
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
  const waysAcross = toldOnce((cell) =>
    slantsOf(cell)
      .filter(({ next }) => joins(cell, next))
      .map(({ next, across }) => ({ next, across }))
  );
  const middleOf = toldOnce((cell): CellPoint => {
    const middle = cellCenterOf(grid, cell);
    const ways = isStraight(cell) ? waysAcross(cell) : [];
    const [first] = ways;
    if (!first || ways.some(({ across }) => across !== first.across)) return middle;
    // Where a line ends, as in the corner of a room, whether it is one is told by the cell it comes from.
    if (ways.length < 2 && waysAcross(first.next).some(({ across }) => across === first.across)) return middle;
    const to = cellCenterOf(grid, first.next);
    return isLevel ? { x: middle.x, y: (middle.y + to.y) / 2 } : { x: (middle.x + to.x) / 2, y: middle.y };
  });
  return { joins, middleOf };
}
