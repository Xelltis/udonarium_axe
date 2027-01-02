import { CellQueue } from '@axe/domain/rules5e/cell-queue';
import type { Weather } from '@axe/domain/rules5e/climate';
import type { IceOver } from '@axe/domain/rules5e/ice';
import type { EffectArea } from '@axe/domain/rules5e/rules-data';
import {
  beyondShells,
  fitsShells,
  inTheWayOf,
  isAllIn,
  isOver,
  passesShells,
  type Shell,
  solidOf,
} from '@axe/domain/rules5e/shells';
import { groundOnSlab, groundPast, isRoofed, type RaisedWall, slabOf } from '@axe/domain/rules5e/wall-heights';
import { CellGrid, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';

/** The feet a cell is across. */
export const FEET_A_CELL = 5;

/** What a cell of the ground is like. A cell may be several of these at once. */
export const GROUND = {
  /** Nobody stands on it or passes through it. */
  solid: 1,
  /** Nothing is seen through it. */
  opaque: 2,
  /** It takes twice as long to cross. */
  rough: 4,
  /** A drop or a fire nobody crosses but by flying or leaping over it. */
  gap: 8,
  /** Too dark to see into without darkvision. */
  dark: 16,
  /**
   * What sight and arrows go through, though it gives three-quarters cover to what is behind it: bars, set
   * along with {@link GROUND.solid}, or a wall of blades that may be passed through.
   */
  barred: 32,
  /** A shut door: opaque, and solid to whoever cannot open one. */
  door: 64,
  /**
   * Shut fast to whatever would go through, a spell as much as an arrow, though it is seen through: a wall of force.
   */
  sealed: 128,
  /**
   * Not seen through, though it is in the way of nothing going along a line: a wall that is no obstacle, being of
   * fire or of light.
   */
  veiled: 256,
  /** What a ranged attack that is no magic does not go through, as the red of a prismatic wall. */
  noShots: 512,
  /** What a magical ranged attack does not go through, as the orange of a prismatic wall. */
  noMagicShots: 1024,
  /** What no spell is cast through, as the indigo of a prismatic wall. */
  noSpells: 2048,
  /** In dim light, neither bright nor too dark to see into. */
  dim: 4096,
  /** What no body at all goes through, not even one that goes through walls: force. */
  force: 8192,
  /** A drop with a floor laid over it by a wall that lies flat, which is walked over and shuts in what is under it. */
  lidded: 16384,
} as const;

/**
 * A living tree standing on a board: its space, and for one that stands by itself rather than in a grove what it goes by
 * there, the cells it stands on, and what it makes of the ground of those.
 */
export interface StandingTree extends Footing {
  readonly id?: string;
  readonly cells?: readonly number[];
  readonly bars?: number;
}

/** The board a fight takes place on: a grid of squares and what each of them is like. */
export interface BattleGround {
  grid: CellGrid;
  cells: Uint16Array;
  /** The pits that stand open in it. */
  pits?: readonly OpenPit[];
  /** The water standing in it: how many feet deep it is in each cell of it. */
  waters?: ReadonlyMap<number, number>;
  /** The cells of it in which that water runs. */
  running?: ReadonlySet<number>;
  /** How deep the water is in the cells of it that a spell raises it over, or holds it back from (see `tidedBy`). */
  tides?: ReadonlyMap<number, number>;
  /**
   * How high the water of a wave stands in the cells one is on, which nobody flies over but above that (see
   * `WaveAsked`).
   */
  waves?: ReadonlyMap<number, number>;
  /** The cells of its water that a spell froze over, which bear whoever is not under the ice (see `tidedBy`). */
  frozen?: ReadonlySet<number>;
  /** The ice on its own water that bears whoever goes about on it, by the cells of it (see `ice`). */
  ices?: ReadonlyMap<number, IceOver>;
  /** The cells of its water that is as cold as ice: where floes drift about in it, or the ice on it has broken. */
  icy?: ReadonlySet<number>;
  /** The weather over it, where that is any harder on those in it than none. */
  weather?: Weather;
  /** What the land is all about, where it is of a kind some creatures blend into. */
  land?: Land;
  /** The cells of the shut doors that magic keeps from whoever is none of the party (see `StandingSpell.bolts`). */
  bolted?: ReadonlySet<number>;
  /** The living trees standing on it that are as large as a large creature, or larger. */
  trees?: readonly StandingTree[];
  /** Every living plant standing on it that is no creature: those trees, smaller ones, bushes and crops. */
  plants?: readonly Footing[];
  /** The cells of it that burn whoever is in them on and on, of their own: lava, or a vent. */
  fires?: ReadonlySet<number>;
  /** The ceiling over cells of it, and how many feet up that is (see `headroomOf`). */
  ceiling?: { readonly high: number; readonly cells: { get(cell: number): boolean } };
  /** Whether it is out of doors. */
  outdoors?: boolean;
  /** Whether it is out of doors in a storm. */
  stormy?: boolean;
  /** The force that shuts in squares of it, which nobody goes in or out of. */
  shells?: readonly Shell[];
  /** The walls spells raised on it, for what is higher up than they are, or down in a pit under one. */
  raised?: readonly RaisedWall[];
  /**
   * What stands on it of its own, for what is higher up than that is: its walls, its shut doors and all else in the way
   * there, those as high as each other together, each marking what it makes of a cell that nothing taller makes of it.
   */
  blocks?: readonly RaisedWall[];
}

/** A kind of land some creatures are hard to make out in. */
export type Land = 'rocky' | 'snowy';

/** Whether it is stone those on some ground stand on: any floor there is but open country, where that is not rocky. */
export function isOnStone({ outdoors, land }: Pick<BattleGround, 'outdoors' | 'land'>): boolean {
  return !outdoors || land === 'rocky';
}

/** A pit that stands open: the cells of it, and how many feet below the ground its floor is. */
export interface OpenPit {
  readonly cells: readonly number[];
  readonly deep: number;
}

/** A stretch of heights, in feet off the ground: from the lowest of them to the highest, both among them. */
export interface Stretch {
  readonly low: number;
  readonly high: number;
}

/** A creature's place: the cell of its top left corner, and how many cells it is across. */
export interface Footing {
  at: number;
  span: number;
  /**
   * Feet above the ground it is held up at, where something holds it up off it, as a spell lifting a creature does; and
   * below it, less than nothing, for what is down in a pit.
   */
  up?: number;
  /** Whether it fell up on to the ceiling, and goes about on that as others do on the ground (see `settleUpended`). */
  overhead?: boolean;
  /**
   * What it is within, away from the ground: the creature that has it inside of it, by its id, the ethereal plane (see
   * `ETHEREAL`), or the ground itself (see `UNDERGROUND`). Nothing out there comes at it but what is within the same,
   * and that creature, which it comes at in turn (see {@link areApart}). Nothing for one out on the ground.
   */
  within?: string;
  /** What it goes by, for a creature. */
  id?: string;
}

/** Where somebody is, or was, over the board, whatever it takes up there: its cell, and how high up it is. */
export type Place = Pick<Footing, 'at' | 'up'>;

/** What one on the ethereal plane is within (see `Footing.within`). */
export const ETHEREAL = 'ethereal';

/** Whether something is on the ethereal plane. */
export function isEthereal({ within }: Footing): boolean {
  return within === ETHEREAL;
}

/** What one that has burrowed into the ground is within, all of it covered (see `Footing.within`). */
export const UNDERGROUND = 'underground';

/** Whether something is in the ground. */
export function isUnderground({ within }: Footing): boolean {
  return within === UNDERGROUND;
}

/** Whether something is inside of a creature. */
export function isInside(footing: Footing): boolean {
  return footing.within !== undefined && !isEthereal(footing) && !isUnderground(footing);
}

/**
 * Whether two are where neither comes at the other: within things not the same, neither of them what the other is
 * within. A space, taken for itself, is on the ethereal plane for whoever is there; and inside of a creature the very
 * cell somebody is at is where that one is. One in the ground has it on every side, and is apart from everything but
 * itself.
 */
export function areApart(a: Footing, b: Footing): boolean {
  if (isUnderground(a) || isUnderground(b)) return a.id === undefined || a.id !== b.id;
  return a.within !== b.within && !holdsWithin(a, b) && !holdsWithin(b, a);
}

/** Whether something is within a creature, or a space, taken for itself, is where something within anything is. */
function holdsWithin(of: Footing, one: Footing): boolean {
  if (one.within === undefined) return false;
  if (of.id !== undefined) return of.id === one.within;
  return of.within === undefined && (isEthereal(one) || of.at === one.at);
}

/**
 * The shells of force there are for one that is somewhere: none inside of a creature, and on the ethereal plane those
 * that stand there as well.
 */
export function shellsFor({ shells = [] }: BattleGround, footing: Footing): readonly Shell[] {
  if (shells.length < 1 || isInside(footing)) return [];
  return isEthereal(footing) ? shells.filter(({ beyond }) => beyond) : shells;
}

/** Whether a body gets from one space to another as far as the force goes that shuts in either of them, or is over one. */
export function isUnshut(ground: BattleGround, from: Footing, to: Footing): boolean {
  return !isRoofed(ground, from, to, GROUND.solid) && passesShells(ground.grid.cols, shellsFor(ground, from), from, to);
}

/**
 * Those of the cells of an area lying on the ground that it comes to for the force there that lets nothing through: on
 * the side of each shell the middle of the area is on; and of an area with no middle, those outside, but where all of
 * it is inside.
 */
export function unshutCells(
  { grid, shells = [] }: BattleGround,
  cells: readonly number[],
  middle?: number
): readonly number[] {
  const shut = solidOf(shells);
  if (shut.length < 1) return cells;
  const sides = shut.map((shell) => {
    const isIn = (cell: number): boolean => isOver(grid.cols, shell, cell);
    return { isIn, side: middle === undefined ? cells.every(isIn) : isIn(middle) };
  });
  return cells.filter((cell) => sides.every(({ isIn, side }) => isIn(cell) === side));
}

/** Whether somebody is all inside of what force shuts in. */
export function isShutIn(ground: BattleGround, one: Footing): boolean {
  return shellsFor(ground, one).some((shell) => isAllIn(ground.grid.cols, shell, one));
}

/** The shells of force that somebody all inside of them has to come out of to be in another space. */
export function shellsAbout(ground: BattleGround, from: Footing, to: Footing): readonly Shell[] {
  const { cols } = ground.grid;
  return shellsFor(ground, from).filter((one) => isAllIn(cols, one, from) && !isAllIn(cols, one, to));
}

/** Ground of so many columns and rows with nothing on it. */
export function openGround(cols: number, rows: number, sizePx = 50): BattleGround {
  return { grid: { cols, rows, sizePx, type: 0 }, cells: new Uint16Array(cols * rows) };
}

/** Whether a cell is of a kind; a cell off the board is solid and opaque. */
export function groundIs(ground: BattleGround, cell: number, kind: number): boolean {
  if (cell < 0 || cell >= ground.cells.length) return (kind & (GROUND.solid | GROUND.opaque)) !== 0;
  return (ground.cells[cell] & kind) !== 0;
}

/** The cells of the ground a creature stands on, those off the board left out: none for one within something. */
export function footprintOf(grid: CellGrid, footing: Footing): number[] {
  return footing.within === undefined ? spaceOf(grid, footing) : [];
}

/**
 * The cells somebody takes up to a creature: those of its space where both are on the ground, in it, or on the ethereal
 * plane.
 */
export function footprintFor(grid: CellGrid, of: Footing, one: Footing): number[] {
  const isElsewhere = isEthereal(one) !== isEthereal(of) || isUnderground(one) !== isUnderground(of);
  return isInside(one) || isElsewhere ? [] : spaceOf(grid, one);
}

/** The cells of a space, wherever that is, those off the board left out. */
export function spaceOf(grid: CellGrid, { at, span }: Pick<Footing, 'at' | 'span'>): number[] {
  if (span === 1) return [at];
  const col = at % grid.cols;
  const row = Math.floor(at / grid.cols);
  const cells: number[] = [];
  for (let down = 0; down < span; down++) {
    for (let across = 0; across < span; across++) {
      const cell = cellIndexOf(grid, col + across, row + down);
      if (cell >= 0) cells.push(cell);
    }
  }
  return cells;
}

/** How many cells apart two creatures stand, sideways and down; nothing where they overlap. */
function gapOf(grid: CellGrid, a: Footing, b: Footing): { across: number; down: number } {
  const aCol = a.at % grid.cols;
  const aRow = Math.floor(a.at / grid.cols);
  const bCol = b.at % grid.cols;
  const bRow = Math.floor(b.at / grid.cols);
  return {
    across: Math.max(0, bCol - (aCol + a.span - 1), aCol - (bCol + b.span - 1)),
    down: Math.max(0, bRow - (aRow + a.span - 1), aRow - (bRow + b.span - 1)),
  };
}

/**
 * The feet between two creatures, a step across a corner counting as one along a side, and a step up or down as one
 * along it: the more of the feet between them on the ground and those between them one above the other. There is no
 * going from one to the other where they are apart (see {@link areApart}), and none is needed inside of a creature.
 */
export function feetBetween(grid: CellGrid, a: Footing, b: Footing): number {
  if (areApart(a, b)) return Infinity;
  if (a.within !== b.within && (isInside(a) || isInside(b))) return 0;
  const { across, down } = gapOf(grid, a, b);
  return Math.max(across * FEET_A_CELL, down * FEET_A_CELL, feetAbove(a, b));
}

/** How far apart the middles of two spaces are as the crow flies, in cells: to tell the straighter of two ways. */
export function crowBetween({ cols }: CellGrid, a: Footing, b: Footing): number {
  const across = ({ at, span }: Footing): number => (at % cols) + span / 2;
  const down = ({ at, span }: Footing): number => Math.floor(at / cols) + span / 2;
  return Math.hypot(across(a) - across(b), down(a) - down(b));
}

/**
 * The feet between the heights two things take up, one above the other, counted as the feet between two spaces side by
 * side are: each as high as it is across, from where it is held up; nothing where they are as high as each other.
 */
export function feetAbove(a: Footing, b: Footing): number {
  const low = (one: Footing): number => one.up ?? 0;
  const top = (one: Footing): number => low(one) + (one.span - 1) * FEET_A_CELL;
  return Math.max(0, low(b) - top(a), low(a) - top(b));
}

/** Whether two spaces are as high up as each other with any of what they take up, each as high as it is across. */
export function isLevelWith(a: Footing, b: Footing): boolean {
  const top = ({ span, up = 0 }: Footing): number => up + span * FEET_A_CELL;
  return (a.up ?? 0) < top(b) && (b.up ?? 0) < top(a);
}

/** The pit something is down in, below the brink of it; none for what is over one or on the ground. */
export function pitOf({ grid, pits = [] }: BattleGround, footing: Footing): OpenPit | undefined {
  if ((footing.up ?? 0) >= 0 || pits.length === 0) return undefined;
  const cells = footprintOf(grid, footing);
  return pits.find((pit) => pit.cells.some((cell) => cells.includes(cell)));
}

/** Whether all of the space of something down in a pit is under a floor laid over that. */
export function isLidded(ground: BattleGround, footing: Footing): boolean {
  if (!pitOf(ground, footing)) return false;
  return footprintOf(ground.grid, footing).every((cell) => groundIs(ground, cell, GROUND.lidded));
}

/**
 * The space a creature takes up as it comes to a cell with no more said of how high up it goes: as far down as it is
 * where that is still in the pit it is in, and on the ground out of that; and as high up as it is, where it is off that.
 */
export function spaceAt(ground: BattleGround, footing: Footing, at: number): Footing {
  const { span, up = 0 } = footing;
  const pit = pitOf(ground, footing);
  const stays = pit
    ? footprintOf(ground.grid, { at, span }).some((cell) => pit.cells.includes(cell))
    : at === footing.at || up > 0;
  return { at, span, ...(up && stays ? { up } : {}) };
}

/**
 * Whether the brink of a pit keeps two things from each other, one of them down in it: the deeper the top of that one
 * lies below the brink and the farther back from the pit the other is, the higher that one's top has to be and the
 * wider the pit for a line from the one to the other to clear the brink.
 */
function isBelowBrink(ground: BattleGround, from: Footing, to: Footing): boolean {
  const shuts = (low: Footing, other: Footing): boolean => {
    const pit = pitOf(ground, low);
    if (!pit) return false;
    if (isLidded(ground, low) && pitOf(ground, other) !== pit) return true;
    const under = -(low.up ?? 0) - low.span * FEET_A_CELL;
    if (under <= 0) return false;
    const { cols } = ground.grid;
    const across = pit.cells.map((cell) => cell % cols);
    const wide = (Math.max(...across) - Math.min(...across) + 1) * FEET_A_CELL;
    const off = Math.min(...pit.cells.map((at) => feetBetween(ground.grid, { at, span: 1 }, { ...other, up: 0 })));
    const high = Math.max(0, other.up ?? 0) + other.span * FEET_A_CELL;
    return under * Math.max(0, off - FEET_A_CELL) > wide * high;
  };
  return shuts(from, to) || shuts(to, from);
}

/** How a creature may get about. */
export interface Mover extends Footing {
  flies?: boolean;
  /** Whether rough ground is as quick to it as any. */
  sureFooted?: boolean;
  /** Whether it walks on top of fire that runs over the ground, as on what is solid (see `BattleGround.fires`). */
  treads?: boolean;
  /** Whether it can open a door in its way. */
  opens?: boolean;
  /** Whether it is none of the party, whom the doors magic shuts to all others open to (see `BattleGround.bolted`). */
  strange?: boolean;
  /** How many cells across the narrowest way it goes by is: as many as it is itself, where nothing is said. */
  narrowest?: number;
  /** Whether it goes through any opening there is, as between the bars of a grating. */
  flows?: boolean;
  /** Whether it goes through walls and shut doors, all but what no body goes through. */
  phases?: boolean;
  /** How far it leaps over what it may not walk on, in feet: with ten feet gone on foot before it, and without. */
  leaps?: { running: number; standing: number };
  /** The feet it has just gone on foot, which count toward a leap it takes from where it is. */
  onFoot?: number;
}

/** The feet on foot a leap is the longer for. */
export const RUN_UP = 10;

/** How a mover goes about a ground: where there is room for it, and which steps it may take. */
export interface Gait {
  /** Whether there is room for it at a cell, be it less than it takes up. */
  isOpen: (cell: number) => boolean;
  /** Whether there is less room for it at a cell than it takes up, though it may be there. */
  isTight: (cell: number) => boolean;
  /** Whether it gets from a cell to one beside it in a step: it cuts the corner of no wall, and goes through none. */
  mayStep: (from: number, to: number) => boolean;
  /**
   * What it would leap over from a cell to land on the other side of, going one of the eight ways: the cells of its
   * way there, the one it lands on the last, and the feet across what it leaps over; nothing where there is nothing
   * it may not walk on ahead of it, or no landing beyond.
   */
  leapFrom: (from: number, dx: number, dy: number) => Leap | undefined;
}

/** A leap over what one may not walk on. */
export interface Leap {
  cells: number[];
  /** The feet across what is leapt over, which is how far the leap has to carry. */
  gap: number;
  /** The feet of moving it takes. */
  feet: number;
  /**
   * How many feet down into a pit one goes with it, holding on to the wall of that or on the wing, where it goes over
   * the brink of one of its own will; none for one that jumps in (see `stepsDown`).
   */
  down?: number;
}

/** What bears on how a mover goes about a ground besides the ground itself. */
interface GaitWay {
  holes?: ReadonlySet<number>;
  /** Where it is, for what shuts it in or out, where that is not so high up as it goes about. */
  from?: Footing;
}

/** What a mover makes of a cell of a ground: one with fire on it is none to fall into for what walks on top of that. */
function kindFor({ cells, fires }: BattleGround, { treads }: Pick<Mover, 'treads'>): (cell: number) => number {
  if (!treads || !fires?.size) return (cell) => cells[cell];
  return (cell) => (fires.has(cell) ? cells[cell] & ~GROUND.gap : cells[cell]);
}

/** Which cells of a ground stop a mover, as it goes on foot or on the wing. */
function stopsFor(
  ground: BattleGround,
  { flies, opens, flows, phases, strange, treads }: Omit<Mover, keyof Footing>
): (cell: number) => boolean {
  const solid = phases ? GROUND.force : GROUND.solid | (opens ? 0 : GROUND.door);
  const stops = solid | (flies ? 0 : GROUND.gap);
  const bars = GROUND.solid | GROUND.barred;
  const letsBy = (kind: number): boolean =>
    flows === true && (kind & (bars | GROUND.sealed | GROUND.opaque)) === bars && (flies || (kind & GROUND.gap) === 0);
  const { bolted } = ground;
  const kindOf = kindFor(ground, { treads });
  const isBolted = (cell: number): boolean =>
    strange === true && !phases && (kindOf(cell) & GROUND.door) !== 0 && bolted?.has(cell) === true;
  return (cell) => ((kindOf(cell) & stops) !== 0 || isBolted(cell)) && !letsBy(kindOf(cell));
}

/** Whether a space is all on the board and nothing stops one in it. */
function isClear({ grid }: BattleGround, { at, span }: Footing, stops: (cell: number) => boolean): boolean {
  if (span === 1) return !stops(at);
  const col = at % grid.cols;
  const row = Math.floor(at / grid.cols);
  if (col + span > grid.cols || row + span > grid.rows) return false;
  for (let down = 0; down < span; down++) {
    for (let across = 0; across < span; across++) {
      if (stops(at + down * grid.cols + across)) return false;
    }
  }
  return true;
}

/** Whether a creature of a size has room at a cell, walls and drops counted and other creatures not. */
export function hasRoom(ground: BattleGround, footing: Footing, flies = false, opens = false): boolean {
  const fits = fitsShells(ground.grid.cols, shellsFor(ground, footing), footing);
  return fits && isClear(ground, footing, stopsFor(groundPast(ground, footing), { flies, opens }));
}

/** Whether there is a wall, or a door shut, beside a space, as high up as that is, to push off or to hold on to. */
export function isBesideWall(on: BattleGround, spot: Footing): boolean {
  const ground = groundPast(on, spot);
  const { grid } = ground;
  return footprintOf(grid, spot).some((cell) =>
    NEIGHBOURS.some(([dx, dy]) => {
      const next = cellIndexOf(grid, (cell % grid.cols) + dx, Math.floor(cell / grid.cols) + dy);
      return next >= 0 && groundIs(ground, next, GROUND.solid | GROUND.door);
    })
  );
}

/**
 * How a mover goes about a ground. One that goes by a way narrower than itself draws itself in: its space lies over
 * the walls beside the way, and it is in as much of that as is open and hangs together, which has to have room for
 * one as small as the narrowest way it goes by. It gets from one space to the next where it is in both of them at
 * once, so that it goes through no wall on the way. One that is down a drop, or in a fire, goes about in it; and one on
 * a slab a spell hung there, on that alone (see `groundOnSlab`).
 */
export function gaitOn(on: BattleGround, goes: Mover, way: GaitWay = {}): Gait {
  const past = groundPast(on, goes);
  const slab = goes.overhead ? slabOf(on, goes) : undefined;
  const mover = slab ? { ...goes, flies: false } : goes;
  const ground = slab ? groundOnSlab(on, past, slab) : past;
  const { grid } = ground;
  const { span } = mover;
  const least = Math.max(1, Math.min(span, mover.narrowest ?? span));
  const shells = shellsFor(ground, mover);
  const beyond = beyondShells(grid.cols, shells, mover, way.from);
  const gapped = shells.filter(({ gaps = [] }) => gaps.length > 0);
  const spaceOver = (cell: number): Footing => ({ at: cell, span, up: goes.up });
  const shutBy = (walls: (cell: number) => boolean): ((cell: number) => boolean) =>
    beyond ? (cell) => walls(cell) || beyond(cell) : walls;
  const stops = shutBy(stopsFor(ground, mover));
  const inAir = shutBy(stopsFor(ground, { ...mover, flies: true, opens: false }));
  const isOnHole = (cell: number): boolean =>
    way.holes !== undefined &&
    way.holes.size > 0 &&
    footprintOf(grid, { at: cell, span }).some((one) => way.holes?.has(one) === true);
  const known = new Map<number, readonly number[]>();
  const bodies = (cell: number): readonly number[] => {
    let found = known.get(cell);
    if (!found) known.set(cell, (found = bodiesIn(ground, { at: cell, span }, least, stops)));
    return found;
  };
  const isOpen = (cell: number): boolean =>
    !isOnHole(cell) && isRoomy(cell) && fitsShells(grid.cols, gapped, spaceOver(cell));
  const isRoomy = (cell: number): boolean =>
    least === span ? isClear(ground, { at: cell, span }, stops) : bodies(cell).length > 0;
  const flownOver = (cell: number): boolean => isClear(ground, { at: cell, span }, inAir);
  const meet = (from: number, to: number): boolean => {
    if (!passesShells(grid.cols, gapped, spaceOver(from), spaceOver(to))) return false;
    if (least === span) return true;
    const own = bodies(from);
    return own.length === 0 || bodies(to).some((one) => own.includes(one));
  };
  const isShutDoor = (cell: number): boolean => groundIs(ground, cell, GROUND.door);
  const isIn = (cell: number): boolean =>
    !slab && !isOpen(cell) && footprintOf(grid, { at: cell, span }).some((one) => groundIs(ground, one, GROUND.gap));
  const mayStep = (from: number, to: number): boolean => {
    if (isIn(from) && flownOver(to)) return true;
    if (!isOpen(to)) return false;
    const { dx, dy } = stepOf(grid, from, to);
    if (dx === 0 || dy === 0) return meet(from, to);
    return [from + dx, from + dy * grid.cols].every(
      (beside) => isOpen(beside) && meet(from, beside) && meet(beside, to)
    );
  };
  const isTight = (cell: number): boolean =>
    least < span && isOpen(cell) && !isClear(ground, { at: cell, span }, stops);
  return {
    isOpen,
    isTight,
    mayStep,
    leapFrom: (from, dx, dy) => {
      const cells: number[] = [];
      let col = from % grid.cols;
      let row = Math.floor(from / grid.cols);
      let isOver = false;
      for (;;) {
        const last = cells.length > 0 ? cells[cells.length - 1] : from;
        col += dx;
        row += dy;
        const next = cellIndexOf(grid, col, row);
        if (next < 0) return undefined;
        if (dx !== 0 && dy !== 0 && ![last + dx, last + dy * grid.cols].every((one) => isOpen(one) || flownOver(one))) {
          return undefined;
        }
        cells.push(next);
        if (isOpen(next) && (isOver || !isTight(next))) break;
        if (!flownOver(next)) return undefined;
        isOver ||= !isOpen(next);
      }
      if (cells.length < 2 || footprintOf(grid, { at: cells[cells.length - 1], span }).some(isShutDoor))
        return undefined;
      const spaces = (cell: number): readonly number[] => (least === span ? [cell] : bodies(cell));
      const across = Math.min(
        ...spaces(from).flatMap((one) =>
          spaces(cells[cells.length - 1]).map((other) =>
            feetBetween(grid, { at: one, span: least }, { at: other, span: least })
          )
        )
      );
      if (across === Infinity || across <= FEET_A_CELL) return undefined;
      return { cells, gap: across - FEET_A_CELL, feet: Math.max(cells.length * FEET_A_CELL, across) };
    },
  };
}

/**
 * The spaces of a size within a larger one that nothing stops one in, all of them together, or none that fall apart.
 */
function bodiesIn(
  ground: BattleGround,
  { at, span }: Footing,
  least: number,
  stops: (cell: number) => boolean
): readonly number[] {
  const { cols, rows } = ground.grid;
  if ((at % cols) + span > cols || Math.floor(at / cols) + span > rows) return [];
  const found: number[] = [];
  for (let down = 0; down <= span - least; down++) {
    for (let across = 0; across <= span - least; across++) {
      const one = at + down * cols + across;
      if (isClear(ground, { at: one, span: least }, stops)) found.push(one);
    }
  }
  if (found.length < 2) return found;
  const joined = new Set([found[0]]);
  for (const one of joined) {
    for (const beside of [one + 1, one - 1, one + cols, one - cols]) if (found.includes(beside)) joined.add(beside);
  }
  return joined.size === found.length ? found : [];
}

/** What is in the way of a mover, and what it would rather not do. */
export interface InTheWay {
  /** Cells nobody passes: those of an enemy. */
  shut?: ReadonlySet<number>;
  /** Cells somebody stands on that may be passed through but not stopped on. */
  taken?: ReadonlySet<number>;
  /** Cells somebody stands on that are as slow to pass through as rough ground. */
  slow?: ReadonlySet<number>;
  /** Cells it does not set foot on, though it may leap over them as over a drop: those of traps it knows of. */
  holes?: ReadonlySet<number>;
  /** What else counts against a step from one cell to another, in feet; it costs no movement. */
  dread?: (from: number, to: number) => number;
  /** The feet a step from one cell to another costs, in place of five, and ten into rough ground. */
  cost?: (from: number, to: number) => number;
  /** How many times over the feet of a leap from one cell to another count, in place of once. */
  aloft?: (from: number, to: number) => number;
}

/** Where a mover can get to: the feet it takes to reach each cell, and the way there. */
export interface Reach {
  feet: Float64Array;
  /** What was dreaded on the way to each cell, summed. */
  dread: Float64Array;
  /** Whether the mover may stop on a cell it can reach. */
  stops: (cell: number) => boolean;
  /** The cells of the way to a cell it can reach, the first of them where it stands, those it leaps over among them. */
  way: (cell: number) => number[];
  /** How many feet off the ground it is as it comes to rest on a cell it can reach. */
  up: (cell: number) => number;
}

/** The eight ways a step goes, across and down: straight ones first. */
export const STEPS: readonly (readonly [number, number])[] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
  [1, -1],
  [1, 1],
  [-1, 1],
  [-1, -1],
];

