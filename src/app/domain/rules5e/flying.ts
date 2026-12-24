import { type Air, type Passage, stretchesPast } from '@axe/domain/rules5e/air-ways';
import { hedgedOver } from '@axe/domain/rules5e/barriers';
import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { flies, hasBoon, spellLeft, wallStandsOn } from '@axe/domain/rules5e/battle';
import {
  FEET_A_CELL,
  feetBetween,
  type Footing,
  type Gait,
  gaitOn,
  GROUND,
  groundIs,
  isEthereal,
  isInside,
  isUnderground,
  pitOf,
  shellsFor,
  spaceOf,
  type Stretch,
} from '@axe/domain/rules5e/battle-ground';
import { ceilingOver, headroomOf, highestUnder } from '@axe/domain/rules5e/ceilings';
import { circledOver } from '@axe/domain/rules5e/circles';
import { highestOf, lowestOf } from '@axe/domain/rules5e/climbing-gear';
import { hasCondition } from '@axe/domain/rules5e/conditions';
import { moverOf } from '@axe/domain/rules5e/gait';
import { shunnedBy } from '@axe/domain/rules5e/kept-off';
import { mountLedBy } from '@axe/domain/rules5e/mounted';
import { cellsOfSquare, isInShell } from '@axe/domain/rules5e/shells';
import { closesOver } from '@axe/domain/rules5e/wall-forms';
import type { Sheet } from '@axe/domain/rules5e/wall-heights';
import { fliesThroughWind, isWindWall } from '@axe/domain/rules5e/wind-walls';

/**
 * Somebody about, as what goes through the air finds it: the cells of it, how high up its foot is, and how high up the
 * top of it.
 */
export interface Fill extends Stretch {
  /** Whose space it is. */
  readonly id: string;
  readonly cells: { has(cell: number): boolean };
  /** Whether nobody goes through it. */
  readonly isShut: boolean;
  /** Whether it is as slow to go through as rough ground. */
  readonly isSlow: boolean;
  /** Whether nobody stays in it. */
  readonly isTaken: boolean;
}

/** What going about so high up takes, in feet of moving. */
export interface Toll {
  /** What a step to a cell takes, past somebody slow to pass or nobody; no end of feet where it is none to take. */
  readonly across: (from: number, to: number, isPast: boolean) => number;
  /** What each foot straight up or down takes at a cell, past somebody or nobody. */
  readonly straight: (cell: number, isPast: boolean) => number;
}

/** What bears on how somebody goes through the air besides the board. */
export interface AirAsked {
  readonly bodies: readonly Fill[];
  /** What going about takes so high up, as it goes about there. */
  readonly tollAt: (up: number | undefined, gait: Gait) => Toll;
  /** Those heights from which on up that is something else than it is lower down. */
  readonly turns: readonly number[];
  /** The heights it keeps to, where it does not go as high or as low as it might. */
  readonly between?: Stretch;
}

/**
 * Whether a fighter goes through the air as it goes, up and down as it likes: on the wing, where it is not lying down
 * nor held up there by magic it only pulls itself along in (see `BoonGiven.lofted`); and any way there is on the
 * ethereal plane.
 */
export function goesByAir(fighter: Fighter): boolean {
  if (isInside(fighter) || isUnderground(fighter)) return false;
  if (isEthereal(fighter)) return true;
  const isLofted = hasBoon(fighter, 'lofted') && (fighter.up ?? 0) > 0;
  return flies(fighter) && !hasCondition(fighter, 'prone') && !isLofted;
}

/** Whether a fighter goes through the air as it goes (see {@link goesByAir}), itself or the mount it leads. */
export function isOnWing(battle: Battle, fighter: Fighter): boolean {
  return goesByAir(mountLedBy(battle, fighter) ?? fighter);
}

/** What nothing goes up or down through, and whether nothing of a body may be through it either. */
interface Seam extends Sheet {
  readonly isSolid: boolean;
  /** Whether a body has to be over none but the cells of it to be stopped by it. */
  readonly isWhole?: boolean;
}

/** The heights one goes about at in one way, from the lowest of them on. */
interface Level extends Stretch {
  readonly isOpen: (cell: number) => boolean;
  readonly mayStep: (from: number, to: number) => boolean;
  readonly toll: () => Toll;
  /** What parts it from the heights under it. */
  readonly seams: readonly Seam[];
}

