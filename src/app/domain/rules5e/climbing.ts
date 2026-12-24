import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { canAct, flies, friendsOf, hasBoon, isTagged, isUp, runsAlong } from '@axe/domain/rules5e/battle';
import {
  FEET_A_CELL,
  feetBetween,
  type Footing,
  footprintOf,
  isLidded,
  type OpenPit,
  pitOf,
} from '@axe/domain/rules5e/battle-ground';
import { hasClimbingKit, hasRopeFor, highestOf, lowestOf } from '@axe/domain/rules5e/climbing-gear';
import { hasCondition, traitOf } from '@axe/domain/rules5e/conditions';
import { ROPE_OF_ITS_OWN } from '@axe/domain/rules5e/gear-kit';
import { leapOut } from '@axe/domain/rules5e/high-jumps';
import { depthOf, depthUnder, pitUnder, type Snare } from '@axe/domain/rules5e/snares';
import { rampUnder } from '@axe/domain/rules5e/wall-ramps';

/** Whether a creature climbs as fast as it goes anywhere: with a speed of its own for it, or by what it knows. */
function climbs(fighter: Fighter): boolean {
  return (
    (fighter.creature.speed.climb ?? 0) > 0 || hasBoon(fighter, 'climbs') || Boolean(traitOf(fighter, 'spiderClimb'))
  );
}

/**
 * How many feet of moving each foot up the wall of the pit a space is down in takes a fighter, or down it: one that
 * flies, climbs well or runs up walls one, and any other two; none while no fight is on, when there is time for it and
 * others lend a hand. One lying down climbs nowhere, and by the newer rules nobody does up walls as smooth as those of
 * a pit but one that climbs well or runs up them, or by a rope let down there or a kit for climbing. A ramp takes as
 * many as it is told to, and one more for each foot of somebody crawling along it.
 */
export function feetAFoot(
  battle: Battle,
  fighter: Fighter,
  space: Footing = fighter,
  sloping = rampUnder(battle, space) ?? Infinity
): number {
  if (battle.turn === '') return 0;
  const runs = runsAlong(battle, fighter, 'wall');
  const lies = hasCondition(fighter, 'prone');
  const ramp = sloping + (lies ? 1 : 0);
  if (lies || (isTooSmooth(battle, fighter, space) && !runs)) return ramp;
  return Math.min(ramp, flies(fighter) || climbs(fighter) || runs ? 1 : 2);
}

/** Whether the walls of the pit a fighter is down in are too smooth for it, with no ramp there to go up by either. */
function isShutIn(battle: Battle, fighter: Fighter): boolean {
  return !rampUnder(battle, fighter) && isTooSmooth(battle, fighter, fighter);
}

/** Whether the walls of the pit a space is down in are too smooth for a fighter, as they are by the newer rules. */
function isTooSmooth(battle: Battle, fighter: Fighter, space: Footing): boolean {
  if (battle.edition === '5.1' || flies(fighter) || climbs(fighter) || isTagged(fighter, ROPE_OF_ITS_OWN)) return false;
  if (hasClimbingKit(battle, fighter)) return false;
  const pit = pitUnder(battle, space);
  return !pit?.roped && pit?.kind !== 'fissure' && pit?.kind !== 'opening' && !(pit && isLaddered(battle, pit));
}

/** How long the ladder is that a spell puts up, in feet. */
const LADDER_FEET = 60;

/** Whether a ladder a spell made stands at the wall of a pit (see `Spell.ladders`). */
function isLaddered(battle: Battle, { cells, over = cells }: Snare): boolean {
  return battle.standing.some(
    ({ spell, cells: at = [] }) => battle.spellOf(spell)?.ladders === true && at.some((cell) => over.includes(cell))
  );
}

/**
 * Whether a spell may put a ladder up at a cell: at the wall of an open pit no deeper than that is long, which has none
 * yet.
 */
