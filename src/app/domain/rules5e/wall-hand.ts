import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { fighterOf } from '@axe/domain/rules5e/battle';
import { type BattleGround, FEET_A_CELL, type Footing, footprintOf } from '@axe/domain/rules5e/battle-ground';
import { canSee } from '@axe/domain/rules5e/conditions';
import type { Spell, WallAsked } from '@axe/domain/rules5e/rules-data';
import type { Shell } from '@axe/domain/rules5e/shells';
import { goesRound } from '@axe/domain/rules5e/wall-forms';
import { rampAlong } from '@axe/domain/rules5e/wall-ramps';
import {
  besideOf,
  cutBy,
  hungAt,
  isLaidFlat,
  layWall,
  pushesOf,
  sideOf,
  type WallFault,
  wallGround,
  type WallLaid,
  type WallLay,
  type WallLift,
  type WallPushed,
  type WallSide,
} from '@axe/domain/rules5e/walls';
import { cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';

/** What the caster of a wall settles as it lays it, besides the cells it runs along. */
export interface WallChoices {
  /** The sides it may burn on, or open on, the one it does where nothing is told first; none for one alike on both. */
  readonly sides: readonly WallSide[];
  /** Whether it is an opening to another plane, whose side is the front of it (see `WallAsked.gate`). */
  readonly isGate: boolean;
  /** Whether it may be laid flat (see `WallAsked.lies`). */
  readonly lies: boolean;
  /** Whether it may be a ramp down into an open pit (see `WallLaid.slopes`), and there is one about. */
  readonly slopes: boolean;
  /** Whether it may be hung about somebody up off the ground (see `WallLaid.about`). */
  readonly hangs: boolean;
  /**
   * How many feet up off the ground it may be hung at the most, where it floats (see `WallLaid.up`); none where not.
   */
  readonly highest: number;
  /** Whether whom it lets by is told as it is laid (see `WallLaid.spares`). */
  readonly spares: boolean;
  /** Whether it goes round a middle. */
  readonly isRound: boolean;
  /** Whether it turns corners. */
  readonly turns: boolean;
}

/**
 * Why a wall drawn to a cell stops short of it: as it may not be laid there, or somebody is where it must stand clear.
 */
export type WallStop = WallFault | 'taken';

/** One a wall pushes out of its way, for its caster to say to which side. */
export interface WallShove {
  readonly who: string;
  /** Where its caster may have it go: straight out of each side of the wall, the nearest first. */
  readonly offers: readonly number[];
  readonly to: number;
}

/** One whose space a wall lying flat up off the ground cuts, for its caster to say to which side of it. */
export interface WallLifted {
  readonly who: string;
  /** The sides there is room for it on, the one it goes to first. */
  readonly offers: readonly WallLift[];
}

/** A wall as a hand draws it, not laid yet. */
export interface WallDrawn {
  /** How it is laid if it is cast now. */
  readonly laid: WallLaid;
  readonly cells: readonly number[];
  /** The cells off the side of it that burns, or that its caster has it open on. */
  readonly band: readonly number[];
  /** How many feet across it is, where it goes round a middle or is an opening. */
  readonly across?: number;
  /** How many feet up off the ground it hangs, where it does and is no globe. */
  readonly up?: number;
  /** What it shuts in, where it is a globe hung up off the ground (see `WallLay.hung`). */
  readonly hung?: Shell;
  /** How much more of it there is to lay, in feet, or in panels where it is one of those. */
  readonly left?: number;
  readonly isOfPanels: boolean;
  /** Whether there is no more of it to lay. */
  readonly isSpent: boolean;
  /** Why it stops short of the cell it is drawn to, or may not be cast as it is. */
  readonly stop?: WallStop;
  /** Those its caster sees it push out of its way. */
  readonly pushed: readonly WallShove[];
  /** Those its caster sees it put over it or under it, lying flat up there. */
  readonly lifted: readonly WallLifted[];
  /** Those its caster knows of whom it harms as it appears, by their ids. */
  readonly caught: readonly string[];
  /** Whether it may be cast as it is drawn. */
  readonly isReady: boolean;
}

/**
 * What the caster of a spell settles as it lays the wall of it, or nothing for a spell that raises none: one that
 * floats goes as high as the spell reaches, or, for a caster under a ceiling, as that is.
 */
export function wallChoicesOf(
  { wall, range = 0 }: Spell,
  { pits = [], ceiling }: Pick<BattleGround, 'pits' | 'ceiling'> = {},
  from?: Pick<Footing, 'at'>
): WallChoices | null {
  if (!wall) return null;
  const isRound = goesRound(wall.form);
  const top = ceiling && from && ceiling.cells.get(from.at) ? ceiling.high : Infinity;
  return {
    sides: !wall.side ? [] : isRound ? ['inside', 'outside'] : ['left', 'right'],
    isGate: wall.gate === true,
    lies: wall.lies === true,
    slopes: wall.stone === true && pits.length > 0,
    hangs: wall.floats === true && wall.form === 'globe',
    highest: wall.floats ? Math.floor(Math.min(range, top) / FEET_A_CELL) * FEET_A_CELL : 0,
    spares: wall.layers !== undefined,
    isRound,
    turns: wall.form === 'path' || wall.form === 'panels',
  };
}

/**
 * Every cell a caster may begin a wall at: where it starts, or the middle of one that goes round that. One told of by
 * its own middle is begun as far off as half of it reaches.
 */
export function wallStartsOf(
  battle: Battle,
  caster: Fighter,
  spell: Spell,
  laid: Pick<WallLaid, 'flat' | 'slopes' | 'up'>
): number[] {
  const { wall } = spell;
  if (!wall) return [];
  const { isRound } = wallChoicesOf(spell) as WallChoices;
  const half = wall.within === 'middle' && !isRound ? (wall.feet ?? 0) / 2 : 0;
  const { isOpen, isNear, isSeen } = wallGround(
    battle,
    caster,
    { ...spell, range: (spell.range ?? 0) + half },
    isLaidFlat(wall, laid),
    hungAt(wall, laid)
  );
  const { grid } = battle.ground;
  const isOnBrink = (cell: number): boolean =>
    besideOf(grid, cell).some((beside) => rampAlong(battle, [cell, beside]) !== undefined);
  return [...battle.ground.cells.keys()].filter(
    (cell) =>
      (isNear(cell) && (isRound || isOpen(cell)) && (half > 0 || isSeen(cell)) && (!laid.slopes || isOnBrink(cell))) ||
      (!laid.up && hungAbout(battle, caster, spell, cell) !== undefined)
  );
}

/**
 * Whom a globe begun at a cell would be hung about, up off the ground over that: one its caster knows of, where the
 * globe may be hung about them there; the lowest of them first.
 */
export function hungAbout(battle: Battle, caster: Fighter, spell: Spell, cell: number): Fighter | undefined {
  if (!wallChoicesOf(spell)?.hangs) return undefined;
  const { grid } = battle.ground;
  return battle.fighters
    .filter((one) => (one.up ?? 0) > 0 && !one.dead && !one.gone && footprintOf(grid, one).includes(cell))
    .filter((one) => one.side === caster.side || canSee(battle, caster, one))
    .sort((a, b) => (a.up ?? 0) - (b.up ?? 0))
    .find((one) => layWall(battle, caster, spell, { points: [cell], about: one.id }).cells.length > 0);
}

/**
 * A wall as it is drawn from the points pressed so far on to a cell: as far that way as it may be laid, its last panel
 * whole, or, for one round a middle, through that cell, or as large as may be where that is the middle itself. Drawn to
 * no cell, it is as it was pressed.
 */
export function drawWall(battle: Battle, caster: Fighter, spell: Spell, laid: WallLaid, to?: number): WallDrawn {
  const tries = triesTo(battle, spell, laid, to);
  let stop: WallStop | undefined;
  for (const { laid: one, isShort } of tries) {
    const drawn = drawnAs(battle, caster, spell, one);
    if (drawn.isReady) return isShort && stop ? { ...drawn, stop } : drawn;
    if (drawn.stop !== 'bent') stop ??= drawn.stop;
  }
  return drawnAs(battle, caster, spell, tries[0]?.laid ?? laid);
}

/** One way of laying a wall toward a cell, `isShort` where it does not come as far as that. */
interface WallTry {
  readonly laid: WallLaid;
  readonly isShort: boolean;
}

/** The ways of drawing a wall on to a cell, the likest what is asked first; none where nothing is pressed or asked. */
function triesTo(battle: Battle, spell: Spell, laid: WallLaid, to?: number): WallTry[] {
  const choices = wallChoicesOf(spell);
  const last = laid.points[laid.points.length - 1];
  if (!choices || last === undefined) return [];
  if (choices.isRound) return ringsTo(battle, spell, laid, to);
  return to === undefined || to === last ? [] : runsTo(battle, spell, laid, to);
}

/**
 * The runs from the last point pressed toward a cell: those that take it in with a whole panel, then ever shorter ones.
 */
function runsTo({ ground: { grid } }: Battle, { wall }: Spell, laid: WallLaid, to: number): WallTry[] {
  const { points } = laid;
  const last = points[points.length - 1];
  const [col, row] = [last % grid.cols, Math.floor(last / grid.cols)];
  const [across, down] = [(to % grid.cols) - col, Math.floor(to / grid.cols) - row];
  const far = Math.max(Math.abs(across), Math.abs(down));
  const more = wall?.form === 'panels' ? Math.max(1, Math.round((wall.panel ?? 0) / FEET_A_CELL)) - 1 : 0;
  const lengths = [
    ...Array.from({ length: more + 1 }, (_, nth) => far + nth),
    ...Array.from({ length: far - 1 }, (_, nth) => far - 1 - nth),
  ];
  return lengths.flatMap((length): WallTry[] => {
    const end = cellIndexOf(grid, col + Math.round((across * length) / far), row + Math.round((down * length) / far));
    return end < 0 ? [] : [{ laid: { ...laid, points: [...points, end] }, isShort: length < far }];
  });
}

/** The rings round the middle pressed: the one through a cell, or the widest there may be, then ever narrower ones. */
function ringsTo({ ground: { grid } }: Battle, { wall }: Spell, laid: WallLaid, to?: number): WallTry[] {
  const [centre] = laid.points;
  const [col, row] = [centre % grid.cols, Math.floor(centre / grid.cols)];
  const most = Math.max(1, Math.round((wall?.radius ?? FEET_A_CELL) / FEET_A_CELL));
  const apart = to === undefined ? 0 : Math.hypot((to % grid.cols) - col, Math.floor(to / grid.cols) - row);
  const asked = Math.max(1, Math.round(apart));
  const widest = apart === 0 || wall?.exact ? most : Math.min(most, asked);
  const radii = wall?.exact ? [most] : Array.from({ length: widest }, (_, nth) => widest - nth);
  return radii.flatMap((radius): WallTry[] => {
    const rim = [
      [radius, 0],
      [-radius, 0],
      [0, radius],
      [0, -radius],
    ].map(([dx, dy]) => cellIndexOf(grid, col + dx, row + dy));
    const through = rim.find((cell) => cell >= 0);
    return [
      { laid: { ...laid, points: [centre, ...(through === undefined ? [] : [through])] }, isShort: radius < widest },
    ];
  });
}

/** A wall as it is laid, with what a hand has to know of it before it casts it. */
function drawnAs(battle: Battle, caster: Fighter, spell: Spell, laid: WallLaid): WallDrawn {
  const { wall } = spell;
  const lay = layWall(battle, caster, spell, laid);
  const isKnown = (one: Fighter): boolean => one.side === caster.side || canSee(battle, caster, one);
  const inWay = wall?.clear ? standingIn(battle, wall, lay).filter(isKnown) : [];
  const stop: WallStop | undefined = lay.fault ?? (inWay.length > 0 ? 'taken' : undefined);
  const pushes =
    wall?.pushes && !isLaidFlat(wall, laid) && !lay.fault
      ? pushesOf(battle, cutBy(battle, wall, lay), laid.pushes ?? {})
      : [];
  const { ring, left, hung, aloft, lifted = new Map<string, readonly WallLift[]>() } = lay;
  const across = ring ? ring.radius * 2 : wall?.gate ? cellsAcross(battle, lay.cells) : 0;
  return {
    laid,
    cells: lay.cells,
    band: wall ? (sideOf(battle, caster, wall, lay, laid) ?? []) : [],
    ...(across > 0 ? { across: across * FEET_A_CELL } : {}),
    ...(aloft ? { up: aloft.up } : {}),
    ...(hung ? { hung } : {}),
    ...(left === undefined ? {} : { left }),
    isOfPanels: wall?.form === 'panels',
    isSpent: left === 0,
    ...(stop ? { stop } : {}),
    pushed: (pushes ?? []).flatMap((push): WallShove[] => {
      const one = fighterOf(battle, push.who);
      return one && isKnown(one) ? [{ who: push.who, offers: offersOf(battle, one, push), to: push.to }] : [];
    }),
    lifted: [...lifted].flatMap(([who, offers]) => {
      const one = fighterOf(battle, who);
      return one && isKnown(one) ? [{ who, offers }] : [];
    }),
    caught: struckByWall(battle, spell, lay)
      .filter(isKnown)
      .map(({ id }) => id),
    isReady: stop === undefined && lay.cells.length > 0,
  };
}

/**
 * Whether a caster may cast a spell with its wall laid as that is, nobody it knows of in the way of one to stand clear.
 */
export function mayLayWall(battle: Battle, caster: Fighter, spell: Spell, laid: WallLaid | undefined): boolean {
  return laid !== undefined && drawnAs(battle, caster, spell, laid).isReady;
}

/**
 * Where one a wall cuts may be pushed: of the room nearest that one on each side of the wall, what lies
 * straightest out of it, each stretch of that room there is by itself told of by its own.
 */
export function offersOf({ ground: { grid } }: Pick<Battle, 'ground'>, one: Fighter, { sides }: WallPushed): number[] {
  const apart = (a: number, b: number): readonly [number, number] => [
    Math.abs((a % grid.cols) - (b % grid.cols)),
    Math.abs(Math.floor(a / grid.cols) - Math.floor(b / grid.cols)),
  ];
  const straight = (cell: number): number => Math.hypot(...apart(cell, one.at));
  const offers = sides.flatMap((side) => {
    const left = new Set(side);
    const found: number[] = [];
    for (const first of side) {
      if (!left.delete(first)) continue;
      const stretch = [first];
      for (const cell of stretch)
        for (const next of left) if (Math.max(...apart(cell, next)) === 1 && left.delete(next)) stretch.push(next);
      const nearest = Math.min(...stretch.map(straight));
      found.push(...stretch.filter((cell) => straight(cell) === nearest));
    }
    return found;
  });
  return offers.sort((a, b) => straight(a) - straight(b));
}

/** How many cells across some cells are, by the longer of the ways across and down. */
function cellsAcross({ ground: { grid } }: Battle, cells: readonly number[]): number {
  if (cells.length < 1) return 0;
  const [cols, rows] = [cells.map((cell) => cell % grid.cols), cells.map((cell) => Math.floor(cell / grid.cols))];
  return Math.max(...[cols, rows].map((all) => Math.max(...all) - Math.min(...all))) + 1;
}

/** Those a wall as it is laid runs through the space of. */
function standingIn(battle: Battle, wall: WallAsked, lay: WallLay): Fighter[] {
  const isIn = cutBy(battle, wall, lay);
  return battle.fighters.filter((one) => !one.dead && !one.gone && isIn(one));
}

/**
 * Those a wall harms as it appears: those it cuts, by one that harms those, and otherwise those in it, by one that
 * does.
 */
export function struckByWall(battle: Battle, { wall, stays, save }: Spell, lay: WallLay): Fighter[] {
  if (wall?.cuts) return battle.fighters.filter(({ id }) => lay.pushed.has(id));
  return !wall || stays?.quiet || !save ? [] : standingIn(battle, wall, lay);
}
