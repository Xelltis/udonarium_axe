import type { BattlefieldBoard } from '@axe/domain/tabletop/battlefield/battlefield-board';
import type { BattlefieldGroundId } from '@axe/domain/tabletop/battlefield/battlefield-ground';
import type { BattlefieldAmount } from '@axe/domain/tabletop/battlefield/battlefield-request';
import { findWay } from '@axe/domain/tabletop/battlefield/way-finder';
import type { Side } from '@axe/domain/tabletop/cell-steps';
import { fbm, makeValueNoise, type ValueNoise } from '@axe/domain/tabletop/field/field-noise';

/** A river as it was laid: every cell of it, and which way the water runs in each. */
export interface BattlefieldRiver {
  readonly cells: readonly number[];
  /** Which way each cell runs, in the order of the cells, in degrees clockwise from the top of the board. */
  readonly flows: readonly number[];
}

/** How many rivers each amount lays, and how wide each runs on a board with room for it. */
const RIVERS: Readonly<Record<BattlefieldAmount, { readonly count: number; readonly wide: number }>> = {
  none: { count: 0, wide: 0 },
  few: { count: 1, wide: 1 },
  normal: { count: 1, wide: 2 },
  many: { count: 2, wide: 2 },
};

/**
 * The narrowest board a river runs two cells wide on. One of hexes is never so wide: its water would
 * not lie straight.
 */
const WIDE_RIVER_BOARD = 28;

/** How far across the board from the west a river starts and ends, as shares of it, alone and as one of two. */
const COURSES = {
  one: [{ from: 0.38, to: 0.62 }],
  two: [
    { from: 0.26, to: 0.4 },
    { from: 0.6, to: 0.76 },
  ],
};

/**
 * How far a river winds to either side of the line from its source to its mouth, as a share of the
 * board's width, and how far down the board it goes between one bend and the next, in cells.
 */
const WINDING = 0.2;
const BEND = 5;
/**
 * What each cell off its winding course costs a river, how far off that is counted, and what running
 * along the foot of something built does.
 */
const OFF_COURSE = 1.1;
const MOST_OFF_COURSE = 8;
const AT_A_WALL = 4;
/** What running past a gate does, which it does only where there is no other way through. */
const PAST_A_GATE = 30;

/** What a river may run over. Everything built, and everything set aside, is left dry. */
const RUNS_OVER: ReadonlySet<BattlefieldGroundId> = new Set(['plain', 'sand']);
const OPEN_WATER: ReadonlySet<BattlefieldGroundId> = new Set(['sea', 'shallows']);
const OPEN_COUNTRY: ReadonlySet<BattlefieldGroundId> = new Set([...RUNS_OVER, ...OPEN_WATER]);

/**
 * Lays the rivers of a board from its north edge to its south, winding between what is built on it, or
 * from the edge across from the sea down to it where it lies to the north or south. They so run between
 * the two sides. One that finds no way through is left out.
 */
export function layRivers(
  board: BattlefieldBoard,
  amount: BattlefieldAmount,
  sea: Side | null,
  seed: number,
  rng: () => number
): BattlefieldRiver[] {
  const { count, wide } = RIVERS[amount];
  const width = board.isHex || board.width < WIDE_RIVER_BOARD ? 1 : wide;
  const noise = makeValueNoise(seed + 3319);
  const rivers: BattlefieldRiver[] = [];
  const taken = new Uint8Array(board.cells);
  const courses = count > 1 ? COURSES.two : COURSES.one;
  for (const { from, to } of courses.slice(0, count)) {
    const northward = sea === 'n' || (sea !== 's' && rng() < 0.5);
    const source = Math.round(board.width * (from + rng() * (to - from)));
    const mouth = Math.round(board.width * (from + rng() * (to - from)));
    const cells = courseOf(board, { northward, source, mouth, toSea: sea === 'n' || sea === 's' }, noise, taken);
    if (!cells) continue;
    const river = widened(board, cells, width);
    for (const index of river.cells) board.lay(index, 'river');
    for (const index of river.cells) for (const next of board.aroundOf(index)) taken[next] = 1;
    rivers.push(river);
  }
  return rivers;
}

/**
 * The cells a river one cell wide runs down in order, from the edge its source lies on to the one its
 * mouth does or to the sea before it, as near the winding course drawn for it as what is built lets it;
 * null where nothing lets it through.
 */
function courseOf(
  board: BattlefieldBoard,
  { northward, source, mouth, toSea }: { northward: boolean; source: number; mouth: number; toSea: boolean },
  noise: ValueNoise,
  taken: Uint8Array
): number[] | null {
  const mayRun = (index: number) => board.isAny(index, RUNS_OVER) && !board.kept[index] && !taken[index];
  const far = board.height - 1;
  const courseAt = (y: number) => {
    const down = northward ? 1 - y / far : y / far;
    const bend = (fbm(noise, y / BEND, 0, 2) - 0.5) * 2 * WINDING * board.width * Math.sin(Math.PI * down);
    return source + (mouth - source) * down + bend;
  };
  const nearestAt = (y: number, x: number) => {
    const open = board.cellsOf({ x: 0, y, w: board.width, h: 1 }).filter(mayRun);
    if (open.length === 0) return null;
    const off = (index: number) => Math.abs(board.point(index).x - x);
    return open.reduce((best, index) => (off(index) < off(best) ? index : best));
  };
  const from = nearestAt(northward ? far : 0, source);
  const goal = toSea ? null : nearestAt(northward ? 0 : far, mouth);
  if (from === null || (!toSea && goal === null)) return null;
  const costOf = (index: number) => {
    if (toSea && board.isAny(index, OPEN_WATER)) return 1;
    if (!mayRun(index)) return Infinity;
    const { x, y } = board.point(index);
    const walled = board.aroundOf(index).some((next) => !board.isAny(next, OPEN_COUNTRY));
    return (
      1 +
      Math.min(MOST_OFF_COURSE, Math.abs(x - courseAt(y))) * OFF_COURSE +
      (walled ? AT_A_WALL : 0) +
      (board.approaches[index] ? PAST_A_GATE : 0)
    );
  };
  const isGoal = (index: number) => (toSea ? board.isAny(index, OPEN_WATER) : index === goal);
  const way = findWay(board, [from], isGoal, { costOf, turnCost: 0 });
  if (!way) return null;
  return toSea ? way.steps.slice(0, -1) : [...way.steps];
}

/** A course laid as wide as the river runs, each cell of it running the way the course does there. */
function widened(board: BattlefieldBoard, course: readonly number[], width: number): BattlefieldRiver {
  const flows = new Map<number, number>();
  course.forEach((index, at) => {
    const here = board.point(course[Math.min(at, course.length - 2)] ?? index);
    const next = board.point(course[Math.min(at + 1, course.length - 1)]);
    const flow = headingOf(next.x - here.x, next.y - here.y);
    const { x, y } = board.point(index);
    for (const cell of board.cellsOf({ x, y, w: width, h: width })) {
      if (flows.has(cell) || board.kept[cell] || !board.isAny(cell, RUNS_OVER)) continue;
      flows.set(cell, flow);
    }
  });
  return { cells: [...flows.keys()], flows: [...flows.values()] };
}

/** Which way a step over the board heads, in degrees clockwise from its top. */
function headingOf(dx: number, dy: number): number {
  if (dx !== 0) return dx > 0 ? 90 : 270;
  return dy < 0 ? 0 : 180;
}
