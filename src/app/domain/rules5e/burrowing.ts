import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { hasBoon, settleBack, spellLeft, wallStandsOn } from '@axe/domain/rules5e/battle';
import {
  FEET_A_CELL,
  feetBetween,
  type Footing,
  isShutIn,
  isUnderground,
  spaceOf,
  UNDERGROUND,
} from '@axe/domain/rules5e/battle-ground';
import { canSee, feetLeft, hasCondition, speedOf } from '@axe/domain/rules5e/conditions';
import { leaveTunnel } from '@axe/domain/rules5e/dug-ways';
import { letGoAll } from '@axe/domain/rules5e/harm';
import type { HouseName } from '@axe/domain/rules5e/house-names';
import { isPaired } from '@axe/domain/rules5e/mounted';
import type { SmallAction } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { stepOnSnares } from '@axe/domain/rules5e/snares';
import { endedMove } from '@axe/domain/rules5e/startled';
import { isFreeFor } from '@axe/domain/rules5e/striding';
import { strikeInPassing, watchersOf } from '@axe/domain/rules5e/walking';
import { insideOfRound } from '@axe/domain/rules5e/wall-forms';

/** The names of the two ways of going through the ground: to come up out of it, and to stay in it. */
const BURROWS: HouseName = 'burrow';
const BURROWS_UNDER: HouseName = 'burrow-under';

/**
 * How many times over the feet a creature burrows count in the ground it is on: snow and ice it goes through like any
 * that burrows, natural rock only as something of it lets it (see `CreatureTrait.digs`), and what is built of worked
 * stone not at all; nothing for one that does not go through it.
 */
function digsThrough({ ground: { land } }: Battle, { creature }: Fighter): number | undefined {
  if (land === 'snowy') return 1;
  if (land !== 'rocky') return undefined;
  const digs = creature.traits?.find((trait) => trait.digs !== undefined)?.digs;
  return digs === undefined ? undefined : digs === 'glides' ? 1 : 2;
}

/** Whether a creature gets about through the ground it is on, under whatever stands on that. */
export function goesUnder(battle: Battle, one: Fighter): boolean {
  return digsThrough(battle, one) !== undefined && speedOf(battle, one, 'burrow') > 0;
}

/** How deep a creature goes to be all under the ground, in feet: as high as it is across. */
function heightOf({ span }: Fighter): number {
  return span * FEET_A_CELL;
}

/**
 * The feet of its burrowing it takes a fighter to go through the ground to a cell, and up out of it there or not: the
 * more of what it goes across, and of what it goes down till it is all under and up again, a step aslant going both at
 * once, and one that begins at the bottom of a pit being so far down already; nothing where it cannot go through that ground.
 */
function feetThrough(battle: Battle, fighter: Fighter, at: number, comesUp: boolean): number | undefined {
  const times = digsThrough(battle, fighter);
  if (times === undefined) return undefined;
  const sunk = Math.max(0, -(fighter.up ?? 0));
  const up = Math.max(heightOf(fighter), sunk);
  const down = isUnderground(fighter) ? 0 : up - sunk;
  const across = feetBetween(battle.ground.grid, { at: fighter.at, span: 1 }, { at, span: 1 });
  return Math.max(across, down + (comesUp ? up : 0)) * times;
}

/** Whether a fighter may go into the ground as it is, or on through it: on its own feet alone, or in the ground already. */
function mayDig(battle: Battle, fighter: Fighter): boolean {
  const isFree = isUnderground(fighter) || (fighter.within === undefined && (fighter.up ?? 0) <= 0);
  return isFree && !hasCondition(fighter, 'prone') && !isPaired(battle, fighter);
}

/**
 * Whether a fighter may go through the ground to a cell with so many feet of its burrowing, those it has left where that
 * is not said: to one with room for it that nobody stands on where it comes up there, and to any at all where it stays in
 * the ground.
 */
export function mayBurrowTo(
  battle: Battle,
  fighter: Fighter,
  at: number,
  comesUp: boolean,
  most = feetLeft(battle, fighter, 'burrow')
): boolean {
  const feet = mayDig(battle, fighter) ? feetThrough(battle, fighter, at, comesUp) : undefined;
  if (feet === undefined || feet > most || isFloored(battle, fighter, at, comesUp)) return false;
  if (comesUp) return (at !== fighter.at || isUnderground(fighter)) && isFreeFor(battle, fighter, at);
  const { span } = fighter;
  const isAllOn = spaceOf(battle.ground.grid, { at, span }).length === span * span;
  return isAllOn && (at !== fighter.at || !isUnderground(fighter));
}