/** Which way a step from one cell to one beside it goes, across and down. */
function stepOf({ cols }: CellGrid, from: number, to: number): { dx: number; dy: number } {
  return { dx: (to % cols) - (from % cols), dy: Math.floor(to / cols) - Math.floor(from / cols) };
}

/**
 * Every cell a mover can get to within so many feet, by the way that costs it least.
 *
 * A step is five feet whichever way it goes, and ten into rough ground. No step cuts the corner of
 * a wall. What is dreaded is weighed along with the feet when ways are compared, and left out of
 * the feet counted.
 *
 * One that leaps goes over what it may not walk on, as far as its leap carries: farther with a run up to
 * it, which it may take by stepping back first, so that on ground with something to leap over each cell is
 * come to in as many ways as there are steps of a run.
 */
export function reachOf(ground: BattleGround, mover: Mover, feet: number, way: InTheWay = {}): Reach {
  const { grid, cells } = ground;
  const count = cells.length;
  const { leaps } = mover;
  const hasGaps = (way.holes?.size ?? 0) > 0 || cells.some((kind) => (kind & GROUND.gap) !== 0);
  const isLeaping = leaps !== undefined && !mover.flies && leaps.running >= FEET_A_CELL && hasGaps;
  const runs = isLeaping ? RUN_UP / FEET_A_CELL : 0;
  const states = count * (runs + 1);
  const spent = new Float64Array(states).fill(Infinity);
  const weight = new Float64Array(states).fill(Infinity);
  const dread = new Float64Array(states);
  const from = new Int32Array(states).fill(-1);
  const done = new Uint8Array(states);
  const queue = new CellQueue();
  const gait = gaitOn(ground, mover, way);
  const footprint = (cell: number): number[] => footprintOf(grid, { at: cell, span: mover.span });
  const anyOf = (set: ReadonlySet<number> | undefined, cell: number): boolean =>
    set !== undefined && set.size > 0 && footprint(cell).some((one) => set.has(one));
  const come = (state: number, into: number, cost: number, feared: number, aslant: boolean): void => {
    const sum = spent[state] + cost;
    if (sum > feet || done[into]) return;
    const heavy = weight[state] + cost + feared + (aslant ? 0.01 : 0);
    if (heavy >= weight[into]) return;
    dread[into] = dread[state] + feared;
    weight[into] = heavy;
    spent[into] = sum;
    from[into] = state;
    queue.push(into, heavy);
  };
  const start = mover.at + count * Math.min(runs, Math.floor((mover.onFoot ?? 0) / FEET_A_CELL));
  spent[start] = 0;
  weight[start] = 0;
  queue.push(start, 0);
  for (let state = queue.pop(); state >= 0; state = queue.pop()) {
    if (done[state]) continue;
    done[state] = 1;
    const at = state % count;
    const run = (state - at) / count;
    const col = at % grid.cols;
    const row = Math.floor(at / grid.cols);
    for (const [dx, dy] of STEPS) {
      const next = cellIndexOf(grid, col + dx, row + dy);
      if (next < 0) continue;
      const aslant = dx !== 0 && dy !== 0;
      if (gait.mayStep(at, next)) {
        if (anyOf(way.shut, next)) continue;
        const slow =
          (!mover.flies && !mover.sureFooted && footprint(next).some((one) => (cells[one] & GROUND.rough) !== 0)) ||
          anyOf(way.slow, next);
        const cost = way.cost ? way.cost(at, next) : (slow ? 2 : 1) * FEET_A_CELL;
        come(state, next + count * Math.min(runs, run + 1), cost, way.dread?.(at, next) ?? 0, aslant);
      }
      if (isLeaping && (!gait.isOpen(next) || gait.isTight(next))) {
        const leap = gait.leapFrom(at, dx, dy);
        if (!leap || leap.gap > (run >= runs ? leaps.running : leaps.standing)) continue;
        if (leap.cells.some((one) => anyOf(way.shut, one))) continue;
        let times = 1;
        let feared = 0;
        leap.cells.forEach((one, nth) => {
          const before = nth > 0 ? leap.cells[nth - 1] : at;
          times = Math.max(times, way.aloft?.(before, one) ?? 1);
          feared += way.dread?.(before, one) ?? 0;
        });
        come(state, leap.cells[leap.cells.length - 1], leap.feet * times, feared, aslant);
      }
    }
  }
  const best = new Int32Array(count).fill(-1);
  for (let state = 0; state < states; state++) {
    const at = state % count;
    if (weight[state] < Infinity && (best[at] < 0 || weight[state] < weight[best[at]])) best[at] = state;
  }
  const kept = (all: Float64Array, none: number): Float64Array =>
    runs === 0 ? all : Float64Array.from(best, (state) => (state < 0 ? none : all[state]));
  return {
    feet: kept(spent, Infinity),
    dread: kept(dread, 0),
    stops: (cell) => best[cell] >= 0 && !anyOf(way.taken, cell),
    way: (cell) => {
      const back: number[] = [];
      for (let state = best[cell]; state >= 0; state = from[state]) {
        const at = state % count;
        const last = back.length > 0 ? back[back.length - 1] : at;
        back.push(...between(grid, last, at), at);
      }
      return back.reverse();
    },
    up: (cell) => spaceAt(ground, mover, cell).up ?? 0,
  };
}

