import type { BattleGround, Footing } from '@axe/domain/rules5e/battle-ground';

const FEET_A_CELL = 5;

/** What a drop is told by, what is slow to cross, and what stops whoever would go through it (see `GROUND`). */
const DROP = 8;
const ROUGH = 4;
const SHUT = 1 | 64;

/** How many times over the line between two spaces is looked at in each cell it runs through. */
const LOOKS = 4;

/**
 * A wall a spell left on some ground: how many feet up off that its top is, and what it makes of each of its cells that
 * they were not before, which the cells of the ground are marked with too, but for one hung up off that.
 */
export interface RaisedWall {
  readonly high: number;
  readonly marks: ReadonlyMap<number, number>;
  /** How many feet up its foot is, where it hangs free up off the ground: as many as its top, where it lies flat. */
  readonly low?: number;
  /**
   * The cells nothing goes up or down through as high up as its top: those of one lying flat, and all that one closed
   * on top is over.
   */
  readonly roof?: ReadonlySet<number>;
}

/** What nothing goes up or down through: something that lies over some cells, so many feet up. */
export interface Sheet {
  readonly up: number;
  readonly cells: { has(cell: number): boolean };
}

/** The grounds with some of the walls on them left out, by those walls. */
const WITHOUT = new WeakMap<BattleGround, Map<string, BattleGround>>();

/** Whether something is all higher up than a wall, all lower down than the foot of it, or as high as some of it. */
export function heightBy(
  { span, up = 0 }: Pick<Footing, 'span' | 'up'>,
  high: number,
  low = 0
): 'over' | 'under' | 'level' {
  if (up >= high) return 'over';
  return up + span * FEET_A_CELL <= low ? 'under' : 'level';
}

/**
 * A ground as it is to what goes from one space to another, or about in one alone, with the walls left out that it goes
 * over or under, those of the ground itself and whatever else stands there among them: those both spaces are higher up
 * than, or are lower down than the foot of, and those the line from the middle of the one to that of the other clears.
 * One hung up off the ground is put in where it does not. What goes up or down through the top of one that is closed is
 * for {@link isRoofed} to tell.
 */
export function groundPast(ground: BattleGround, from: Footing, to: Footing = from): BattleGround {
  const { raised = [], blocks = [] } = ground;
  const isOff = Boolean(from.up || to.up);
  if (isOff ? raised.length + blocks.length < 1 : !raised.some(({ low }) => low)) return ground;
  let known = PAST.get(ground);
  if (!known) PAST.set(ground, (known = new Map()));
  const way = `${goesBy(from)}${from === to ? '' : `>${goesBy(to)}`}`;
  let found = known.get(way);
  if (!found) known.set(way, (found = pastOf(ground, isOff ? [...raised, ...blocks] : raised, from, to)));
  return found;
}

/** The grounds as they are to what goes from one space to another, by those spaces. */
const PAST = new WeakMap<BattleGround, Map<string, BattleGround>>();

/** All of a space that how it lies to a wall goes by. */
function goesBy({ at, span, up = 0 }: Footing): string {
  return `${at}/${span}/${up}`;
}

function pastOf(ground: BattleGround, walls: readonly RaisedWall[], from: Footing, to: Footing): BattleGround {
  const past = walls.map((wall) => wayPast(ground, wall, from, to));
  const key = past.map((way, nth) => (walls[nth].low ? (way ? '-' : 'm') : way ? way[0] : '-')).join('');
  if (!/[oum]/.test(key)) return ground;
  let known = WITHOUT.get(ground);
  if (!known) WITHOUT.set(ground, (known = new Map()));
  let found = known.get(key);
  if (!found) known.set(key, (found = without(ground, walls, past)));
  return found;
}

/**
 * The ground with those of the walls on it that are gone past left out, of one gone under what stands over a drop, and
 * those hung over it that are not put in.
 */