/** What fills the air over a cell, for one that comes there with any of itself. */
interface Met extends Stretch {
  readonly isMet: (cell: number) => boolean;
  readonly isShut: boolean;
  readonly isSlow: boolean;
  readonly isTaken: boolean;
}

/**
 * The air over a board, as a fighter that goes about in it finds it (see {@link goesByAir}): at each height as it would
 * find the ground there, with the walls and all else on that which are lower down than it is, or higher up, out of its
 * way; no higher than the ceiling or what it anchored itself by lets it, and below the ground in the pit it is down in
 * alone.
 *
 * It goes through nobody it may not pass, but over them or under them, and so does it by a wall that stops nobody, as
 * one of fire, wherever there is room for that, being clear of it both as it sets out over it and as it comes down
 * past it; and nothing has it come nearer what it comes no nearer of its own will.
 */
export function airOver(battle: Battle, fighter: Fighter, { bodies, tollAt, turns, between }: AirAsked): Air {
  const { ground } = battle;
  const { grid } = ground;
  const { span, up: now = 0 } = fighter;
  const tall = span * FEET_A_CELL;
  const pit = pitOf(ground, fighter);
  const cellsAt = remembered((cell) => spaceOf(grid, { at: cell, span }));
  const isOver = (cell: number, cells: { has(cell: number): boolean }): boolean =>
    cellsAt(cell).some((one) => cells.has(one));
  const floor = (cell: number): number =>
    pit && cellsAt(cell).some((one) => pit.cells.includes(one)) ? 0 - pit.deep : 0;
  const limits = {
    low: Math.max(between?.low ?? -Infinity, lowestOf(fighter), pit ? 0 - pit.deep : 0),
    high: Math.min(between?.high ?? Infinity, highestOf(fighter)),
  };
  const seams = seamsOver(battle, fighter);
  const isMetBy = ({ cells, isWhole }: Seam, cell: number): boolean =>
    isWhole ? cellsAt(cell).every((one) => cells.has(one)) : isOver(cell, cells);
  const levels = levelsOver(battle, fighter, { tollAt, turns, limits, seams, floor, isMetBy });
  const walls = softWalls(battle, fighter);
  const fills: readonly Met[] = [
    ...bodies.map((one) => ({ ...one, isMet: (cell: number) => isOver(cell, one.cells) })),
    ...walls,
  ];
  const isLevel = ({ low, high }: Stretch, up: number): boolean => up < high && up + tall > low;
  const shunned = shunsOf(battle, fighter);
  const metAt = remembered((cell) => [...fills.filter((one) => one.isMet(cell)), ...shunned.about(cell)]);
  const isParted = ({ seams: under }: Level, ...cells: number[]): boolean =>
    under.some((seam) => cells.some((cell) => isMetBy(seam, cell)));
  const isAtFirst = (cell: number, { low, high }: Stretch): boolean => cell === fighter.at && now >= low && now <= high;

  const runsAt = remembered((cell) =>
    runsOf(
      levels,
      (level) => (level.isOpen(cell) || isAtFirst(cell, level) ? 1 : Infinity),
      (level) => isParted(level, cell)
    )
  );
  const columnsAt = remembered((cell) => {
    const shut = metAt(cell).filter((one) => one.isShut);
    return runsAt(cell).flatMap((run) => stretchesPast(run, tall, shut));
  });
  const holding = (all: readonly Stretch[], up: number): Stretch | undefined =>
    all.find(({ low, high }) => up >= low && up <= high);
  const first = (): Stretch => {
    const shut = metAt(fighter.at).filter((one) => one.isShut && !isLevel(one, now));
    return (
      holding(
        runsAt(fighter.at).flatMap((run) => stretchesPast(run, tall, shut)),
        now
      ) ?? { low: now, high: now }
    );
  };

  const passagesOf = (from: number, to: number): readonly Passage[] => {
    const aside = asideOf(grid.cols, from, to);
    const met = metAt(to);
    const slow = met.filter((one) => one.isSlow);
    const isLeft = (wall: Met): boolean => wall.isMet(from) && !(from === fighter.at && isLevel(wall, now));
    const cut = walls.filter(
      (wall) => wall.isMet(to) || isLeft(wall) || (aside.length > 0 && aside.every((cell) => wall.isMet(cell)))
    );
    const shut = [...met.filter((one) => one.isShut), ...cut, ...shunned.between(from, to)];
    const feetAt = (level: Level, isPast: boolean): number => {
      const isSet = level.isOpen(from) || isAtFirst(from, level);
      const isClear = isSet && level.isOpen(to) && aside.every(level.isOpen) && level.mayStep(from, to);
      return isClear ? level.toll().across(from, to, isPast) : Infinity;
    };
    const past = (isPast: boolean): Run[] =>
      runsOf(
        levels,
        (level) => feetAt(level, isPast),
        (level) => isParted(level, from, to, ...aside)
      );
    const lying = (run: Run, ends: readonly Stretch[]): Passage[] => {
      const sets = stretchesPast(run, tall, cut);
      return ends.flatMap((part) => {
        const [column, set] = [holding(columnsAt(to), part.low), holding(sets, part.low)];
        return column && set ? [{ low: set.low, high: set.high, ends: part, column, feet: run.feet }] : [];
      });
    };
    return [
      ...past(false).flatMap((run) => lying(run, stretchesPast(run, tall, [...shut, ...slow]))),
      ...(slow.length < 1
        ? []
        : past(true).flatMap((run) =>
            lying(
              run,
              stretchesPast(run, tall, shut).flatMap((part) => stretchesIn(part, tall, slow))
            )
          )),
    ];
  };
  const {
    cells: { length: count },
  } = ground;
  const known = remembered((key) => passagesOf(Math.floor(key / count), key % count));
  const tolls = remembered((cell) => {
    const tollsOf = (isPast: boolean): number[] =>
      levels.map((level) => (level.isOpen(cell) ? level.toll().straight(cell, isPast) : 1));
    const slow = metAt(cell).filter((one) => one.isSlow);
    return { clear: tollsOf(false), past: slow.length < 1 ? [] : tollsOf(true), slow };
  });
  const climbs = (cell: number, low: number, high: number): number => {
    const { clear, past, slow } = tolls(cell);
    const isPast = (up: number): boolean => slow.some((one) => isLevel(one, up));
    if (slow.length < 1 && clear.every((toll) => toll === clear[0])) return (high - low) * (clear[0] ?? 1);
    return climbed(low, high, (up) => (isPast(up) ? past : clear)[levelAt(levels, up)]);
  };
  return {
    column: first(),
    passages: (from, to) => known(from * count + to),
    climbs: (cell, from, to) => climbs(cell, Math.min(from, to), Math.max(from, to)),
    floor: (cell) => Math.max(floor(cell), limits.low),
    mayRest: (cell, up) => !metAt(cell).some((one) => one.isTaken && isLevel(one, up)),
    ...(isEthereal(fighter) ? { isThick: true } : {}),
  };
}

