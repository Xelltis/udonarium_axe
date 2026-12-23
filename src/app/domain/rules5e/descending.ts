import { floorUnder, harmOfFall, letFall } from '@axe/domain/rules5e/aloft';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { flies, othersAbout } from '@axe/domain/rules5e/battle';
import {
  FEET_A_CELL,
  type Footing,
  footprintOf,
  gaitOn,
  isEthereal,
  isLevelWith,
  type Leap,
  type Stretch,
} from '@axe/domain/rules5e/battle-ground';
import { climbDown, feetAFoot, feetDown, leftUnder, mayClimbDown } from '@axe/domain/rules5e/climbing';
import { compelledWay } from '@axe/domain/rules5e/compelled';
import { feetLeft } from '@axe/domain/rules5e/conditions';
import { moverOf } from '@axe/domain/rules5e/gait';
import { isPaired } from '@axe/domain/rules5e/mounted';
import { averageOf, type Draw } from '@axe/domain/rules5e/rules-dice';
import { depthOf, isOpenPit, pitUnder, type Snare } from '@axe/domain/rules5e/snares';
import { othersInTheWay, stepsOf, walk } from '@axe/domain/rules5e/walking';
import { slabOf } from '@axe/domain/rules5e/wall-heights';
import { rampFrom } from '@axe/domain/rules5e/wall-ramps';

/**
 * How one goes down of its own will into an open pit, or off a wall hung flat up in the air: it `climbs` down the wall
 * of the pit, or a ramp there, or flies down, or it `jumps`, and lets go of the wall where it holds on to that.
 */
export const DOWN_WAYS = ['climbs', 'jumps'] as const;
export type DownWay = (typeof DOWN_WAYS)[number];

/**
 * The step a fighter takes over the brink of an open pit to a cell beside it, by how it goes down: as far down as the
 * feet it has left take it at so many for each foot (see `feetAFoot`), five of them at least; or, jumping in, no feet
 * more than the step, and it falls. Nothing for a cell over no pit, one it does not come to with a step, or one others
 * are in where it would come to be, or on the way down that it may not pass, and nothing for one in the air or on the
 * ethereal plane, but for one that flies down, nor for a mount and whoever is on it. One on a wall hung flat jumps off
 * that to any cell beside it (see {@link jumpsOff}).
 */
export function stepsDown(battle: Battle, fighter: Fighter, way: DownWay): (at: number) => Leap | undefined {
  const { ground } = battle;
  const { grid } = ground;
  const isFlier = flies(fighter);
  const isGoing =
    battle.turn === fighter.id && !isEthereal(fighter) && !compelledWay(battle, fighter) && !isPaired(battle, fighter);
  if (!isGoing || (isFlier && way === 'jumps')) return () => undefined;
  const slab = slabUnderfoot(battle, fighter);
  if (slab !== undefined) return way === 'jumps' ? jumpsOff(battle, fighter, slab) : () => undefined;
  if (fighter.overhead || fighter.up || pitUnder(battle, fighter)) return () => undefined;
  const left = feetLeft(battle, fighter);
  const others = othersInTheWay(battle, fighter);
  const { cost } = stepsOf(battle, fighter, others);
  const air = gaitOn(ground, { ...moverOf(fighter), flies: true, opens: false });
  const tall = fighter.span * FEET_A_CELL;
  return (at) => {
    const space = { at, span: fighter.span };
    const pit = isBeside(grid.cols, fighter.at, at) ? pitUnder(battle, space) : undefined;
    if (!pit || !air.mayStep(fighter.at, at)) return undefined;
    const about = others.bodies.filter(({ cells }) => footprintOf(grid, space).some((cell) => cells.has(cell)));
    const isThere = ({ low, high }: Stretch, from: number, to: number): boolean => low < to && high > from;
    const feet = cost(fighter.at, at);
    const deep = depthOf(pit);
    if (way === 'jumps') {
      const isTaken = about.some((one) => one.isTaken && isThere(one, -deep, tall - deep));
      return isTaken || feet > left ? undefined : { cells: [at], gap: 0, feet, down: 0 };
    }
    const low = { ...space, up: -deep };
    const each = feetAFoot(battle, fighter, low, rampFrom(battle, fighter, low) ?? Infinity);
    const down = Math.min(deep, feetDown(left - feet, each));
    const isIn = about.some(
      (one) => (one.isTaken && isThere(one, -down, tall - down)) || (one.isShut && isThere(one, -down, tall))
    );
    return down > 0 && !isIn ? { cells: [at], gap: 0, feet: feet + down * each, down } : undefined;
  };
}

/** How high up the wall hung flat is that a fighter goes about on, on foot; nothing for one on none, or that flies. */
function slabUnderfoot({ ground }: Battle, fighter: Fighter): number | undefined {
  return fighter.overhead && !flies(fighter) ? slabOf(ground, fighter) : undefined;
}

/**
 * The step a fighter takes off a wall hung flat so many feet up, to a cell beside it, to fall from there: to what
 * nobody stands on, and with nothing in the way of the step up there.
 */