/** The cells between two that lie on a straight line, from the one to the other. */
function between(grid: CellGrid, from: number, to: number): number[] {
  const { dx, dy } = stepOf(grid, from, to);
  const steps = Math.max(Math.abs(dx), Math.abs(dy));
  return Array.from({ length: Math.max(0, steps - 1) }, (_, at) => {
    const share = (at + 1) / steps;
    return from + Math.round(dx * share) + Math.round(dy * share) * grid.cols;
  });
}

/** The cells of the way to a cell, the first of them where the mover stands; empty for one out of reach. */
export function wayTo(reach: Reach, cell: number): number[] {
  return cell < 0 || !(reach.feet[cell] < Infinity) ? [] : reach.way(cell);
}

/** A point of the board, or a way across it, in cells across and down. */
export interface Spot {
  x: number;
  y: number;
}

/**
 * Whether a straight line between two points crosses a cell of a kind, or one `shut` for something else, the points
 * given in cells. The cells the points lie in are not counted.
 */
function crosses(ground: BattleGround, from: Spot, to: Spot, kind: number, shut?: (cell: number) => boolean): boolean {
  const { grid } = ground;
  const stops = (cell: number): boolean => groundIs(ground, cell, kind) || (shut !== undefined && shut(cell));
  let col = Math.floor(from.x);
  let row = Math.floor(from.y);
  const lastCol = Math.floor(to.x);
  const lastRow = Math.floor(to.y);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const stepX = Math.sign(dx);
  const stepY = Math.sign(dy);
  const eachX = dx === 0 ? Infinity : Math.abs(1 / dx);
  const eachY = dy === 0 ? Infinity : Math.abs(1 / dy);
  let nextX = dx === 0 ? Infinity : (stepX > 0 ? col + 1 - from.x : from.x - col) * eachX;
  let nextY = dy === 0 ? Infinity : (stepY > 0 ? row + 1 - from.y : from.y - row) * eachY;
  for (let left = grid.cols + grid.rows + 2; left > 0 && (col !== lastCol || row !== lastRow); left--) {
    if (Math.abs(nextX - nextY) < 1e-9) {
      const beside = stops(cellIndexOf(grid, col + stepX, row));
      if (beside && stops(cellIndexOf(grid, col, row + stepY))) return true;
      col += stepX;
      row += stepY;
      nextX += eachX;
      nextY += eachY;
    } else if (nextX < nextY) {
      col += stepX;
      nextX += eachX;
    } else {
      row += stepY;
      nextY += eachY;
    }
    if (col === lastCol && row === lastRow) return false;
    if (stops(cellIndexOf(grid, col, row))) return true;
  }
  return false;
}