/** What a sum was found to be, for each number it is asked of. */
function remembered<T>(find: (of: number) => T): (of: number) => T {
  const known = new Map<number, T>();
  return (of) => {
    let found = known.get(of);
    if (found === undefined) known.set(of, (found = find(of)));
    return found;
  };
}

/** Heights one after the other that are the same to go by, and the feet a step at them takes. */
interface Run extends Stretch {
  readonly feet: number;
}

/** The heights to go by of some levels, together where they are next to each other and take the same, and not parted. */
function runsOf(
  levels: readonly Level[],
  feetAt: (level: Level) => number,
  isParted: (level: Level) => boolean
): Run[] {
  const runs: { low: number; high: number; feet: number }[] = [];
  let last: (typeof runs)[number] | undefined;
  for (const level of levels) {
    const feet = feetAt(level);
    if (!(feet < Infinity)) last = undefined;
    else if (last && last.feet === feet && !isParted(level)) last.high = level.high;
    else runs.push((last = { low: level.low, high: level.high, feet }));
  }
  return runs;
}

/** The stretches of heights among some that something so many feet tall is as high as any of what fills the air at. */
function stretchesIn(between: Stretch, tall: number, fills: readonly Stretch[]): Stretch[] {
  const free = stretchesPast(between, tall, fills);
  const lows = [between.low, ...free.map(({ high }) => high + FEET_A_CELL)];
  const highs = [...free.map(({ low }) => low - FEET_A_CELL), between.high];
  const all = lows.map((low, nth) => ({ low, high: highs[nth] }));
  return all.filter(({ low, high }) => low <= high && low < Infinity);
}

/** Which of the heights one goes about at, from the lowest on up, one so high up is at. */
function levelAt(levels: readonly Level[], up: number): number {
  let at = 0;
  while (at + 1 < levels.length && levels[at + 1].low <= up) at++;
  return at;
}