/**
 * Whether the floor of what force shuts in, or of a globe a spell raised, is in the way of one that digs down from inside
 * of it, or comes up into it.
 */
function isFloored(battle: Battle, fighter: Fighter, at: number, comesUp: boolean): boolean {
  const isIn = (one: Footing): boolean => isShutIn(battle.ground, one) || isInGlobe(battle, fighter, one);
  const goesDown = !isUnderground(fighter) && isIn(fighter);
  return goesDown || (comesUp && isIn({ at, span: fighter.span }));
}

/** Whether a space is inside of a globe of a spell that still stands, and that does not let somebody by. */
function isInGlobe({ ground: { grid }, standing, spellOf }: Battle, who: Fighter, space: Footing): boolean {
  return standing.some((one) => {
    const { wall, from } = one;
    if (wall?.form !== 'globe' || wallStandsOn(wall).length < 1) return false;
    const isSpared = spellLeft(spellOf, one)?.wall?.layers && (from === who.id || wall.spares?.includes(who.id));
    return !isSpared && spaceOf(grid, space).some(insideOfRound(grid, wall));
  });
}

/** What a fighter that may go through the ground it is on has among what it does freely: to come up, or to stay under. */
export function burrowsOf(battle: Battle, fighter: Fighter): SmallAction[] {
  if (digsThrough(battle, fighter) === undefined || feetLeft(battle, fighter, 'burrow') <= 0) return [];
  const cells = [...battle.ground.cells.keys()];
  const ways: SmallAction[] = [
    { kind: 'burrows', name: BURROWS, text: '', free: true },
    { kind: 'burrows', name: BURROWS_UNDER, text: '', free: true, under: true },
  ];
  return ways.filter(({ under }) => cells.some((at) => mayBurrowTo(battle, fighter, at, !under)));
}

/**
 * Has a fighter go through the ground to a cell, where it may (see `mayBurrowTo`). Those it leaves the reach of as it
 * goes under strike at it first; under the ground nothing comes at it nor it at anything (see `UNDERGROUND`), and what
 * had hold of one of the two has not any more. It may leave a tunnel behind it (see `leaveTunnel`). Where it comes up it
 * sets off what a step there would.
 */
export function burrow(
  battle: Battle,
  fighter: Fighter,
  at: number,
  under: boolean,
  draw: Draw,
  most = feetLeft(battle, fighter, 'burrow')
): Beat[] {
  if (!mayBurrowTo(battle, fighter, at, !under, most)) return [];
  const { grid } = battle.ground;
  const from = fighter.at;
  const feet = feetThrough(battle, fighter, at, !under) ?? 0;
  const wasUnder = isUnderground(fighter);
  const beats: Beat[] = [];
  if (!wasUnder) {
    const drawn = watchersOf(battle, fighter).filter(
      ({ foe, reach }) => feetBetween(grid, foe, fighter) <= reach && canSee(battle, foe, fighter)
    );
    beats.push(...strikeInPassing(battle, fighter, drawn, draw));
    const left = speedOf(battle, fighter, 'burrow') > 0 ? most : 0;
    if (fighter.at !== from || !mayBurrowTo(battle, fighter, at, !under, left)) return beats;
    beats.push({ is: 'burrows', who: fighter.id });
  }
  fighter.within = UNDERGROUND;
  fighter.up = undefined;
  fighter.spent.feet += feet;
  fighter.at = at;
  if (at !== from) beats.push({ is: 'walk', who: fighter.id, way: [from, at], feet, how: 'under' });
  beats.push(...leaveTunnel(battle, fighter, from));
  beats.push(...letGoAll(battle));
  if (under) return beats;
  beats.push(...surface(fighter));
  beats.push(...stepOnSnares(battle, fighter, wasUnder || at !== from ? -1 : from, draw).beats);
  return [...beats, ...endedMove(battle, fighter, draw)];
}

/** Has one that is in the ground be on it. */
function surface(fighter: Fighter): Beat[] {
  fighter.within = undefined;
  return [{ is: 'burrows', who: fighter.id, back: true }];
}

/** Has everybody in the ground come up as a fight is over, each to the nearest space nobody stands in. */
export function surfaceAll(battle: Battle): Beat[] {
  return battle.fighters.flatMap((one) => {
    if (!isUnderground(one) || hasBoon(one, 'melded')) return [];
    return [...surface(one), ...settleBack(battle, one)];
  });
}