const INSET = 0.08;

/** The corners of a creature's space, drawn in a little, and its middle first. */
function spotsOf(grid: CellGrid, { at, span }: Footing): Spot[] {
  const col = at % grid.cols;
  const row = Math.floor(at / grid.cols);
  return [
    { x: col + span / 2, y: row + span / 2 },
    { x: col + INSET, y: row + INSET },
    { x: col + span - INSET, y: row + INSET },
    { x: col + INSET, y: row + span - INSET },
    { x: col + span - INSET, y: row + span - INSET },
  ];
}

/** What stops a line drawn for something to go along it: what is not seen through, and what is shut fast. */
const SHUT_TO_LINES = GROUND.opaque | GROUND.sealed;

/** Whether lines drawn on a board are open, by the places they run between. */
type Lines = Map<number, boolean>;

/** The lines already drawn on a board, by what stops them. */
const LINES = new WeakMap<Uint16Array, Map<number, Lines>>();

/**
 * The lines drawn on boards whose walls lie alike: those that stop a line, and those one who takes up several cells
 * draws itself in between.
 */
interface AlikeBoards {
  readonly cols: number;
  readonly kind: number;
  readonly walls: Uint16Array;
  readonly lines: Lines;
}

/** The boards that take part in {@link AlikeBoards}, by their cells (see {@link shareLines}). */
const SHARING = new WeakSet<Uint16Array>();