function without(
  ground: BattleGround,
  walls: readonly RaisedWall[],
  past: readonly ('over' | 'under' | undefined)[]
): BattleGround {
  const cells = ground.cells.slice();
  walls.forEach(({ marks, low }, nth) => {
    if (low || !past[nth]) return;
    for (const [cell, bits] of marks) if (past[nth] === 'over' || cells[cell] & DROP) cells[cell] &= ~bits;
  });
  walls.forEach(({ marks, low }, nth) => {
    if (low && !past[nth]) for (const [cell, bits] of marks) cells[cell] |= bits;
  });
  const { raised = [], blocks } = ground;
  return {
    ...ground,
    cells,
    raised: raised.filter((_, nth) => !past[nth]),
    ...(blocks ? { blocks: blocks.filter((_, nth) => !past[raised.length + nth]) } : {}),
  };
}

/** The middle of a space: how many cells across it is and how many down, and how many feet up. */
function middleOf({ grid: { cols } }: BattleGround, { at, span, up = 0 }: Footing): readonly [number, number, number] {
  return [(at % cols) + span / 2, Math.floor(at / cols) + span / 2, up + (span * FEET_A_CELL) / 2];
}

/**
 * Whether a wall is closed on top between two things, one higher up than that and the other not: where the line from
 * the middle of the one to that of the other goes up through it. `kind` is what of a wall is in the way.
 */
export function isRoofed(ground: BattleGround, from: Footing, to: Footing, kind: number): boolean {
  const { raised, grid } = ground;
  if (!raised || (!from.up && !to.up)) return false;
  return raised.some(({ high, roof, marks }) => {
    if (!roof || (from.up ?? 0) >= high === (to.up ?? 0) >= high) return false;
    if (![...marks.values()].some((bits) => (bits & kind) !== 0)) return false;
    const [a, b] = [middleOf(ground, from), middleOf(ground, to)];
    const share = (high - a[2]) / (b[2] - a[2]);
    if (!(share >= 0 && share <= 1)) return false;
    const [x, y] = [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share];
    return roof.has(Math.floor(y) * grid.cols + Math.floor(x));
  });
}

/**
 * The most feet off the ground the foot of something of a space may come up to for what hangs over it: with its top
 * under a wall closed over it, or under the foot of one that hangs there; as high as anything where there is none.
 */
export function roomUnder({ grid, raised = [] }: BattleGround, { at, span, up = 0 }: Footing): number {
  const tall = span * FEET_A_CELL;
  const isOver = (cells: { has(cell: number): boolean }): boolean => isAnyIn(grid.cols, { at, span }, cells);
  const feet = raised.flatMap(({ high, low, marks, roof }) => [
    ...(roof && up + tall <= high && isOver(roof) ? [high - tall] : []),
    ...(low && up + tall <= low && isOver(marks) ? [low - tall] : []),
  ]);
  return Math.min(Infinity, ...feet);
}

/** The highest thing there is over some of a space, for whoever comes down on it from above. */
export interface TopUnder {
  readonly high: number;
  /** The cells one closed on top is over, that nobody comes to rest on; none for a slab, which one does. */
  readonly roof?: ReadonlySet<number>;
}

/**
 * What a space higher up than it would come down on of the walls closed on top and the slabs hung flat; nothing for
 * none.
 */
export function topUnder({ grid, raised = [] }: BattleGround, { at, span, up = 0 }: Footing): TopUnder | undefined {
  let found: TopUnder | undefined;
  for (const { high, low, roof } of raised) {
    if (!roof || high > up || high <= (found?.high ?? 0) || !isAnyIn(grid.cols, { at, span }, roof)) continue;
    found = { high, ...(low === high ? {} : { roof }) };
  }
  return found;
}

/**
 * How high what stands on a ground comes up under something that is over it, walls spells raised and its own alike, so
 * that it is no lower there than that; nought where nothing does.
 */
