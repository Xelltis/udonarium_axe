import { reachesOver } from '@axe/domain/rules5e/barriers';
import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { comesAt, hasBoon, isAble, isDown, isIndifferentTo, isUnbeaten, isUp } from '@axe/domain/rules5e/battle';
import { isClung } from '@axe/domain/rules5e/clinging';
import { hasCondition, isCharmedBy } from '@axe/domain/rules5e/conditions';
import { isOfFlesh } from '@axe/domain/rules5e/flesh';
import { thingToHoldWith } from '@axe/domain/rules5e/had-things';
import type {
  AttackAction,
  ConditionGiven,
  CreatureSize,
  HitEffect,
  Need,
  SaveAsked,
} from '@axe/domain/rules5e/rules-data';
import { CREATURE_SIZES, WHOEVER } from '@axe/domain/rules5e/rules-data';
import { stakedOf } from '@axe/domain/rules5e/staking';
import { hasRoomFor, isMouthFull } from '@axe/domain/rules5e/swallowing';

/** What tells whom something may be done to: what one has to be, whom it holds already, and who is inured to it. */
export type FitAsked = Pick<SaveAsked, 'needs' | 'whileHolding' | 'onlyAt' | 'fail' | 'notTwice' | 'endsLaid'> &
  Pick<Partial<AttackAction>, 'name' | 'hit' | 'then' | 'noLarger' | 'anybodys' | 'withThing' | 'anew'>;

/**
 * Whether something a creature does may be done to somebody as things stand: where it comes at that one (see
 * `comesAt`), and that is the one it is to be done to, for what may be done to one alone (see `Fitting.onlyAt`), and is
 * what it has to be (see `Need`) and no larger than it may be, where the grip the creature has on others leaves it free
 * to (see `Fitting.whileHolding`), where nothing that hedges the creature off lies between them for what is done with
 * its bare hands (see `reachesOver`), where the creature has not struck it already with an attack no two blows of which
 * may be struck at the same one, where that one is under what it puts an end to, for what does (see
 * `SaveAsked.endsLaid`), and where it is not inured to it (see `Fighter.inured`), nor under it already
 * where it is not done to one twice; and where what of its own the creature does it with, if anything, is free for that
 * one, or let go of others as it is done anew (see `ActionBase.withThing`, `ActionBase.anew`).
 */
export function isFitFor(battle: Battle, by: Fighter, target: Fighter, asked: FitAsked): boolean {
  const { name, needs, whileHolding, noLarger, notTwice } = asked;
  if (asked.onlyAt !== undefined && asked.onlyAt !== target.id) return false;
  if (asked.endsLaid !== undefined && !target.effects.some((one) => one.name === asked.endsLaid && one.from === by.id))
    return false;
  if (!comesAt(by, target) || (name !== undefined && isMouthFull(battle, by, name))) return false;
  const swallows = asked.hit?.swallows ?? asked.fail?.swallows;
  if (swallows && !hasRoomFor(battle, by, target, swallows)) return false;
  if (needs && !needs.some((need) => isAsNeeded(battle, by, target, need))) return false;
  if (!isNoLarger(target, noLarger)) return false;
  if (asked.anybodys && reachesOver(battle, by, target, {})) return false;
  if (battle.turn === by.id && by.spent.apart?.includes(target.id)) return false;
  if (name !== undefined && isInured(target, name, by)) return false;
  const isUnder = target.effects.some((one) => one.name === name && (notTwice === 'any' || one.from === by.id));
  if (notTwice && isUnder) return false;
  if (asked.withThing && !asked.anew && thingToHoldWith(battle, by, target, asked.withThing) === undefined)
    return false;
  if (!whileHolding || name === undefined) return true;
  const grip = gripOf(asked);
  const isFull = gripsTaken(battle, by, name, grip) >= (grip?.most ?? 1);
  return !isFull || (whileHolding === 'held' && isHeldBy(target, by, name));
}

/**
 * Whether a creature may strike a blow at somebody as things stand: where it may be done to that one (see `isFitFor`),
 * and nothing that hedges the creature off lies between them for a blow struck up close (see `reachesOver`).
 */
export function mayStrikeAt(battle: Battle, by: Fighter, target: Fighter, action: AttackAction): boolean {
  return isFitFor(battle, by, target, action) && !reachesOver(battle, by, target, action);
}

/**
 * Whether somebody is up, as one is to be for something to be done to it, or lies there not beaten yet (see
 * `isUnbeaten`), or is down where that needs one to be.
 */
export function isUpFor(target: Fighter, { needs }: Pick<FitAsked, 'needs'>): boolean {
  return isUp(target) || isUnbeaten(target) || (needs?.includes('down') === true && isDown(target));
}

/**
 * Whether something a creature does may be turned on somebody for the side that one fights for: on a foe, or on one the
 * creature itself has charmed into fighting for its side, where it is to be done to one it has charmed.
 */