/** How many lots of boards with their walls alike have their lines kept, and how many lines are kept of each. */
const ALIKE_KEPT = 12;
const LINES_KEPT = 60000;

/** The boards last drawn on, the last of them last. */
const alike: AlikeBoards[] = [];

/**
 * Has the lines drawn on a board go for every other so shared whose walls lie alike, for one read off a table: it is read
 * anew with every step taken there, and hardly ever has a wall or a door of it changed. Its cells are not to be written
 * over from then on, but to be copied for whatever changes them.
 */
export function shareLines({ cells }: BattleGround): void {
  SHARING.add(cells);
}

/** The lines already drawn that something of a kind stops, on this board or on one it shares them with. */
function linesOn({ grid, cells, shells }: BattleGround, kind: number): Lines {
  let kinds = LINES.get(cells);
  if (!kinds) LINES.set(cells, (kinds = new Map()));
  let lines = kinds.get(kind);
  if (lines) return lines;
  if (shells || !SHARING.has(cells)) lines = new Map();
  else {
    const told = kind | GROUND.solid | GROUND.door;
    const isAlike = (one: AlikeBoards): boolean =>
      one.kind === kind &&
      one.cols === grid.cols &&
      one.walls.length === cells.length &&
      one.walls.every((walls, cell) => walls === (cells[cell] & told));
    const nth = alike.findIndex(isAlike);
    const [known = { cols: grid.cols, kind, walls: cells.map((marks) => marks & told), lines: new Map() }] =
      nth < 0 ? [] : alike.splice(nth, 1);
    alike.push(known);
    if (alike.length > ALIKE_KEPT) alike.shift();
    lines = known.lines;
  }
  kinds.set(kind, lines);
  return lines;
}