function jumpsOff(battle: Battle, fighter: Fighter, up: number): (at: number) => Leap | undefined {
  const { ground } = battle;
  const { grid } = ground;
  const left = feetLeft(battle, fighter);
  const { cost } = stepsOf(battle, fighter, othersInTheWay(battle, fighter));
  const air = gaitOn(ground, { ...moverOf(fighter), up, overhead: undefined, flies: true, opens: false });
  const others = othersAbout(battle, fighter);
  return (at) => {
    const space = { at, span: fighter.span, up };
    if (!isBeside(grid.cols, fighter.at, at) || slabOf(ground, space) !== undefined) return undefined;
    if (!air.mayStep(fighter.at, at)) return undefined;
    const spots: Footing[] = [space, { ...space, up: floorUnder(battle, space) }];
    const cells = footprintOf(grid, space);
    const isTaken = others.some(
      (one) =>
        spots.some((spot) => isLevelWith(one, spot)) && footprintOf(grid, one).some((cell) => cells.includes(cell))
    );
    const feet = cost(fighter.at, at);
    return isTaken || feet > left ? undefined : { cells: [at], gap: 0, feet, down: 0 };
  };
}

/** Whether a cell is one of the eight about another. */
function isBeside(cols: number, from: number, to: number): boolean {
  const across = Math.abs((from % cols) - (to % cols));
  const down = Math.abs(Math.floor(from / cols) - Math.floor(to / cols));
  return Math.max(across, down) === 1;
}

/** The cells about a fighter that a step would take it over the brink of an open pit to, or off a wall hung flat. */
function cellsAbout(battle: Battle, fighter: Fighter): number[] {
  const up = slabUnderfoot(battle, fighter);
  if (up === undefined && !battle.snares?.some(isOpenPit)) return [];
  const isOff = (at: number): boolean =>
    up === undefined
      ? pitUnder(battle, { at, span: fighter.span }) !== undefined
      : slabOf(battle.ground, { at, span: fighter.span, up }) === undefined;
  const { cols, rows } = battle.ground.grid;
  const [col, row] = [fighter.at % cols, Math.floor(fighter.at / cols)];
  return [-1, 0, 1]
    .flatMap((dy) => [-1, 0, 1].map((dx) => [col + dx, row + dy]))
    .filter(([x, y]) => x >= 0 && y >= 0 && x + fighter.span <= cols && y + fighter.span <= rows)
    .map(([x, y]) => y * cols + x)
    .filter((at) => at !== fighter.at && isOff(at));
}

/**
 * The cells a fighter may go down into a pit at from the brink of it, or off a wall hung flat, one way or the other
 * (see {@link stepsDown}).
 */
export function cellsDown(battle: Battle, fighter: Fighter, way: DownWay): number[] {
  const about = cellsAbout(battle, fighter);
  if (about.length < 1) return [];
  const stepTo = stepsDown(battle, fighter, way);
  return about.filter((at) => stepTo(at) !== undefined);
}

/**
 * The ways down a fighter has before it, each with whether it may go it now and whether that takes a cell to go down
 * at: from the brink of an open pit it does, and on a wall hung flat, which it only jumps off; and farther down a pit
 * it is in or over it does not; none anywhere else.
 */
export function waysDown(battle: Battle, fighter: Fighter): { way: DownWay; asks: boolean; isReady: boolean }[] {
  if (leftUnder(battle, fighter) > 0)
    return [
      { way: 'climbs', asks: false, isReady: mayClimbDown(battle, fighter, feetLeft(battle, fighter)) },
      ...(fighter.climbing ? [{ way: 'jumps', asks: false, isReady: true } as const] : []),
    ];
  if (isPaired(battle, fighter)) return [];
  const isOnSlab = slabUnderfoot(battle, fighter) !== undefined;
  if ((!isOnSlab && pitUnder(battle, fighter)) || cellsAbout(battle, fighter).length < 1) return [];
  const ways = isOnSlab ? (['jumps'] as const) : flies(fighter) ? (['climbs'] as const) : DOWN_WAYS;
  return ways.map((way) => ({ way, asks: true, isReady: cellsDown(battle, fighter, way).length > 0 }));
}

/**
 * Has a fighter go down into an open pit of its own will, at a cell beside it from the brink, or off a wall hung flat,
 * and as it stands where it is in or over a pit already; it tells of nothing where it may not.
 */
export function goDown(battle: Battle, fighter: Fighter, way: DownWay, at: number | undefined, draw: Draw): Beat[] {
  const found = waysDown(battle, fighter).find((one) => one.way === way && one.isReady);
  if (!found) return [];
  if (found.asks) {
    const step = at === undefined ? undefined : stepsDown(battle, fighter, way)(at);
    return step ? walk(battle, fighter, [fighter.at, ...step.cells], step.feet, draw, { bound: step }) : [];
  }
  if (way === 'climbs') return climbDown(battle, fighter, feetLeft(battle, fighter));
  fighter.climbing = undefined;
  return letFall(battle, draw);
}