export function mayPutLadderAt(battle: Battle, at: number): boolean {
  const pit = pitUnder(battle, { at, span: 1 });
  return pit !== undefined && depthOf(pit) <= LADDER_FEET && !isLaddered(battle, pit);
}

/** Whom of its side a ladder somebody puts up would let out of a pit they cannot climb out of, itself among them. */
export function shutInFriends(battle: Battle, fighter: Fighter): Fighter[] {
  return [fighter, ...friendsOf(battle, fighter)].filter(
    (one) => isUp(one) && pitOf(battle.ground, one) !== undefined && isShutIn(battle, one)
  );
}

/**
 * The feet of moving that getting out of the pit it is down in takes a fighter as it goes from a cell of it to another,
 * or none where that is in the pit too: those of climbing out of it, or of leaping out where it leaps so high (see
 * `leapOut`). There is no getting out from under a floor laid over it, nor farther up from where it anchored itself
 * than that lets it.
 */
export function climbTo(battle: Battle, fighter: Fighter): (to: number, from?: number) => number {
  const { at, span, up } = fighter;
  const pit = pitOf(battle.ground, fighter);
  if (!pit) return () => 0;
  const isHeld = highestOf(fighter) < 0;
  const all = isHeld ? Infinity : Math.min(-(up ?? 0) * feetAFoot(battle, fighter), leapOut(battle, fighter));
  return (to, from = at) => {
    if (isInPit(battle, pit, { at: to, span })) return 0;
    return isLidded(battle.ground, { at: from, span, up }) ? Infinity : all;
  };
}

/** Whether a fighter down in a pit leaps out of it rather than climb, as it does where that takes it less moving. */
export function leapsOutOf(battle: Battle, fighter: Fighter): boolean {
  return battle.turn !== '' && leapOut(battle, fighter) < -(fighter.up ?? 0) * feetAFoot(battle, fighter);
}

/** Whether a space takes in any of a pit. */
function isInPit({ ground }: Battle, pit: OpenPit, space: Footing): boolean {
  return footprintOf(ground.grid, space).some((cell) => pit.cells.includes(cell));
}

/**
 * Has a fighter climb as far up out of the pit it is down in as so many feet of moving take it, by five feet at a time,
 * to hang on there; it tells of nothing where it gets nowhere, nor where the walls are too smooth to hang on to. Under
 * a lid that shut again it gets as far as right beneath that.
 */
export function climbUp(battle: Battle, fighter: Fighter, feet: number): Beat[] {
  const down = -(fighter.up ?? 0);
  const each = feetAFoot(battle, fighter);
  const most = Math.min(isLidded(battle.ground, fighter) ? down - FEET_A_CELL : down, highestOf(fighter) + down);
  const rise = Math.min(most, Math.floor(feet / each / FEET_A_CELL) * FEET_A_CELL);
  if (!pitOf(battle.ground, fighter) || !(rise > 0) || isShutIn(battle, fighter)) return [];
  fighter.up = rise - down;
  fighter.climbing = true;
  fighter.spent.feet += rise * each;
  return [{ is: 'climb', who: fighter.id, feet: rise, left: down - rise }];
}

/**
 * Has a fighter be so many feet down in the pit it is over: holding on to the wall of it, on the wing, or on the floor.
 */
export function holdOnTo(battle: Battle, fighter: Fighter, down: number): void {
  fighter.up = -down;
  fighter.climbing = (!flies(fighter) && down < depthUnder(battle, fighter)) || undefined;
}

/** What is told of a fighter that has gone so many feet farther down into the pit it is in. */
export function toldDown(battle: Battle, fighter: Fighter, feet: number): Beat {
  const left = depthUnder(battle, fighter) + (fighter.up ?? 0);
  return { is: 'climb', who: fighter.id, feet, left, down: true };
}

/**
 * Has a fighter in or over an open pit go as far down it as so many feet of moving take it, by five feet at a time, to
 * hang on there where that is not all the way; it tells of nothing where it gets nowhere.
 */