/**
 * What goes along a line, where some walls let one thing through and not another: a ranged attack, of magic or
 * not, or a spell, which a ranged attack of a spell is both of.
 */
export interface LineGoing {
  shot?: 'plain' | 'magic';
  spell?: boolean;
}

/** What stops a line drawn for something to go along it, by what goes. */
function stopsOf(going: LineGoing | undefined): number {
  const shot = going?.shot === 'plain' ? GROUND.noShots : going?.shot === 'magic' ? GROUND.noMagicShots : 0;
  return SHUT_TO_LINES | shot | (going?.spell ? GROUND.noSpells : 0);
}

/**
 * Whether one creature has a clear line to another for something to go along, past walls, what is shut fast though
 * seen through, and what stops that thing alone; other creatures are not in the way, and nor is what is only not
 * seen through. It is what a blow, a spell or an area needs. On the ethereal plane only walls of force are in the way.
 *
 * Lines are kept for as long as the board is the same, which is why a door opened makes a new one.
 */
export function hasLine(ground: BattleGround, from: Footing, to: Footing, going?: LineGoing): boolean {
  if (isInside(from) || isInside(to)) return !areApart(from, to);
  if (isEitherOff(from, to)) return !areApart(from, to) && isLineOpen(ground, from, to, GROUND.force);
  return !isBelowBrink(ground, from, to) && isLineOpen(ground, from, to, stopsOf(going));
}

/**
 * Whether something may be carried from where it is to another space by one who moves it so many feet at most, as far
 * as a reach of so many feet from that one goes: no further than that from where it was (see {@link feetCarried}),
 * nor out of the reach, and straight there, past nothing solid, as a wall or bars are, nor a shut door. What is only
 * not seen through is no obstacle, nor is a drop it is carried over.
 */
export function mayBeCarried(
  ground: BattleGround,
  mover: Footing,
  from: Footing,
  to: Footing,
  feet: number,
  reach: number
): boolean {
  const { grid } = ground;
  if (feetCarried(grid, from, to) > feet || feetBetween(grid, mover, to) > reach) return false;
  return isUnshut(ground, from, to) && lineOf(groundPast(ground, from, to), from, to, GROUND.solid | GROUND.door);
}

/**
 * The feet something is carried from a space it is somewhere in to a space it takes up, up or down as much as across:
 * from wherever in the first it may be to take up as much as it does in the other, the nearest of those, so that a
 * creature moved as it is moves each part of it as far as any other, and what is held in a space may set out from
 * any of it.
 */
export function feetCarried(grid: CellGrid, from: Footing, to: Footing): number {
  const starts = { at: from.at, span: from.span - to.span + 1, ...(from.up ? { up: from.up } : {}) };
  return feetBetween(grid, starts, { ...to, span: 1 });
}

/** Whether either of two is within something, or on the ethereal plane, where nothing of the ground is between them. */
function isEitherOff(from: Footing, to: Footing): boolean {
  return from.within !== undefined || to.within !== undefined;
}

/** Whether one creature has a clear line of sight to another, past walls; what is seen through does not stop it. */
export function hasSight(ground: BattleGround, from: Footing, to: Footing): boolean {
  if (isEitherOff(from, to)) return !areApart(from, to);
  return !isBelowBrink(ground, from, to) && isLineOpen(ground, from, to, GROUND.opaque | GROUND.veiled);
}

/** Whether nothing of a kind is in the way of a line from one space to another, as high up as both are. */
function isLineOpen(ground: BattleGround, from: Footing, to: Footing, kind: number): boolean {
  return !isRoofed(ground, from, to, kind) && lineOf(groundPast(ground, from, to), from, to, kind);
}

function lineOf(ground: BattleGround, from: Footing, to: Footing, kind: number): boolean {
  if (ground.shells && (from.up || to.up)) return drawLine(ground, from, to, kind);
  const lines = linesOn(ground, kind);
  const key = (from.at * 8 + from.span) * ground.cells.length * 8 + to.at * 8 + to.span;
  const known = lines.get(key);
  if (known !== undefined) return known;
  const clear = drawLine(ground, from, to, kind);
  if (lines.size >= LINES_KEPT) lines.clear();
  lines.set(key, clear);
  return clear;
}

/**
 * The parts of its space a creature is in: the whole of it, or, where it has drawn itself in between walls, the cells
 * of it that are open, so that no line goes out of it on the far side of a wall, or of a shut door, it lies over.
 */
function partsOf(ground: BattleGround, footing: Footing): Footing[] {
  if (footing.span === 1) return [footing];
  const cells = footprintOf(ground.grid, footing);
  const open = cells.filter((cell) => !groundIs(ground, cell, GROUND.solid | GROUND.door));
  return open.length === 0 || open.length === cells.length
    ? [footing]
    : open.map((at) => ({ ...footing, at, span: 1 }));
}

/**
 * What of the shells of force about is in the way of a line drawn for something, by the kind of ground that stops it.
 */
function shutsOf(ground: BattleGround, from: Footing, to: Footing, kind: number): ReturnType<typeof inTheWayOf> {
  if (!ground.shells || (kind & (GROUND.sealed | GROUND.force)) === 0) return undefined;
  return inTheWayOf(ground.grid.cols, solidOf(shellsFor(ground, from)), from, to);
}

function drawLine(ground: BattleGround, from: Footing, to: Footing, kind: number): boolean {
  const shut = shutsOf(ground, from, to, kind);
  if (shut === 'all') return false;
  if (feetBetween(ground.grid, from, to) <= FEET_A_CELL && from.span === 1 && to.span === 1) {
    return !crosses(ground, spotsOf(ground.grid, from)[0], spotsOf(ground.grid, to)[0], kind, shut);
  }
  const starts = partsOf(ground, from).flatMap((part) => spotsOf(ground.grid, part));
  const ends = partsOf(ground, to).flatMap((part) => spotsOf(ground.grid, part));
  return starts.some((start) => ends.some((end) => !crosses(ground, start, end, kind, shut)));
}

/** Whether a creature stands between two others, on the line from the middle of the one to that of the other. */
export function standsBetween(grid: CellGrid, from: Footing, to: Footing, other: Footing): boolean {
  return lineMeets(grid, from, to, new Set(footprintOf(grid, other)));
}

/** Whether the line from the middle of one creature to that of another runs over any of some cells, past its ends. */
export function lineMeets(grid: CellGrid, from: Footing, to: Footing, cells: ReadonlySet<number>): boolean {
  return cellsAlong(grid, from, to)
    .slice(1, -1)
    .some((cell) => cells.has(cell));
}

/** The cells the line from the middle of one creature to that of another runs over, from where it starts to its end. */
export function cellsAlong(grid: CellGrid, from: Footing, to: Footing): number[] {
  const [start] = spotsOf(grid, from);
  const [end] = spotsOf(grid, to);
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(end.x - start.x), Math.abs(end.y - start.y)) * 4));
  return Array.from({ length: steps + 1 }, (_, at) =>
    cellIndexOf(
      grid,
      Math.floor(start.x + ((end.x - start.x) * at) / steps),
      Math.floor(start.y + ((end.y - start.y) * at) / steps)
    )
  );
}