/** The share of the hit points it has left that a creature puts up with losing as it jumps down after others. */
const JUMPS_FOR = 0.5;

/** Whether a fighter puts up with a fall of so many feet: with as much harm as that does on the average. */
function wouldFall(fighter: Fighter, feet: number): boolean {
  return harmOfFall(fighter, feet) * averageOf('1d6') <= fighter.hp * JUMPS_FOR;
}

/** Whether a fighter would go a way down into a pit after others: on the wall or the wing, or falling not too hard. */
function wouldGoDown(battle: Battle, fighter: Fighter, way: DownWay, pit: Snare): boolean {
  if (way === 'jumps') return wouldFall(fighter, depthOf(pit) + (fighter.up ?? 0));
  const [at] = pit.over ?? pit.cells;
  return feetAFoot(battle, fighter, { at, span: 1, up: -depthOf(pit) }) < Infinity;
}

/** The open pits some of those a fighter goes for are down in. */
function pitsOfPrey(battle: Battle, prey: readonly Fighter[]): Set<Snare> {
  return new Set(prey.flatMap((one) => ((one.up ?? 0) < 0 ? (pitUnder(battle, one) ?? []) : [])));
}

/**
 * Where a fighter stands to go down into a pit after those it goes for, by whether a cell is one such: on the brink of
 * one that some of them are down in and it would go down into (see {@link goDownAfter}), beside a cell of it that is
 * free; or, on a wall hung flat, on the edge of that where it would fall not too hard.
 */
export function brinksOver(battle: Battle, fighter: Fighter, prey: readonly Fighter[]): (cell: number) => boolean {
  const { grid } = battle.ground;
  const slab = slabUnderfoot(battle, fighter);
  if (slab !== undefined) return edgesOf(battle, fighter, slab);
  const ways = flies(fighter) ? (['climbs'] as const) : DOWN_WAYS;
  const pits = [...pitsOfPrey(battle, prey)].filter((pit) =>
    ways.some((way) => wouldGoDown(battle, fighter, way, pit))
  );
  if (pits.length < 1) return () => false;
  const { bodies } = othersInTheWay(battle, fighter);
  const isFree = (at: number, deep: number): boolean => {
    const cells = footprintOf(grid, { at, span: fighter.span });
    return !bodies.some(
      ({ isTaken, low, cells: its }) =>
        isTaken && low < fighter.span * FEET_A_CELL - deep && cells.some((one) => its.has(one))
    );
  };
  const goals = pits.flatMap((pit) => [...(pit.over ?? pit.cells)].filter((at) => isFree(at, depthOf(pit))));
  const air = gaitOn(battle.ground, { ...moverOf(fighter), flies: true, opens: false });
  return (cell) => goals.some((at) => isBeside(grid.cols, cell, at) && air.mayStep(cell, at));
}

/** Whether a cell of a wall hung flat so many feet up is one a fighter on that would jump off from beside. */
function edgesOf(battle: Battle, fighter: Fighter, up: number): (cell: number) => boolean {
  return (cell) => {
    const there = { ...fighter, at: cell, up };
    const stepTo = stepsDown(battle, there, 'jumps');
    return cellsAbout(battle, there).some((at) => stepTo(at) !== undefined && wouldFallAt(battle, there, at));
  };
}

/** Whether a fighter up on a wall hung flat puts up with the fall beside that at a cell. */
function wouldFallAt(battle: Battle, fighter: Fighter, at: number): boolean {
  const { span, up = 0 } = fighter;
  return wouldFall(fighter, up - floorUnder(battle, { at, span, up }));
}

/**
 * Has a fighter that comes at none of those it goes for go down after them: into a pit they are in on the wall of it or
 * on the wing where it can, and at a jump, as off a wall hung flat that it is on, where the fall leaves it enough of
 * its hit points; null where there is no such way down from where it stands.
 */
export function goDownAfter(battle: Battle, fighter: Fighter, prey: readonly Fighter[], draw: Draw): Beat[] | null {
  if (slabUnderfoot(battle, fighter) !== undefined) {
    const goal = cellsDown(battle, fighter, 'jumps').find((at) => wouldFallAt(battle, fighter, at));
    return prey.length < 1 || goal === undefined ? null : goDown(battle, fighter, 'jumps', goal, draw);
  }
  const pits = pitsOfPrey(battle, prey);
  if (pits.size < 1) return null;
  const own = pitUnder(battle, fighter);
  for (const { way, asks, isReady } of waysDown(battle, fighter)) {
    if (!isReady) continue;
    const places = asks ? cellsDown(battle, fighter, way) : [fighter.at];
    const isGoal = (at: number): boolean => {
      const pit = own ?? pitUnder(battle, { at, span: fighter.span });
      return pit !== undefined && pits.has(pit) && wouldGoDown(battle, fighter, way, pit);
    };
    const goal = places.find(isGoal);
    const beats = goal === undefined ? [] : goDown(battle, fighter, way, goal, draw);
    if (beats.length > 0) return beats;
  }
  return null;
}