export function isPrey(battle: Battle, by: Fighter, target: Fighter, { needs }: Pick<FitAsked, 'needs'>): boolean {
  if (target.side !== by.side) return true;
  return needs?.includes('charmed') === true && target.home !== undefined && isCharmedBy(battle, target, by);
}

/** Whether a creature would do nothing to harm another: being charmed by it, or indifferent to it. */
export function isLoathTo(battle: Battle, by: Fighter, target: Fighter): boolean {
  return isCharmedBy(battle, by, target) || isIndifferentTo(by, target);
}

/** What tells by the stat block of a creature that its body keeps no form of its own for anything to hold it by. */
const FORMLESS: readonly string[] = ['Amorphous', 'Incorporeal Movement', 'Air Form', 'Fire Form', 'Water Form'];

/** Whether the body of somebody keeps a form, which what is thrown over it holds. */
export function isFormed(target: Fighter): boolean {
  return !hasBoon(target, 'bodiless') && !target.creature.traits?.some(({ name }) => FORMLESS.includes(name));
}

function isAsNeeded(battle: Battle, by: Fighter, target: Fighter, need: Need): boolean {
  switch (need) {
    case 'held':
      return isHeldBy(target, by);
    case 'unheld':
      return !isHeldBy(target, by);
    case 'bound':
      return target.effects.some((one) => one.condition === 'restrained' && one.from === by.id);
    case 'charmed':
      return isCharmedBy(battle, target, by);
    case 'down':
      return isDown(target);
    case 'incapacitated':
      return !isAble(target);
    case 'charged':
      return by.spent.charged === target.id && hasCondition(target, 'prone');
    case 'flesh':
      return isOfFlesh(target.creature);
    case 'formed':
      return isFormed(target);
    case 'staked':
      return stakedOf(battle, target) !== undefined;
    default:
      return hasCondition(target, need);
  }
}

/** Whether a creature is no larger than a size, where there is one it may not be larger than. */
export function isNoLarger({ creature: { size } }: Fighter, most: CreatureSize | undefined): boolean {
  return most === undefined || CREATURE_SIZES.indexOf(size) <= CREATURE_SIZES.indexOf(most);
}

/** Whether a blow at somebody lands with no roll (see `AttackAction.sureOn`). */
export function landsSurely(by: Fighter, target: Fighter, { name, sureOn }: AttackAction): boolean {
  return sureOn === 'any' || (sureOn === 'held' && isHeldBy(target, by, name));
}

/** Whether somebody is in the grip of another, or has it fastened on it, by something of a name where one is given. */
export function isHeldBy(target: Fighter, by: Fighter, name?: string): boolean {
  return target.effects.some(
    (one) =>
      (one.condition === 'grappled' || isClung(one)) && one.from === by.id && (name === undefined || one.name === name)
  );
}

/** The grip something a creature does takes on whoever it is done to, where it takes any. */
export function gripOf({ hit, fail, then }: Pick<FitAsked, 'hit' | 'fail' | 'then'>): ConditionGiven | undefined {
  const grips = ({ conditions = [], sizedMore }: HitEffect = {}): ConditionGiven[] =>
    [...conditions, ...(sizedMore?.effect.conditions ?? [])].filter((one) => one.is === 'grappled');
  return [...grips(hit), ...grips(fail), ...grips(then?.fail)][0];
}

/** Whether a creature has a grip left by something it does for one more, as large as that one is. */
export function mayHold(battle: Battle, by: Fighter, target: Fighter, name: string, grip: ConditionGiven): boolean {
  if (grip.most === undefined || isHeldBy(target, by, name)) return true;
  return gripsTaken(battle, by, name, grip) + bulkOf(target, grip) <= grip.most;
}

/** How many of the grips there are by something a creature does are taken already, by those it holds. */
function gripsTaken(battle: Battle, by: Fighter, name: string, grip: ConditionGiven | undefined): number {
  return heldBy(battle, by, name).reduce((sum, one) => sum + bulkOf(one, grip), 0);
}

/** Those alive and there a creature has in its grip, by something of a name where one is given. */
function heldBy(battle: Battle, by: Fighter, name?: string): Fighter[] {
  return battle.fighters.filter((one) => !one.dead && !one.gone && isHeldBy(one, by, name));
}

/** Whether a creature has anybody in its grip. */
export function holdsAnybody(battle: Battle, by: Fighter): boolean {
  return heldBy(battle, by).length > 0;
}

/** How many of the grips there are holding somebody takes: two for one that is large, where that tells. */
function bulkOf({ creature: { size } }: Fighter, grip: ConditionGiven | undefined): number {
  return grip?.bulky && size === 'large' ? 2 : 1;
}

/**
 * What one is inured to what follows a blow of a name by, which it can be to that alone: the blow strikes it as before.
 */
export function riderOf(name: string): string {
  return `${name} +`;
}

/** Whether somebody is inured to something of another's by a name (see `Fighter.inured`). */
export function isInured(target: Fighter, name: string, by: Fighter): boolean {
  return target.inured?.some((one) => one.name === name && [by.id, by.creature.id, WHOEVER].includes(one.by)) === true;
}