export function tallestUnder(ground: BattleGround, { at, span, up = 0 }: Footing): number {
  const { grid, cells, raised = [], blocks = [] } = ground;
  const isIn = ({ marks, low }: RaisedWall): boolean =>
    isAnyIn(
      grid.cols,
      { at, span },
      { has: (cell) => ((marks.get(cell) ?? 0) & (low ? SHUT : cells[cell] & SHUT)) !== 0 }
    );
  return [...raised, ...blocks].reduce((top, wall) => {
    return wall.high > top && wall.high <= up && isIn(wall) ? wall.high : top;
  }, 0);
}

/** Whether any cell of a space is one of some. */
function isAnyIn(
  cols: number,
  { at, span }: Pick<Footing, 'at' | 'span'>,
  cells?: { has(cell: number): boolean }
): boolean {
  if (!cells) return false;
  for (let nth = 0; nth < span ** 2; nth++)
    if (cells.has(at + Math.floor(nth / span) * cols + (nth % span))) return true;
  return false;
}

/** How high up the slab hung flat is that something stands on with its foot; nothing for what stands on none. */
export function slabOf(ground: BattleGround, one: Footing): number | undefined {
  const top = one.up && one.up > 0 ? topUnder(ground, one) : undefined;
  return top && !top.roof && top.high === one.up ? top.high : undefined;
}

/**
 * A ground as it is to whoever goes about on foot on a slab hung over it so many feet up: nothing of what is under
 * that, and a drop all about it.
 */
export function groundOnSlab({ raised = [] }: BattleGround, past: BattleGround, high: number): BattleGround {
  const slabs = raised.filter((wall) => wall.low === high && wall.high === high);
  const isOn = (cell: number): boolean => slabs.some(({ roof }) => roof?.has(cell));
  return { ...past, cells: past.cells.map((bits, cell) => (isOn(cell) ? bits & ~(DROP | ROUGH) : bits | DROP)) };
}

/** The columns and the rows the cells of a wall lie between, the first and the last of both. */
type Bounds = readonly [left: number, top: number, right: number, bottom: number];

const BOUNDS = new WeakMap<RaisedWall['marks'], Bounds>();

function boundsOf(marks: RaisedWall['marks'], cols: number): Bounds {
  let found = BOUNDS.get(marks);
  if (!found) {
    let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const cell of marks.keys()) {
      const [x, y] = [cell % cols, Math.floor(cell / cols)];
      [left, top, right, bottom] = [Math.min(left, x), Math.min(top, y), Math.max(right, x), Math.max(bottom, y)];
    }
    BOUNDS.set(marks, (found = [left, top, right, bottom]));
  }
  return found;
}

/** Whether the way from one point to another may come over any of the cells within some bounds. */
function isAcross([left, top, right, bottom]: Bounds, a: readonly number[], b: readonly number[]): boolean {
  if (Math.max(a[0], b[0]) < left || Math.min(a[0], b[0]) >= right + 1) return false;
  return Math.max(a[1], b[1]) >= top && Math.min(a[1], b[1]) < bottom + 1;
}

/** Whether what goes from one space to another goes over a wall or under it, or neither. */
function wayPast(
  ground: BattleGround,
  { high, low = 0, marks }: RaisedWall,
  from: Footing,
  to: Footing
): 'over' | 'under' | undefined {
  const [here, there] = [heightBy(from, high, low), heightBy(to, high, low)];
  if (here === there) return here !== 'level' ? here : low === high && from !== to ? 'over' : undefined;
  const isUnder = here === 'under' || there === 'under';
  const { cols } = ground.grid;
  const [a, b] = [middleOf(ground, from), middleOf(ground, to)];
  if (!isAcross(boundsOf(marks, cols), a, b)) return low > 0 ? (isUnder ? 'under' : 'over') : undefined;
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) * LOOKS));
  let isMet = false;
  for (let step = 0; step <= steps; step++) {
    const [x, y, height] = a.map((one, nth) => one + ((b[nth] - one) * step) / steps);
    if (!marks.has(Math.floor(y) * cols + Math.floor(x))) continue;
    if (height >= low && height < high) return undefined;
    isMet = true;
  }
  return isMet || low > 0 ? (isUnder ? 'under' : 'over') : undefined;
}