/** Whether bars of force stand between two, the line from the one to the other going in or out of what they shut in. */
function isBarred(ground: BattleGround, from: Footing, to: Footing): boolean {
  const { grid } = ground;
  const barred = shellsFor(ground, from).filter(({ bars }) => bars);
  if (barred.length < 1) return false;
  const along = cellsAlong(grid, from, to);
  return barred.some((shell) => {
    const { gaps = [] } = shell;
    return along.some((cell, at) => {
      const next = along[at + 1];
      if (next === undefined || isOver(grid.cols, shell, cell) === isOver(grid.cols, shell, next)) return false;
      return !gaps.includes(isOver(grid.cols, shell, cell) ? cell : next);
    });
  });
}

/**
 * Whether cells that block sight entirely, as heavily obscured ones do, keep two creatures from seeing each other: any
 * of either one's space lies in them, or the line between their middles runs over them.
 */
export function screenedBy(grid: CellGrid, from: Footing, to: Footing, cells: ReadonlySet<number>): boolean {
  if (cells.size < 1 || isEitherOff(from, to)) return false;
  const inThem = (one: Footing) => footprintOf(grid, one).some((cell) => cells.has(cell));
  return inThem(from) || inThem(to) || lineMeets(grid, from, to, cells);
}

/**
 * What is added to armour class and dexterity saves by what stands between two creatures: nothing,
 * 2 for half cover or 5 for three quarters. Lines are drawn from the best corner of the one to
 * every corner of the other, half cover hiding up to half of those and three quarters more; bars let a line
 * through and count as three quarters, those of force even between two beside each other.
 */
export function coverBetween(on: BattleGround, from: Footing, to: Footing): 0 | 2 | 5 {
  if (!areApart(from, to) && isBarred(on, from, to)) return 5;
  if (isEitherOff(from, to) || feetBetween(on.grid, from, to) <= FEET_A_CELL) return 0;
  const ground = groundPast(on, from, to);
  const force = shutsOf(ground, from, to, SHUT_TO_LINES);
  const shuts = force === 'all' ? () => true : force;
  const parts = partsOf(ground, to);
  const ends = parts.flatMap((part) => spotsOf(ground.grid, part).slice(1));
  let best = ends.length;
  for (const start of partsOf(ground, from).flatMap((part) => spotsOf(ground.grid, part))) {
    let shut = 0;
    for (const end of ends) if (crosses(ground, start, end, SHUT_TO_LINES, shuts)) shut++;
    if (shut < best) best = shut;
    if (best === 0) break;
  }
  if (best > ends.length / 2) return 5;
  if (crosses(ground, spotsOf(ground.grid, from)[0], spotsOf(ground.grid, to)[0], GROUND.barred)) return 5;
  return best === 0 ? 0 : 2;
}

/** A space something takes up on the board, from so many feet off the ground up to so many. */
export interface Standing extends Footing {
  readonly low: number;
  readonly high: number;
}

/**
 * Whether what stands between two hides at least half of the one from the other: of the lines from the best corner of
 * the one to every corner of the other, as `coverBetween` draws them, half of them or more run through any of them, or
 * into what gives cover there anyway. Each line goes from the middle of the height of the one to that of the other,
 * over what is lower than it is there, and under what is up above it.
 */
export function hidesHalf(on: BattleGround, from: Standing, to: Standing, between: readonly Standing[]): boolean {
  const ground = groundPast(on, from, to);
  const { grid } = ground;
  const force = shutsOf(ground, from, to, SHUT_TO_LINES);
  const shuts = force === 'all' ? () => true : force;
  const ends = partsOf(ground, to).flatMap((part) => spotsOf(grid, part).slice(1));
  const starts = partsOf(ground, from).flatMap((part) => spotsOf(grid, part));
  const [start, end] = [from, to].map(({ low, high }) => (low + high) / 2);
  const isHidden = (a: Spot, b: Spot): boolean =>
    between.some((one) => runsThrough(grid, a, b, one, start, end)) || crosses(ground, a, b, SHUT_TO_LINES, shuts);
  return starts.every((a) => ends.filter((b) => isHidden(a, b)).length * 2 >= ends.length);
}

/** Whether a line between two points, so many feet up at either end, runs through the space something takes up. */
function runsThrough(
  grid: CellGrid,
  a: Spot,
  b: Spot,
  { at, span, low, high }: Standing,
  up: number,
  down: number
): boolean {
  const col = at % grid.cols;
  const row = Math.floor(at / grid.cols);
  let [into, out] = [0, 1];
  for (const [p, q, least] of [
    [a.x, b.x, col],
    [a.y, b.y, row],
  ]) {
    const way = q - p;
    if (way === 0) {
      if (p <= least || p >= least + span) return false;
      continue;
    }
    const [one, other] = [(least - p) / way, (least + span - p) / way];
    into = Math.max(into, Math.min(one, other));
    out = Math.min(out, Math.max(one, other));
  }
  if (out - into < 1e-6) return false;
  const [here, there] = [into, out].map((share) => up + (down - up) * share);
  return Math.min(here, there) < high && Math.max(here, there) > low;
}

/**
 * Where an area goes out from: from whoever it goes out from, a cone, a line or what is about them, or from where they
 * put it, on the plane they are on.
 */
export function originOf(area: Pick<EffectArea, 'range'>, source: Footing, at: number): Footing {
  if ((area.range ?? 0) === 0 || at === source.at) return source;
  return isEthereal(source) ? { at, span: 1, within: ETHEREAL } : { at, span: 1 };
}

/**
 * Whether an area reaches as high as one is, or as low. It is measured from whoever it goes out from where it goes out
 * from them or is put where they are, a cone, a line or what is about them, and else from the ground where it is put.
 * It reaches as far above or below that as it reaches across, a cube as many cells as it is across, and as high as it
 * says it stands where it says so; and down into no pit the brink of which is in the way.
 */
export function reachesUpTo(
  ground: BattleGround,
  area: EffectArea,
  source: Footing,
  at: number,
  one: Footing
): boolean {
  const { up = 0, span } = one;
  const { low, high } = heightsReached(area, source, at, span);
  if (up < low || up > high) return false;
  return area.high !== undefined || !isBelowBrink(ground, originOf(area, source, at), one);
}

/** The heights the foot of something of a span may be at for an area to reach it (see {@link reachesUpTo}). */
export function heightsReached(area: EffectArea, source: Footing, at: number, span: number): Stretch {
  if (area.high !== undefined) return { low: 0, high: area.high - FEET_A_CELL };
  const middle = originOf(area, source, at);
  const far = area.shape === 'cube' ? area.size - FEET_A_CELL : area.size;
  const { up = 0 } = middle;
  return { low: up - far - (span - 1) * FEET_A_CELL, high: up + far + (middle.span - 1) * FEET_A_CELL };
}

/**
 * The cells an effect covers, from a creature toward a cell.
 *
 * A sphere, and a cube thrown some way off, sit around the cell, or around a corner of it where a cube is an even
 * number of cells long; a cone, a line and a cube that starts from the creature are turned toward it; an emanation goes
 * out from the creature on every side. Cells behind a wall from where the effect starts are left out, but for an effect
 * that spreads around corners, which reaches them by going round. The cells of walls are left out, but where the
 * `walls` it reaches are asked for, as what it harms of things that stand there. What no spell is cast through stops
 * the area of a spell as a wall does (see `goingOfArea`). One that starts from the creature may be turned `toward` a
 * way of its own, rather than toward the cell. That of a creature inside of another gets no farther than where that one
 * is. One that `pervades` everything goes through walls.
 */