/** What going straight up from one height to another takes, each five feet of it as much as the dearer end of those. */
function climbed(low: number, high: number, tollAt: (up: number) => number): number {
  let feet = 0;
  for (let at = low; at < high; at += FEET_A_CELL) {
    const next = Math.min(high, at + FEET_A_CELL);
    feet += (next - at) * Math.max(tollAt(at), tollAt(next));
  }
  return feet;
}

/** The two cells beside a step across a corner; none beside one that goes straight. */
function asideOf(cols: number, from: number, to: number): number[] {
  const across = (to % cols) - (from % cols);
  const down = Math.floor(to / cols) - Math.floor(from / cols);
  return across === 0 || down === 0 ? [] : [from + across, from + down * cols];
}

/** What the heights somebody goes about at are told apart by. */
interface Levelling extends Pick<AirAsked, 'tollAt' | 'turns'> {
  /** The lowest it goes, and the highest. */
  readonly limits: Stretch;
  readonly seams: readonly Seam[];
  /** How low it goes at a cell. */
  readonly floor: (cell: number) => number;
  readonly isMetBy: (seam: Seam, cell: number) => boolean;
}

/** The heights a fighter goes about at, from the lowest on up, each of them as long as nothing about it is different. */
function levelsOver(
  battle: Battle,
  fighter: Fighter,
  { tollAt, turns, limits, seams, floor, isMetBy }: Levelling
): Level[] {
  const { ground } = battle;
  const { grid, raised = [], blocks = [] } = ground;
  const { span } = fighter;
  const tall = span * FEET_A_CELL;
  const isAway = isEthereal(fighter);
  const mover = { ...moverOf(fighter), flies: true, overhead: undefined };
  const shells = shellsFor(ground, fighter).filter(({ gaps = [] }) => gaps.length < 1);
  const about = shells.filter((shell) => isInShell(grid.cols, shell, fighter));
  const besides = [
    ...[...raised, ...blocks].map(({ low = 0, high }) => ({ low, high })),
    ...seams.map(({ up }) => ({ low: up, high: up })),
    ...shells.map(({ up = 0, span: high }) => ({ low: up, high: up + high * FEET_A_CELL })),
  ].flatMap(({ low, high }) => [low, low - tall + FEET_A_CELL, high, high - tall + FEET_A_CELL]);
  const roofed = isAway ? Infinity : highestUnder(ground, span) + FEET_A_CELL;
  const full = [roofed, ...besides, ...turns].map((up) => Math.ceil(up / FEET_A_CELL) * FEET_A_CELL);
  const lows = [...new Set([limits.low, 0, ...full])]
    .filter((up) => up >= limits.low && up <= limits.high && up < Infinity)
    .sort((one, other) => one - other);
  return lows.map((low, nth) => {
    const high = nth + 1 < lows.length ? Math.max(low, lows[nth + 1] - FEET_A_CELL) : limits.high;
    const up = low === 0 ? undefined : low;
    const gait = once(() => gaitOn(ground, { ...mover, up }, { from: fighter }));
    const isKept = about.every(({ up: foot = 0, span: across }) => {
      return low >= foot && low + tall <= foot + across * FEET_A_CELL;
    });
    const shut = seams.filter((seam) => seam.isSolid && low > seam.up - tall && low < seam.up);
    const isRoomAt = (cell: number): boolean =>
      isKept &&
      low >= floor(cell) &&
      (isAway || low <= ceilingOver(ground, { at: cell, span })) &&
      !shut.some((seam) => isMetBy(seam, cell)) &&
      gait().isOpen(cell);
    return {
      low,
      high,
      isOpen: remembered(isRoomAt),
      mayStep: (from, to) => gait().mayStep(from, to),
      toll: once(() => tollAt(up, gait())),
      seams: seams.filter((seam) => seam.up === low),
    };
  });
}

/** What is found but the first time it is asked for. */
function once<T>(find: () => T): () => T {
  let found: { is: T } | undefined;
  return () => (found ??= { is: find() }).is;
}

/**
 * What a fighter goes neither up nor down through: the tops of the walls that are closed over, those hung flat, force
 * that shuts squares in where that is not all open, a floor laid over the pit it is down in, and the edges of what
 * keeps it out, or in (see `hedgedOver`, `circledOver`).
 */
