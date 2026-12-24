import type { Battle, Beat, Fighter, StandingSpell, StandingWall, WallSection } from '@axe/domain/rules5e/battle';
import { fighterOf, flies, groundFilledBy, spellLeft, wallStandsOn } from '@axe/domain/rules5e/battle';
import {
  FEET_A_CELL,
  feetBetween,
  type Footing,
  footprintOf,
  GROUND,
  groundIs,
  hasLine,
  hasRoom,
  isLevelWith,
  isOnStone,
  isUnshut,
  NEIGHBOURS,
} from '@axe/domain/rules5e/battle-ground';
import { headroomOf } from '@axe/domain/rules5e/ceilings';
import { canSeeAt } from '@axe/domain/rules5e/conditions';
import { type AskedBy, askSaves, letGoAll } from '@axe/domain/rules5e/harm';
import type { SaveAsked, Spell, WallAsked } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { fitsShells, type Shell } from '@axe/domain/rules5e/shells';
import { burn, depthUnder, isFiery } from '@axe/domain/rules5e/snares';
import { goesRound } from '@axe/domain/rules5e/wall-forms';
import { groundPast, heightBy } from '@axe/domain/rules5e/wall-heights';
import { rampAlong } from '@axe/domain/rules5e/wall-ramps';
import { type CellGrid, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';

/**
 * Which side of a wall burns: the left or the right of the way it runs from where it starts, or within a ring or
 * without.
 */
export type WallSide = 'left' | 'right' | 'inside' | 'outside';

/** Where and how a caster lays a wall (see `WallAsked`). */
export interface WallLaid {
  /**
   * The cells pressed: where it starts, each corner it turns at, and where it ends; or the middle of a ring, a dome or
   * a globe and a cell it runs through, which is left out for one as large as it may be.
   */
  readonly points: readonly number[];
  readonly side?: WallSide;
  /** Where those whose space it cuts are pushed to, by their ids; one not told goes to the nearest room there is. */
  readonly pushes?: Readonly<Record<string, number>>;
  /**
   * Whether it lies flat, where it may (see `WallAsked.lies`): as wide as a panel is high, off to the right of the way
   * it is pressed, or, for an opening, a round as far across as it is pressed.
   */
  readonly flat?: true;
  /**
   * Whether it is a ramp, which one of stone may be: from the first cell pressed, on the brink of an open pit, down
   * into that to the second, as wide as a panel to the right of it.
   */
  readonly slopes?: true;
  /** Whom up off the ground a globe that floats is hung about, by their id, its middle as high up as theirs. */
  readonly about?: string;
  /** How many feet up off the ground one that floats is hung, the foot of it that high, by steps of five. */
  readonly up?: number;
  /**
   * To which side of one lying flat up there those whose space it cuts are pushed, by their ids; one not told, or with
   * no room there, goes to whichever it has room on, under it before over it.
   */
  readonly lifts?: Readonly<Record<string, WallLift>>;
  /** Whom besides its caster one of layers lets by, by their ids; everybody of the caster's side where not told. */
  readonly spares?: readonly string[];
}

/**
 * Why a wall may not be laid as asked: it runs further than it may, turns where it may not or leaves a panel short,
 * stands where there is no open ground, goes out of range, is put where there is no clear line to, leaves one it
 * cuts nowhere to be pushed to, or is of stone and touches none that is there already to hold it up.
 */
export type WallFault = 'long' | 'bent' | 'ground' | 'far' | 'unseen' | 'cramped' | 'loose';

/** The two sides of a wall that lies flat up off the ground, for those it cuts to be pushed to. */
export const WALL_LIFTS = ['under', 'over'] as const;
export type WallLift = (typeof WALL_LIFTS)[number];

/** A wall as it would be laid: its cells, as far as it may be laid, where those it cuts would go, and what is wrong. */
export interface WallLay {
  cells: number[];
  /** Where each of those whose space it cuts would be pushed to, by their ids. */
  pushed: ReadonlyMap<string, number>;
  /** The middle and the radius in cells of one around a middle. */
  ring?: { centre: number; radius: number };
  /** What a globe hung up off the ground shuts in, its cells then those inside of it (see `WallLaid.about`). */
  hung?: Shell;
  /**
   * How many feet up off the ground the foot of it hangs, and how high it is from that, where it does and is no globe.
   */
  aloft?: { readonly up: number; readonly high: number };
  /** Whom one lying flat up there cuts, by their ids, with the sides there is room on, the first where it goes. */
  lifted?: ReadonlyMap<string, readonly WallLift[]>;
  /** Whether its panels are half as large, for what holds up a floor of stone that spans more than twenty feet. */
  halved?: true;
  /** How it goes down into a pit, where it is a ramp (see `StandingWall.slopes`). */
  slopes?: StandingWall['slopes'];
  /**
   * How much further it might run: in feet, or in whole panels for one of those; nothing is told of one round a middle.
   */
  left?: number;
  fault?: WallFault;
}

/** One whose space a wall cuts. */
export interface WallPushed {
  readonly who: string;
  /** Where it may be pushed to on each side of the wall, the nearest side first (see `pushOptions`). */
  readonly sides: readonly (readonly number[])[];
  /** Where it is pushed to: where it is told, if it may go there, or the nearest room there is. */
  readonly to: number;
}

/** What the cells of a wall have to be like, and where it has to be from its caster. */
export interface WallGround {
  /** Whether a cell is one it may stand on. */
  readonly isOpen: (cell: number) => boolean;
  /** Whether a cell is within the range of the spell. */
  readonly isNear: (cell: number) => boolean;
  /** Whether the caster has a clear line to a cell, and sees it where it has to (see `Spell.spotSeen`). */
  readonly isSeen: (cell: number) => boolean;
}

/** What is said of each cell of a board, found out no sooner than it is asked of that one, and once. */
export function toldOnce(grid: CellGrid, isSo: (cell: number) => boolean): (cell: number) => boolean {
  const told = new Int8Array(grid.cols * grid.rows);
  return (cell) => {
    if (cell < 0 || cell >= told.length) return isSo(cell);
    if (told[cell] === 0) told[cell] = isSo(cell) ? 1 : -1;
    return told[cell] > 0;
  };
}

/** How far one a wall cuts may be pushed, in cells beyond its own size. */
const PUSH_CELLS = 3;

/** How many cells a floor of stone spans before its panels have to be halved for what holds it up. */
const SPANNED = 4;

/** How many feet up off the ground a wall is hung as it is laid, which one that floats alone is (see `WallLaid.up`). */
export function hungAt(wall: WallAsked | undefined, { up = 0 }: Pick<WallLaid, 'up'>): number {
  return wall?.floats ? Math.max(0, Math.floor(up / FEET_A_CELL) * FEET_A_CELL) : 0;
}

/**
 * Where a caster may lay the wall of a spell, upright or lying flat (see `layWall`), on the ground or hung so many feet
 * `up` off it: over and under the walls that are there, and under the ceiling.
 */
export function wallGround(battle: Battle, caster: Fighter, spell: Spell, isFlat: boolean, up = 0): WallGround {
  const { ground, standing, about = [], objects = [] } = battle;
  const { grid, ceiling, raised = [] } = ground;
  const range = spell.range ?? 0;
  const { floats, gate, stone, high = 0 } = spell.wall ?? {};
  const top = up + (isFlat ? 0 : high);
  const spansDrops = floats === true || (isFlat && gate !== true);
  const shut = GROUND.solid | GROUND.door | (spansDrops ? 0 : GROUND.gap);
  const inWay =
    isFlat && !gate && up === 0 ? [] : about.filter((one) => heightBy(one, up > 0 ? top : high, up) === 'level');
  const isHung = up > 0 || (!isFlat && raised.some(({ low }) => low));
  const there = isHung ? groundPast(ground, { at: 0, span: (top - up) / FEET_A_CELL, up }) : ground;
  const isAsHigh = ({ up: foot = 0, high: tall }: StandingWall): boolean =>
    foot === up || (foot < top && up < foot + tall);
  const isUnderCeiling = (cell: number): boolean => up === 0 || !ceiling?.cells.get(cell) || top <= ceiling.high;
  const taken = new Set([
    ...standing.flatMap(({ wall }) => (wall && isAsHigh(wall) ? wallStandsOn(wall) : [])),
    ...inWay.flatMap((one) => footprintOf(grid, one)),
    ...(stone && !isFlat ? objects.flatMap(({ cells }) => cells) : []),
  ]);
  return {
    isOpen: (cell) => !groundIs(there, cell, shut) && !taken.has(cell) && isUnderCeiling(cell),
    isNear: (cell) => feetBetween(grid, caster, { at: cell, span: 1, up }) <= range,
    isSeen: (cell) => {
      const spot = { at: cell, span: 1, up };
      return hasLine(ground, caster, spot, { spell: true }) && (!spell.spotSeen || canSeeAt(battle, caster, spot));
    },
  };
}

/** Whether a caster lays a wall as a ramp, which it may one of stone alone (see `WallLaid.slopes`). */
function isRamp(wall: WallAsked | undefined, { slopes }: Pick<WallLaid, 'slopes'>): boolean {
  return slopes === true && wall?.stone === true;
}

/** Whether a caster lays a wall flat, which it may only one that lies (see `WallAsked.lies`), or as a ramp. */
export function isLaidFlat(wall: WallAsked | undefined, laid: Pick<WallLaid, 'flat' | 'slopes'>): boolean {
  return (laid.flat === true && wall?.lies === true) || isRamp(wall, laid);
}

/**
 * Lays a wall of a spell as a caster asks, as far as it may be laid: each of its cells must be open ground, with no
 * wall, door or drop, no other wall a spell left, and nobody standing there who has no part in the fight; and it must
 * be in range as the spell says, with a clear line from the caster to where it starts, or to its middle, or to all of
 * it for a gate, in the caster’s sight where the spell says that. Those whose space a wall that pushes cuts are each
 * pushed to the room nearest them, on the side the caster tells. One that lies flat is laid over a drop as well as on
 * the ground, under whoever is there, and pushes nobody; and one that floats stands over a drop too, or is hung up off
 * the ground as high as the caster likes, a globe about somebody up in the air as well (see {@link hangGlobe}). One
 * lying flat up there pushes those whose space it cuts up over it or down under it (see `WallLaid.lifts`).
 */
export function layWall(battle: Battle, caster: Fighter, spell: Spell, laid: WallLaid): WallLay {
  const wall = spell.wall;
  const nothing = { cells: [], pushed: new Map<string, number>() };
  if (!wall || laid.points.length < 1) return { ...nothing, fault: 'far' };
  const up = hungAt(wall, laid);
  if (laid.about !== undefined || (up > 0 && wall.form === 'globe')) return hangGlobe(battle, caster, spell, laid);
  if (isRamp(wall, laid)) return layRamp(battle, caster, spell, laid);
  const { grid } = battle.ground;
  const isFlat = isLaidFlat(wall, laid);
  const shape = isFlat ? flatShapeOf(battle, wall, laid.points) : shapeOf(grid, wall, laid.points);
  const { isOpen, isNear, isSeen } = wallGround(battle, caster, spell, isFlat, up);
  const bad = shape.cells.findIndex((cell) => !isOpen(cell) || (wall.within === 'all' && !isNear(cell)));
  const along = bad < 0 ? shape.cells : shape.cells.slice(0, bad);
  const cells = isFlat && !wall.gate ? widened(grid, along).filter(isOpen) : along;
  const point = wall.within === 'middle' && !shape.ring ? along[Math.floor((along.length - 1) / 2)] : laid.points[0];
  const fault: WallFault | undefined =
    bad >= 0
      ? isOpen(shape.cells[bad])
        ? 'far'
        : 'ground'
      : (shape.fault ??
        (!isNear(point) ? 'far' : (wall.gate ? cells : [point]).every(isSeen) ? undefined : 'unseen') ??
        (wall.stone && !isPropped(battle, cells) ? 'loose' : undefined));
  const { ring, left, halved } = shape;
  const lay: Omit<WallLay, 'pushed'> = {
    cells,
    ...(ring ? { ring } : {}),
    ...(halved ? { halved } : {}),
    ...(up > 0 ? { aloft: { up, high: isFlat ? 0 : wall.high } } : {}),
    ...(left === undefined ? {} : { left }),
  };
  return withPushes(battle, wall, laid, lay, fault);
}

/**
 * Lays a ramp of stone from the brink of an open pit down into it (see `rampAlong`), in the way of nobody: of as many
 * whole panels as it is long, from a cell in range with a clear line to it.
 */
function layRamp(battle: Battle, caster: Fighter, spell: Spell, { points }: WallLaid): WallLay {
  const { ground } = battle;
  const { grid } = ground;
  const { panels = 1, panel = FEET_A_CELL } = spell.wall as WallAsked;
  const pushed = new Map<string, number>();
  const { isOpen, isNear, isSeen } = wallGround(battle, caster, spell, true);
  const run = runBetween(grid, points[0], points[points.length - 1]);
  const [brink, first] = run;
  const down = rampAlong(battle, run);
  if (first === undefined || points.length > 2) return { cells: [brink], pushed, left: panels, fault: 'bent' };
  if (!down || !run.every(isOpen)) return { cells: [], pushed, fault: 'ground' };
  const pit = ground.pits?.find(({ cells }) => cells.includes(first))?.cells ?? [];
  const cells = widened(grid, run).filter((cell) => cell !== brink && pit.includes(cell) && isOpen(cell));
  const left = panels - Math.ceil(down.feet / panel);
  const isHeld = isPropped(battle, [brink, ...cells]);
  const fault = !isNear(brink) ? 'far' : !isSeen(brink) ? 'unseen' : left < 0 ? 'long' : isHeld ? undefined : 'loose';
  return {
    cells,
    pushed,
    slopes: { each: down.each, from: brink },
    left: Math.max(0, left),
    ...(fault ? { fault } : {}),
  };
}

/** A wall as it is laid, with where those it cuts go, or that one of them has nowhere to. */
function withPushes(
  battle: Battle,
  wall: WallAsked,
  laid: WallLaid,
  lay: Omit<WallLay, 'pushed'>,
  fault: WallFault | undefined
): WallLay {
  const pushed = new Map<string, number>();
  if (fault || !wall.pushes) return { ...lay, pushed, ...(fault ? { fault } : {}) };
  if (isLaidFlat(wall, laid)) {
    const lifted = lay.aloft ? liftsOf(battle, cutBy(battle, wall, lay), lay.aloft.up, laid.lifts ?? {}) : new Map();
    if (lifted.size < 1) return { ...lay, pushed };
    return {
      ...lay,
      pushed,
      ...([...lifted.values()].some((to) => to.length < 1) ? { fault: 'cramped' } : { lifted }),
    };
  }
  const all = pushesOf(battle, cutBy(battle, wall, lay), laid.pushes ?? {});
  return all ? { ...lay, pushed: new Map(all.map(({ who, to }) => [who, to])) } : { ...lay, pushed, fault: 'cramped' };
}

/** How many feet up somebody is on a side of a wall hung flat so high: on it, or right under it. */
function liftedTo({ span }: Pick<Footing, 'span'>, high: number, side: WallLift): number {
  return side === 'over' ? high : high - span * FEET_A_CELL;
}

/**
 * Those whose space a wall hung flat so many feet up cuts, by their ids, each with the sides of it there is room for
 * them on, the one it is told to go to before the other: under it as low as the ground or the floor of the pit it is
 * over, and over it as high as the ceiling is.
 */
function liftsOf(
  battle: Battle,
  isCut: (space: Footing) => boolean,
  high: number,
  told: Readonly<Record<string, WallLift>>
): Map<string, readonly WallLift[]> {
  const { ground } = battle;
  const hasRoomOn = (one: Fighter, side: WallLift): boolean => {
    const space = { at: one.at, span: one.span, up: liftedTo(one, high, side) };
    if (space.up < -depthUnder(battle, one)) return false;
    return hasRoom(ground, space, true) && space.up <= headroomOf(ground, space);
  };
  const cut = battle.fighters.filter((one) => !one.dead && !one.gone && isCut(one));
  return new Map(
    cut.map((one) => {
      const sides = WALL_LIFTS.filter((side) => hasRoomOn(one, side));
      return [one.id, sides.sort((a, b) => Number(b === told[one.id]) - Number(a === told[one.id]))];
    })
  );
}

/**
 * Whether a wall as it is laid runs through a space: any of that it stands on, or hangs over as high up as that is, or
 * a globe hung up as high round some of it.
 */
export function cutBy(
  { ground: { grid } }: Battle,
  { high }: Pick<WallAsked, 'high'>,
  { cells, hung, aloft }: { readonly cells: readonly number[] } & Pick<WallLay, 'hung' | 'aloft'>
): (space: Footing) => boolean {
  if (hung) return (space) => !fitsShells(grid.cols, [hung], space);
  const on = new Set(cells);
  const [low, top] = aloft ? [aloft.up, aloft.up + aloft.high] : [0, high];
  return (space) => heightBy(space, top, low) === 'level' && footprintOf(grid, space).some((cell) => on.has(cell));
}

/**
 * Hangs a globe up off the ground, its middle at the cell pressed: as high up as the middle of somebody it is hung
 * about, who has to be up over that cell, or with its foot as high as it is told, under the ceiling. It is a shell,
 * with its floor as well as its top closed, that nothing on the ground beneath is held up by; and the middle of it has
 * to be in range with a clear line to it.
 */
function hangGlobe(battle: Battle, caster: Fighter, spell: Spell, laid: WallLaid): WallLay {
  const { ground } = battle;
  const { grid } = ground;
  const wall = spell.wall as WallAsked;
  const { ring, fault } = shapeOf(grid, wall, laid.points);
  const foot = hungAt(wall, laid);
  const one = fighterOf(battle, laid.about ?? '');
  const isUpThere =
    laid.about === undefined ? foot > 0 : one && (one.up ?? 0) > 0 && footprintOf(grid, one).includes(laid.points[0]);
  if (!ring || !isUpThere || !wall.floats || wall.form !== 'globe') {
    return { cells: [], pushed: new Map(), fault: 'far' };
  }
  const { centre, radius } = ring;
  const span = 2 * radius - 1;
  const [col, row] = [(centre % grid.cols) - radius + 1, Math.floor(centre / grid.cols) - radius + 1];
  const isOn = col >= 0 && row >= 0 && col + span <= grid.cols && row + span <= grid.rows;
  const under = Math.max(0, Math.floor((span - (one?.span ?? 1)) / 2)) * FEET_A_CELL;
  const up = one ? Math.max(0, (one.up ?? 0) - under) : foot;
  const hung: Shell = { at: Math.max(0, row) * grid.cols + Math.max(0, col), span, up, beyond: true };
  const spot = { at: centre, span: 1, up: one?.up ?? foot + under };
  const isNear = feetBetween(grid, caster, spot) <= (spell.range ?? 0);
  const isSeen = hasLine(ground, caster, spot, { spell: true });
  const cells = footprintOf(grid, hung);
  const { ceiling } = ground;
  const isUnder =
    one !== undefined ||
    !ceiling ||
    up + span * FEET_A_CELL <= ceiling.high ||
    !cells.some((at) => ceiling.cells.get(at));
  const lay = { cells, ring, hung };
  return withPushes(
    battle,
    wall,
    laid,
    lay,
    fault ?? (!isOn || !isUnder ? 'ground' : !isNear ? 'far' : isSeen ? undefined : 'unseen')
  );
}

/** The shape of a wall as it is pressed: the cells it runs along, and what is wrong with it. */
interface WallShape {
  cells: number[];
  ring?: { centre: number; radius: number };
  /** See `WallLay.left`. */
  left?: number;
  /** See `WallLay.halved`. */
  halved?: true;
  fault?: WallFault;
}

/** The cells a wall runs along as it is pressed, and what is wrong with it as a shape, cut where it runs too far. */
function shapeOf(grid: CellGrid, wall: WallAsked, points: readonly number[]): WallShape {
  if (goesRound(wall.form)) {
    const centre = points[0];
    const most = Math.max(1, Math.round((wall.radius ?? FEET_A_CELL) / FEET_A_CELL));
    const asked = points[1] === undefined || wall.exact ? most : Math.round(cellsApart(grid, centre, points[1]));
    const radius = Math.max(1, Math.min(most, asked));
    const fault = points.length > 2 ? 'bent' : asked > most ? 'long' : undefined;
    return { cells: ringAround(grid, centre, radius), ring: { centre, radius }, ...(fault ? { fault } : {}) };
  }
  const most = Math.floor(
    (wall.form === 'panels' ? (wall.panels ?? 1) * (wall.panel ?? 0) : (wall.feet ?? 0)) / FEET_A_CELL
  );
  const corners = wall.form === 'straight' ? points.slice(0, 2) : points;
  const along: number[] = [corners[0]];
  const turns: number[] = [];
  for (let at = 1; at < corners.length; at++) {
    if (corners[at] === corners[at - 1]) continue;
    if (at > 1) turns.push(along.length - 1);
    along.push(...runBetween(grid, corners[at - 1], corners[at]).slice(1));
  }
  const each = wall.form === 'panels' ? Math.max(1, Math.round((wall.panel ?? FEET_A_CELL) / FEET_A_CELL)) : 1;
  const unlaid = Math.floor(Math.max(0, most - along.length) / each);
  const shape = {
    cells: [...new Set(along.slice(0, most))],
    left: wall.form === 'panels' ? unlaid : unlaid * FEET_A_CELL,
  };
  if (along.length > most) return { ...shape, fault: 'long' };
  if (wall.form === 'straight' && points.length > 2) return { ...shape, fault: 'bent' };
  const whole = along.length % each === 0 && turns.every((turn) => (turn + 1) % each === 0);
  return whole ? shape : { ...shape, fault: 'bent' };
}

/**
 * The cells the near edge of a wall lying flat runs along, or the round an opening that does takes up, and what is
 * wrong with it: a floor of stone that spans more than twenty feet of a drop is of panels half as large, for what holds
 * it up.
 */
function flatShapeOf(battle: Battle, wall: WallAsked, points: readonly number[]): WallShape {
  const { ground } = battle;
  const { grid } = ground;
  const whole = shapeOf(grid, wall, points);
  if (wall.gate) return { ...whole, cells: roundAcross(grid, whole.cells) };
  if (!wall.stone) return whole;
  let [span, widest] = [0, 0];
  for (const cell of whole.cells) {
    span = groundIs(ground, cell, GROUND.gap) ? span + 1 : 0;
    widest = Math.max(widest, span);
  }
  if (widest <= SPANNED) return whole;
  return { ...shapeOf(grid, { ...wall, panel: (wall.panel ?? 0) / 2 }, points), halved: true };
}

/**
 * Whether stone laid on some cells is held up by stone that is there already: the floor under any of them or beside it,
 * where that is of stone, or a wall beside it, of the ground or raised out of stone by a spell. Trees hold up none.
 */
function isPropped(battle: Battle, cells: readonly number[]): boolean {
  const { ground, standing, spellOf } = battle;
  const { grid, trees = [] } = ground;
  const isFloor = isOnStone(ground);
  const wood = new Set(trees.flatMap((tree) => footprintOf(grid, tree)));
  const raised = new Set(
    standing.flatMap((one) => (one.wall && spellLeft(spellOf, one)?.wall?.stone ? wallStandsOn(one.wall) : []))
  );
  const holds = (cell: number): boolean => {
    if (cell < 0 || raised.has(cell)) return cell >= 0;
    if (groundIs(ground, cell, GROUND.solid)) return groundIs(ground, cell, GROUND.opaque) && !wood.has(cell);
    return isFloor && !groundIs(ground, cell, GROUND.gap);
  };
  return cells.some((cell) => holds(cell) || besideOf(grid, cell).some(holds));
}

/** The cells about a cell, along each side of it and across each corner, those off the board left out. */
export function besideOf(grid: CellGrid, cell: number): number[] {
  const [col, row] = [cell % grid.cols, Math.floor(cell / grid.cols)];
  return NEIGHBOURS.map(([dx, dy]) => cellIndexOf(grid, col + dx, row + dy)).filter((one) => one >= 0);
}

/** The cells of a round as far across as a straight run of them is long, that run a line across the middle of it. */
function roundAcross(grid: CellGrid, along: readonly number[]): number[] {
  const across = along.length;
  const colOf = (cell: number): number => cell % grid.cols;
  const rowOf = (cell: number): number => Math.floor(cell / grid.cols);
  const [first, last] = [along[0], along[across - 1]];
  const startOf = (a: number, b: number): number => Math.ceil((a + b) / 2 - (across - 1) / 2);
  const [left, top] = [startOf(colOf(first), colOf(last)), startOf(rowOf(first), rowOf(last))];
  const middle = (across - 1) / 2;
  const cells: number[] = [];
  for (let down = 0; down < across; down++) {
    for (let over = 0; over < across; over++) {
      if (Math.hypot(over - middle, down - middle) <= across / 2 + 0.1)
        cells.push(cellIndexOf(grid, left + over, top + down));
    }
  }
  return cells;
}

/**
 * The cells along the edge of a wall lying flat with those beside each to the right of the way it runs, each in turn.
 */
function widened(grid: CellGrid, along: readonly number[]): number[] {
  const cells: number[] = [];
  along.forEach((cell, nth) => {
    const [from, to] = nth + 1 < along.length ? [cell, along[nth + 1]] : [along[nth - 1] ?? cell, cell];
    const dx = Math.sign((to % grid.cols) - (from % grid.cols));
    const dy = Math.sign(Math.floor(to / grid.cols) - Math.floor(from / grid.cols));
    const [across, down] = dx !== 0 && dy !== 0 ? [(dx - dy) / 2, (dx + dy) / 2] : [-dy, dx];
    const right = cellIndexOf(grid, (cell % grid.cols) + across, Math.floor(cell / grid.cols) + down);
    cells.push(cell, ...(right >= 0 && right !== cell ? [right] : []));
  });
  return [...new Set(cells)];
}

/** How many cells apart the middles of two cells are, as the crow flies. */
export function cellsApart(grid: CellGrid, from: number, to: number): number {
  return Math.hypot((to % grid.cols) - (from % grid.cols), Math.floor(to / grid.cols) - Math.floor(from / grid.cols));
}

/**
 * The cells of a straight run from one cell to another, both of them counted, each the next across a side or a corner.
 */
export function runBetween(grid: CellGrid, from: number, to: number): number[] {
  let col = from % grid.cols;
  let row = Math.floor(from / grid.cols);
  const lastCol = to % grid.cols;
  const lastRow = Math.floor(to / grid.cols);
  const across = Math.abs(lastCol - col);
  const down = -Math.abs(lastRow - row);
  const stepCol = Math.sign(lastCol - col);
  const stepRow = Math.sign(lastRow - row);
  const cells: number[] = [];
  for (let error = across + down; ;) {
    cells.push(row * grid.cols + col);
    if (col === lastCol && row === lastRow) return cells;
    const twice = 2 * error;
    if (twice >= down) {
      error += down;
      col += stepCol;
    }
    if (twice <= across) {
      error += across;
      row += stepRow;
    }
  }
}

/**
 * The cells of a ring so many cells out from a middle, going round it: those whose middles are that far from its
 * own, near enough. A cell off the board is -1.
 */
export function ringAround(grid: CellGrid, centre: number, radius: number): number[] {
  const col = centre % grid.cols;
  const row = Math.floor(centre / grid.cols);
  return stepsAround(radius).map(([across, down]) => cellIndexOf(grid, col + across, row + down));
}

/** The steps from a middle to the cells of a ring about it, going round it, by how many cells out it is. */
const AROUND = new Map<number, readonly (readonly [number, number])[]>();

function stepsAround(radius: number): readonly (readonly [number, number])[] {
  const known = AROUND.get(radius);
  if (known) return known;
  const found: (readonly [number, number])[] = [];
  for (let down = -radius; down <= radius; down++) {
    for (let across = -radius; across <= radius; across++)
      if (Math.round(Math.hypot(across, down)) === radius) found.push([across, down]);
  }
  found.sort(([x, y], [otherX, otherY]) => Math.atan2(y, x) - Math.atan2(otherY, otherX));
  AROUND.set(radius, found);
  return found;
}

/** What cuts through a space: some cells, or whatever says of one whether it does (see {@link cutBy}). */
export type Cutting = ReadonlySet<number> | ((space: Footing) => boolean);

function cutterOf(grid: CellGrid, cut: Cutting): (space: Footing) => boolean {
  return typeof cut === 'function' ? cut : (space) => footprintOf(grid, space).some((cell) => cut.has(cell));
}

/**
 * Those whose space is cut, with where each is pushed to, as high up as it is: where it is told if it may go there, and
 * to the nearest room there is if not, over or under others who are not as high up; or nothing, where one of them has
 * nowhere to go.
 */
export function pushesOf(battle: Battle, cut: Cutting, told: Readonly<Record<string, number>>): WallPushed[] | null {
  const { grid } = battle.ground;
  const isCut = cutterOf(grid, cut);
  const pushed: WallPushed[] = [];
  const placed = new Map<string, number>();
  const standing = battle.fighters.filter((one) => !one.dead && !one.gone);
  const cutOnes = standing.filter(isCut);
  for (const one of cutOnes) {
    const others = [...standing.filter((other) => other !== one), ...(battle.about ?? [])];
    const taken = new Set(
      others
        .filter((other) => isLevelWith(one, other))
        .flatMap((other) => footprintOf(grid, { at: placed.get(other.id) ?? other.at, span: other.span }))
    );
    const sides = pushOptions(battle, cut, one, taken);
    if (sides.length < 1) return null;
    const to = sides.some((side) => side.includes(told[one.id])) ? told[one.id] : sides[0][0];
    placed.set(one.id, to);
    pushed.push({ who: one.id, sides, to });
  }
  return pushed;
}

/**
 * Where one a wall's cells cut may be pushed to, on each side of the wall: the nearest room there, the straightest
 * out first, the nearest side first. A side is what may be got to from beside the one cut without going through the
 * wall, or across a corner of it.
 */
export function pushOptions(battle: Battle, cut: Cutting, fighter: Fighter, taken: ReadonlySet<number>): number[][] {
  const { ground } = battle;
  const { grid } = ground;
  const { span, up: high } = fighter;
  const isCut = cutterOf(grid, cut);
  const col = fighter.at % grid.cols;
  const row = Math.floor(fighter.at / grid.cols);
  const reach = span + PUSH_CELLS;
  const isAloft = flies(fighter) || (high ?? 0) > 0;
  const fits = toldOnce(grid, (at) => {
    if (at < 0) return false;
    const far = Math.max(Math.abs((at % grid.cols) - col), Math.abs(Math.floor(at / grid.cols) - row));
    const space = { at, span, up: high };
    return far <= reach && !isCut(space) && hasRoom(ground, space, isAloft) && isUnshut(ground, fighter, space);
  });
  const free = (at: number): boolean => !footprintOf(grid, { at, span }).some((one) => taken.has(one));
  const feetTo = (at: number): number => feetBetween(grid, fighter, { at, span, up: high });
  const straight = (at: number): number => cellsApart(grid, fighter.at, at);
  const seeds: number[] = [];
  for (let down = -span; down <= span; down++) {
    for (let across = -span; across <= span; across++) {
      const at = cellIndexOf(grid, col + across, row + down);
      if (fits(at)) seeds.push(at);
    }
  }
  const seen = new Uint8Array(grid.cols * grid.rows);
  const found: number[][] = [];
  for (const seed of seeds.sort((a, b) => feetTo(a) - feetTo(b))) {
    if (seen[seed]) continue;
    seen[seed] = 1;
    const side = [seed];
    for (const at of side) {
      const atCol = at % grid.cols;
      const atRow = Math.floor(at / grid.cols);
      for (const [dx, dy] of NEIGHBOURS) {
        const next = cellIndexOf(grid, atCol + dx, atRow + dy);
        if (next < 0 || seen[next] || !fits(next)) continue;
        if (dx !== 0 && dy !== 0 && (!fits(at + dx) || !fits(next - dx))) continue;
        seen[next] = 1;
        side.push(next);
      }
    }
    const room = side.filter(free).map((at) => ({ at, feet: feetTo(at) }));
    const nearest = room.reduce((least, { feet }) => Math.min(least, feet), Infinity);
    const best = room.filter(({ feet }) => feet === nearest).map(({ at }) => at);
    if (best.length > 0) found.push(best.sort((a, b) => straight(a) - straight(b)));
  }
  return found.sort((a, b) => feetTo(a[0]) - feetTo(b[0]) || straight(a[0]) - straight(b[0]));
}

/**
 * The cells off a burning wall's burning side, up to so many feet from it: those to the left or the right of the way
 * a straight wall runs from where it starts, or within a ring or without. One of a single cell runs no way: its left is
 * the side nearer its caster. An opening that lies flat is come on to from all about it. Walls are left out.
 */
export function sideOf(
  battle: Battle,
  caster: Footing,
  wall: WallAsked,
  lay: WallLay,
  { side, ...laid }: Pick<WallLaid, 'side' | 'flat' | 'slopes'>
): number[] | undefined {
  if (!wall.side || lay.cells.length < 1) return undefined;
  const { grid } = battle.ground;
  const reach = Math.round(wall.side / FEET_A_CELL);
  const own = new Set(lay.cells);
  const isOn = isLaidFlat(wall, laid) ? () => true : isOnSide(grid, caster, lay, side);
  const found = new Set<number>();
  for (const cell of lay.cells) {
    for (let down = -reach; down <= reach; down++) {
      for (let across = -reach; across <= reach; across++) {
        const near = cellIndexOf(grid, (cell % grid.cols) + across, Math.floor(cell / grid.cols) + down);
        if (near < 0 || own.has(near) || groundIs(battle.ground, near, GROUND.solid) || !isOn(near)) continue;
        found.add(near);
      }
    }
  }
  return [...found].sort((a, b) => a - b);
}

/** Whether a cell lies on a side of a wall as that is laid, however far off it (see `sideOf`). */
export function isOnSide(
  grid: CellGrid,
  caster: Pick<Footing, 'at'>,
  { cells, ring }: { readonly cells: readonly number[]; readonly ring?: WallLay['ring'] },
  side: WallSide | undefined
): (cell: number) => boolean {
  if (ring) {
    return (cell) => {
      const apart = cellsApart(grid, ring.centre, cell);
      return side === 'outside' ? apart > ring.radius : apart < ring.radius;
    };
  }
  const colOf = (cell: number): number => cell % grid.cols;
  const rowOf = (cell: number): number => Math.floor(cell / grid.cols);
  const first = cells[0];
  const last = cells[cells.length - 1];
  const isSingle = first === last;
  const leftX = isSingle ? colOf(caster.at) - colOf(first) : rowOf(last) - rowOf(first);
  const leftY = isSingle ? rowOf(caster.at) - rowOf(first) : colOf(first) - colOf(last);
  return (cell) => {
    const left = (colOf(cell) - colOf(first)) * leftX + (rowOf(cell) - rowOf(first)) * leftY;
    return side === 'right' ? left < 0 : left > 0;
  };
}

/**
 * A wall's sections, so many of its cells each in the order it runs, each as whole as it may be; twice as many flat,
 * and half as many of panels half as large.
 */
function sectionsOf(
  wall: WallAsked,
  { cells, halved }: Pick<WallLay, 'cells' | 'halved'>,
  isFlat: boolean
): WallSection[] | undefined {
  if (!wall.sections) return undefined;
  const feet = wall.sections.feet / (halved ? 2 : 1);
  const each = Math.max(1, Math.round(feet / FEET_A_CELL)) * (isFlat ? 2 : 1);
  const sections: WallSection[] = [];
  for (let at = 0; at < cells.length; at += each)
    sections.push({ cells: cells.slice(at, at + each), hp: wall.sections.hp });
  return sections;
}

/**
 * Raises the wall of a spell where its caster lays it, and leaves it standing (see `WallAsked`). Those whose space a
 * wall that pushes cuts are pushed out of it first, and those of them asked by one that `cuts` make its save; one
 * that is not `quiet` asks it of those in it as it appears. A wall that must stand clear of everybody comes to
 * nothing where it would stand on somebody, as one laid where it may not be does.
 */
export function raiseWall(
  battle: Battle,
  caster: Fighter,
  spell: Spell,
  laid: WallLaid | undefined,
  { asked, from, left }: { asked: SaveAsked; from: AskedBy; left: StandingSpell },
  draw: Draw
): Beat[] {
  const wall = spell.wall;
  const lay = wall && laid ? layWall(battle, caster, spell, laid) : undefined;
  const fade: Beat = { is: 'fade', who: caster.id, spell: spell.id };
  const { grid } = battle.ground;
  const isIn = wall && lay ? cutBy(battle, wall, lay) : () => false;
  const inWall = battle.fighters.filter((one) => !one.dead && !one.gone && isIn(one));
  if (!wall || !laid || !lay || lay.fault || lay.cells.length < 1 || (wall.clear && inWall.length > 0)) {
    if (caster.holding === spell.id) caster.holding = undefined;
    return [fade];
  }
  const beats: Beat[] = [];
  const pushed: Fighter[] = [];
  for (const [id, to] of lay.pushed) {
    const one = fighterOf(battle, id);
    if (!one) continue;
    beats.push({
      is: 'walk',
      who: id,
      way: [one.at, to],
      feet: feetBetween(grid, one, { at: to, span: one.span, up: one.up }),
      how: 'pushed',
    });
    one.at = to;
    pushed.push(one);
  }
  for (const [id, [side]] of lay.lifted ?? []) {
    const one = fighterOf(battle, id);
    const up = one && lay.aloft ? liftedTo(one, lay.aloft.up, side) : 0;
    if (!one || !lay.aloft) continue;
    one.up = up === 0 ? undefined : up;
    beats.push({ is: 'rise', who: id, up });
  }
  if (lay.hung) {
    const { at, span, up } = lay.hung;
    battle.standing.push({ ...left, shell: { at, span, ...(up ? { up } : {}) }, cells: [] });
    battle.ground = groundFilledBy(battle.ground, battle.standing.slice(-1), battle.spellOf);
    return [...beats, ...letGoAll(battle)];
  }
  const side = sideOf(battle, caster, wall, lay, laid);
  const isFlat = isLaidFlat(wall, laid);
  const sections = sectionsOf(wall, lay, isFlat);
  const friends = battle.fighters.filter((one) => one.side === caster.side && one !== caster).map(({ id }) => id);
  const raised: StandingWall = {
    key: Math.max(0, ...battle.standing.flatMap((one) => [one.wall?.key ?? 0, ...(one.passage?.walls ?? [])])) + 1,
    cells: lay.cells,
    form: wall.form,
    high: isFlat ? 0 : wall.gate ? lay.cells.length * FEET_A_CELL : wall.high,
    ...(lay.aloft ? { up: lay.aloft.up } : {}),
    ...(side ? { side } : {}),
    ...(sections ? { sections } : {}),
    ...(isFlat ? { flat: true as const } : {}),
    ...(lay.slopes ? { slopes: lay.slopes } : {}),
    ...(wall.layers ? { spares: [...(laid.spares ?? friends)] } : {}),
  };
  const caught = wall.cuts ? pushed : spell.stays?.quiet ? [] : inWall.filter((one) => !pushed.includes(one));
  const standing: StandingSpell = {
    ...left,
    wall: raised,
    cells: wall.blocks ? [] : lay.cells,
    ...(spell.stays?.once && caught.length > 0 ? { caught: caught.map(({ id }) => id) } : {}),
  };
  battle.standing.push(standing);
  battle.ground = groundFilledBy(battle.ground, [standing], battle.spellOf);
  beats.push(...askSaves(battle, caster, caught, asked, from, draw));
  if (isFiery(asked.fail)) beats.push(...burn(battle, lay.cells, caster, draw));
  return beats;
}