export function cellsOfArea(
  ground: BattleGround,
  area: EffectArea,
  from: Footing,
  aim: number,
  { walls = false, toward }: { walls?: boolean; toward?: Spot } = {}
): number[] {
  if (isInside(from)) return [from.at];
  const { grid, cells } = ground;
  const goes = goingOfArea(area);
  const fromCol = (from.at % grid.cols) + from.span / 2;
  const fromRow = Math.floor(from.at / grid.cols) + from.span / 2;
  const aimCol = (aim % grid.cols) + 0.5;
  const aimRow = Math.floor(aim / grid.cols) + 0.5;
  const size = area.size / FEET_A_CELL;
  const thrown = isThrownArea(area);
  const turn = toward ?? wayToward(grid, from, aim);
  const edge = from.span / 2 / Math.max(Math.abs(turn.x), Math.abs(turn.y), 0.01);
  const start: Footing = thrown ? { at: aim, span: area.span ?? 1 } : from;
  const holds = insideOf(area, size, {
    from,
    grid,
    fromCol,
    fromRow,
    aimCol,
    aimRow,
    turn,
    edge,
    thrown,
  });
  const around = area.spreads ? spreadFrom(ground, start, Math.floor(size + 0.1), stopsOf(goes)) : null;
  const reachCells = Math.ceil(size + from.span + 1);
  const midCol = Math.floor(thrown ? aimCol : fromCol);
  const midRow = Math.floor(thrown ? aimRow : fromRow);
  const found: number[] = [];
  for (let row = Math.max(0, midRow - reachCells); row <= Math.min(grid.rows - 1, midRow + reachCells); row++) {
    for (let col = Math.max(0, midCol - reachCells); col <= Math.min(grid.cols - 1, midCol + reachCells); col++) {
      const cell = row * grid.cols + col;
      if ((!walls && (cells[cell] & GROUND.solid) !== 0) || !holds(col + 0.5, row + 0.5)) continue;
      const isOpen = area.pervades || cell === start.at || around?.has(cell);
      if (isOpen || hasLine(ground, start, { at: cell, span: 1 }, goes)) found.push(cell);
    }
  }
  return found;
}

/** What goes along the lines an area is drawn by, as a wall in the way sees it: a spell, for the area of one. */
export function goingOfArea({ spell }: EffectArea): LineGoing | undefined {
  return spell ? { spell } : undefined;
}

/**
 * The way from the middle of a space to the middle of a cell, of a length of one: none at all, where the cell is the
 * middle of the space.
 */
export function wayToward(grid: CellGrid, from: Footing, aim: number): Spot {
  const x = (aim % grid.cols) + 0.5 - ((from.at % grid.cols) + from.span / 2);
  const y = Math.floor(aim / grid.cols) + 0.5 - (Math.floor(from.at / grid.cols) + from.span / 2);
  const away = Math.hypot(x, y) || 1;
  return { x: x / away, y: y / away };
}

/** Whether an area is put at a point away from whoever makes it, rather than going out from them. */
export function isThrownArea({ shape, range = 0 }: EffectArea): boolean {
  return shape === 'sphere' || shape === 'near' || shape === 'wave' || (shape === 'cube' && range > 0);
}

/** The cells about a cell, along each side and across each corner. */
export const NEIGHBOURS: readonly (readonly [number, number])[] = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
];

/**
 * The cells open to a space within so many steps around corners, for an effect that spreads: a wall
 * or a shut door stops it, and it does not squeeze across a corner between two walls.
 */
function spreadFrom(ground: BattleGround, from: Footing, steps: number, stops: number): ReadonlySet<number> {
  const { grid, cells } = ground;
  const kept = GROUND.solid | GROUND.door | (stops & ~SHUT_TO_LINES);
  const beyond = beyondShells(grid.cols, solidOf(shellsFor(ground, from)), from);
  const shut = (col: number, row: number) => {
    const cell = cellIndexOf(grid, col, row);
    return (cells[cell] & kept) !== 0 || beyond?.(cell) === true;
  };
  let edge = footprintOf(grid, from).filter((cell) => !shut(cell % grid.cols, Math.floor(cell / grid.cols)));
  const reached = new Set(edge);
  for (let step = 0; step < steps && edge.length > 0; step++) {
    const next: number[] = [];
    for (const cell of edge) {
      const col = cell % grid.cols;
      const row = Math.floor(cell / grid.cols);
      for (const [dx, dy] of NEIGHBOURS) {
        const toCol = col + dx;
        const toRow = row + dy;
        if (toCol < 0 || toRow < 0 || toCol >= grid.cols || toRow >= grid.rows || shut(toCol, toRow)) continue;
        if (dx !== 0 && dy !== 0 && shut(toCol, row) && shut(col, toRow)) continue;
        const to = cellIndexOf(grid, toCol, toRow);
        if (reached.has(to)) continue;
        reached.add(to);
        next.push(to);
      }
    }
    edge = next;
  }
  return reached;
}

/** Whether a point so far off the middle of a wave, in cells, is in it, as it runs straight across the way it goes. */
export function isInWave({ size, width = FEET_A_CELL }: EffectArea, off: Spot, way: Spot): boolean {
  const along = off.x * way.x + off.y * way.y;
  const across = off.x * way.y - off.y * way.x;
  return isWithinHalf(along, width / FEET_A_CELL) && isWithinHalf(across, size / FEET_A_CELL);
}

/**
 * Whether what is so far off the middle of something so many cells long is within it: an even number of cells has its
 * middle at the end of one, and so goes a cell farther the one way than the other.
 */
function isWithinHalf(far: number, cells: number): boolean {
  return far > 0.05 - cells / 2 && far <= cells / 2 + 0.05;
}

function insideOf(
  area: EffectArea,
  size: number,
  from: {
    from: Footing;
    grid: CellGrid;
    fromCol: number;
    fromRow: number;
    aimCol: number;
    aimRow: number;
    turn: Spot;
    edge: number;
    thrown: boolean;
  }
): (x: number, y: number) => boolean {
  const { fromCol, fromRow, aimCol, aimRow, turn, edge } = from;
  const half = from.from.span / 2;
  switch (area.shape) {
    case 'sphere':
      return (x, y) => Math.hypot(x - aimCol, y - aimRow) <= size + 0.1;
    case 'near': {
      const over = ((area.span ?? 1) - 1) / 2;
      return (x, y) => Math.max(Math.abs(x - aimCol - over), Math.abs(y - aimRow - over)) - over <= size + 0.1;
    }
    case 'wave':
      return (x, y) => isInWave(area, { x: x - aimCol, y: y - aimRow }, turn);
    case 'emanation':
      return (x, y) => {
        const across = Math.max(0, Math.abs(x - fromCol) - half + 0.5);
        const down = Math.max(0, Math.abs(y - fromRow) - half + 0.5);
        if (across < 0.75 && down < 0.75) return false;
        return Math.hypot(across, down) <= size + 0.5;
      };
    case 'cone':
      return (x, y) => {
        const along = (x - fromCol) * turn.x + (y - fromRow) * turn.y - edge;
        const aside = Math.abs((x - fromCol) * turn.y - (y - fromRow) * turn.x);
        return along > 0 && along <= size + 0.1 && aside <= along / 2 + 0.3;
      };
    case 'line': {
      const wide = (area.width ?? FEET_A_CELL) / FEET_A_CELL / 2;
      return (x, y) => {
        const along = (x - fromCol) * turn.x + (y - fromRow) * turn.y - edge;
        const aside = Math.abs((x - fromCol) * turn.y - (y - fromRow) * turn.x);
        return along > 0 && along <= size + 0.1 && aside <= wide + 0.05;
      };
    }
    case 'cube': {
      if (from.thrown) return (x, y) => isWithinHalf(x - aimCol, size) && isWithinHalf(y - aimRow, size);
      const dx = Math.abs(turn.x) > 0.38 ? Math.sign(turn.x) : 0;
      const dy = Math.abs(turn.y) > 0.38 ? Math.sign(turn.y) : 0;
      const midX = fromCol + dx * (half + size / 2);
      const midY = fromRow + dy * (half + size / 2);
      return (x, y) => Math.abs(x - midX) <= size / 2 && Math.abs(y - midY) <= size / 2;
    }
  }
}