function seamsOver(battle: Battle, fighter: Fighter): Seam[] {
  const { ground } = battle;
  const { grid, raised = [] } = ground;
  const kind = moverOf(fighter).phases ? GROUND.force : GROUND.solid;
  const roofs = raised.flatMap(({ high, roof, marks }): Seam[] =>
    roof && [...marks.values()].some((bits) => (bits & kind) !== 0) ? [{ up: high, cells: roof, isSolid: true }] : []
  );
  const force = shellsFor(ground, fighter).flatMap((shell): Seam[] => {
    const { gaps = [], up = 0, span } = shell;
    if (gaps.length < 1) return [];
    const cells = new Set(cellsOfSquare(grid.cols, shell).filter((cell) => !gaps.includes(cell)));
    return [up, up + span * FEET_A_CELL].map((at) => ({ up: at, cells, isSolid: true }));
  });
  const isLidded = { has: (cell: number) => groundIs(ground, cell, GROUND.lidded) };
  const lids: Seam[] = (fighter.up ?? 0) < 0 ? [{ up: 0, cells: isLidded, isSolid: true, isWhole: true }] : [];
  const edges = [...hedgedOver(battle, fighter), ...circledOver(battle, fighter)];
  return [...roofs, ...force, ...lids, ...edges.map((edge) => ({ ...edge, isSolid: false }))];
}

/**
 * The walls left that stop nobody, as a fighter that goes through the air finds them, which goes over them, or under,
 * wherever there is room for that, and through them where there is none. One of wind that keeps it out does so anywhere;
 * one that does not is none to it, nor is one closed on top or a gate, and none is on the ethereal plane.
 */
function softWalls(battle: Battle, fighter: Fighter): Met[] {
  const { ground } = battle;
  const { span } = fighter;
  if (isEthereal(fighter)) return [];
  return battle.standing.flatMap((standing): Met[] => {
    const { wall } = standing;
    const asked = wall && spellLeft(battle.spellOf, standing)?.wall;
    if (!wall || !asked || asked.blocks || asked.gate || wall.flat || closesOver(wall.form)) return [];
    if (fliesThroughWind(battle, fighter, standing)) return [];
    const { up: low = 0 } = wall;
    const high = low + wall.high;
    const cells = new Set(wallStandsOn(wall));
    const isRoomy = (at: number): boolean =>
      isWindWall(battle, standing) || low >= span * FEET_A_CELL || headroomOf(ground, { at, span }) >= high;
    const isMet = (at: number): boolean =>
      spaceOf(ground.grid, { at, span }).some((one) => cells.has(one)) && isRoomy(at);
    return [{ low, high, isMet, isShut: true, isSlow: false, isTaken: true }];
  });
}

/** What a fighter comes no nearer of its own will, told by the heights it is too near that at. */
interface Shuns {
  /** Those heights over a cell: where it is nearer than it is now. */
  readonly about: (cell: number) => readonly Met[];
  /** Those a step from one cell to another brings it nearer at. */
  readonly between: (from: number, to: number) => readonly Stretch[];
}

/** What keeps a fighter from coming nearer what it comes no nearer of its own will (see `shunnedBy`). */
function shunsOf(battle: Battle, fighter: Fighter): Shuns {
  const { grid } = battle.ground;
  const { at: here, span, up: foot } = fighter;
  const all = shunnedBy(battle, fighter)
    .map((one) => ({ ...one, now: feetBetween(grid, { at: here, span, up: foot }, one.source) }))
    .filter(({ now }) => now < Infinity);
  const feetTo = (at: number, source: Footing): number => feetBetween(grid, { at, span, up: source.up }, source);
  const nearerThan = (feet: number, { up = 0, span: across }: Footing): Stretch => ({
    low: up - feet + FEET_A_CELL,
    high: up + (across - 1) * FEET_A_CELL + feet,
  });
  return {
    about: (cell) =>
      all.flatMap(({ source, within, now }): Met[] => {
        const feet = Math.min(now, within + FEET_A_CELL);
        if (feetTo(cell, source) >= feet) return [];
        return [{ ...nearerThan(feet, source), isMet: () => true, isShut: true, isSlow: false, isTaken: false }];
      }),
    between: (from, to) =>
      all.flatMap(({ source, within }) => {
        const [was, is] = [feetTo(from, source), feetTo(to, source)];
        return is < was && is <= within ? [nearerThan(Math.min(was, within + FEET_A_CELL), source)] : [];
      }),
  };
}