export function climbDown(battle: Battle, fighter: Fighter, feet: number): Beat[] {
  const each = feetAFoot(battle, fighter);
  const drop = Math.min(leftUnder(battle, fighter), feetDown(feet, each));
  if (!(drop > 0) || !mayClimbDown(battle, fighter, feet)) return [];
  holdOnTo(battle, fighter, drop - (fighter.up ?? 0));
  fighter.spent.feet += drop * each;
  return [toldDown(battle, fighter, drop)];
}

/** Whether a fighter in or over an open pit may go any way farther down it with so many feet of moving. */
export function mayClimbDown(battle: Battle, fighter: Fighter, feet: number): boolean {
  if (battle.turn === '' || leftUnder(battle, fighter) <= 0 || isShutIn(battle, fighter)) return false;
  return feetDown(feet, feetAFoot(battle, fighter)) > 0;
}

/**
 * How many feet of the pit it is in or over there are under a fighter for it to go down: none where it is over none,
 * and no more than lets it go so far where it anchored itself.
 */
export function leftUnder(battle: Battle, fighter: Fighter): number {
  const { up = 0 } = fighter;
  return up > 0 ? 0 : Math.min(depthUnder(battle, fighter), -lowestOf(fighter)) + up;
}

/** How many feet down so many feet of moving take one, five at a time, at so many for each of them. */
export function feetDown(feet: number, each: number): number {
  return Math.floor(feet / each / FEET_A_CELL) * FEET_A_CELL;
}

/** Whether a fighter down in a pit may climb any way up out of it with so many feet of moving. */
export function mayClimb(battle: Battle, fighter: Fighter, feet: number): boolean {
  if (!pitOf(battle.ground, fighter) || isShutIn(battle, fighter)) return false;
  if (isLidded(battle.ground, fighter) && -(fighter.up ?? 0) <= FEET_A_CELL) return false;
  if (highestOf(fighter) - (fighter.up ?? 0) < FEET_A_CELL) return false;
  return feet >= feetAFoot(battle, fighter) * FEET_A_CELL;
}

/**
 * Whether a fighter part way up out of a pit stays there: on a ramp, or on the wall as long as it holds on to that,
 * which it does to one too smooth for it by the brink alone.
 */
export function clingsOn(battle: Battle, fighter: Fighter): boolean {
  if (fighter.climbing !== true) return false;
  if (rampUnder(battle, fighter) !== undefined) return true;
  if (!canAct(fighter) || hasCondition(fighter, 'prone')) return false;
  const isByBrink = -(fighter.up ?? 0) <= FEET_A_CELL;
  return isByBrink || !isShutIn(battle, fighter) || runsAlong(battle, fighter, 'wall');
}

/**
 * The pit a fighter may spend its action letting a rope down for a friend that cannot get out of it by itself: one it
 * stands beside, with a rope of its own or its party’s, or a ladder long enough (see `hasRopeFor`).
 */
export function ropeFor(battle: Battle, fighter: Fighter, friend: Fighter): Snare | undefined {
  if (friend === fighter || !isUp(friend)) return undefined;
  const pit = pitOf(battle.ground, friend);
  if (!pit || pitOf(battle.ground, fighter) || !isShutIn(battle, friend)) return undefined;
  const isBy = pit.cells.some((at) => feetBetween(battle.ground.grid, fighter, { at, span: 1 }) <= FEET_A_CELL);
  const snare = isBy ? pitUnder(battle, friend) : undefined;
  return snare && hasRopeFor(battle, fighter, snare) ? snare : undefined;
}

/** Whether a fighter may let a rope down to a friend in a pit (see {@link ropeFor}). */
export function mayRope(battle: Battle, fighter: Fighter, friend: Fighter): boolean {
  return ropeFor(battle, fighter, friend) !== undefined;
}
