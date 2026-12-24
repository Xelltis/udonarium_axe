import type { Battle, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { boonsOf, flies, runsAlong } from '@axe/domain/rules5e/battle';
import { type BattleGround, FEET_A_CELL, type Footing, footprintOf } from '@axe/domain/rules5e/battle-ground';
import { breathesWater } from '@axe/domain/rules5e/breath';
import { swimOf } from '@axe/domain/rules5e/conditions';
import type { HouseName } from '@axe/domain/rules5e/house-names';
import type { AttackAction, RulesEdition } from '@axe/domain/rules5e/rules-data';

/** What being under water altogether is told as, as no book has a name for it. */
export const IMMERSED: HouseName = 'immersed';

/** Whether there is any water on a board. */
export function hasWater({ waters, tides, waves }: BattleGround): boolean {
  return Boolean(waters?.size || tides?.size || waves?.size);
}

/** How many feet deep the water in a cell is, as whatever holds it up or apart has it: none where there is none. */
export function depthOfWater({ waters, tides, waves }: BattleGround, cell: number): number {
  return Math.max(waves?.get(cell) ?? 0, tides?.get(cell) ?? waters?.get(cell) ?? 0);
}

/** Whether any of a space is in a wave, no higher up than that stands. */
function isInWave({ grid, waves }: BattleGround, one: Footing): boolean {
  if (!waves?.size || one.within !== undefined) return false;
  return footprintOf(grid, one).some((cell) => (one.up ?? 0) < (waves.get(cell) ?? 0));
}

/**
 * Whether a creature is up over whatever water there is where it stands: held up there, flying as it goes, or walking on
 * top of it (see `BoonGiven.overWater`); but for a wave, which it is over only as high up as that stands.
 */
function isOver(ground: BattleGround, one: Footing | Fighter): boolean {
  const isAbove = 'creature' in one && (flies(one) || walksOnWater(one));
  return ((one.up ?? 0) > 0 || isAbove) && !isInWave(ground, one);
}

/**
 * Whether a creature is down under the ice on some water: one that breathes that, and was under it as it froze or came
 * in beneath the ice from water that is open. Anybody else on the cells of the ice is on top of it.
 */
function isBeneathIce(one: Footing | Fighter): boolean {
  return 'effects' in one && one.effects.some(({ name }) => name === IMMERSED) && breathesWater(one);
}

/** Whether ice bears a creature up over the water of a cell. */
function isBorneByIce({ frozen }: BattleGround, one: Footing | Fighter, cell: number): boolean {
  return frozen?.has(cell) === true && !isBeneathIce(one);
}

/** Whether something on a creature has it go about on top of any water. */
export function walksOnWater(fighter: Fighter): boolean {
  return boonsOf(fighter).some(({ overWater, floats }) => overWater === true || floats === true);
}

/** Whether a creature is in water at all: any of its space is water, and it is not over that (see `isOver`). */
export function isInWater({ ground }: Battle, fighter: Footing | Fighter): boolean {
  if (!hasWater(ground) || isOver(ground, fighter)) return false;
  return footprintOf(ground.grid, fighter).some(
    (cell) => depthOfWater(ground, cell) > 0 && !isBorneByIce(ground, fighter, cell)
  );
}

/** Whether a creature is in water that runs, as a wave does. */
export function isInRunningWater({ ground }: Battle, fighter: Footing | Fighter): boolean {
  if (isInWave(ground, fighter)) return true;
  if (!ground.running?.size || isOver(ground, fighter)) return false;
  return footprintOf(ground.grid, fighter).some(
    (cell) => ground.running?.has(cell) && depthOfWater(ground, cell) > 0 && !isBorneByIce(ground, fighter, cell)
  );
}

/**
 * Whether a creature is under water altogether: all of its space is water as deep as it is high, and it is not up over
 * that, nor running over the top of it (see `TurnSpent.skims`).
 */
export function isUnderwater({ ground }: Battle, fighter: Footing | Fighter): boolean {
  if (!hasWater(ground) || isOver(ground, fighter)) return false;
  if ('spent' in fighter && fighter.spent.skims && !isInWave(ground, fighter)) return false;
  const cells = footprintOf(ground.grid, fighter);
  const isDeep = (cell: number): boolean => depthOfWater(ground, cell) >= fighter.span * FEET_A_CELL;
  return cells.length > 0 && cells.every((cell) => isDeep(cell) && !isBorneByIce(ground, fighter, cell));
}

/** Whether a creature has a speed of its own for swimming, or one it is given. */
export function swimsWell(fighter: Fighter): boolean {
  return swimOf(fighter) > 0;
}

/**
 * Whether being under water hinders neither how a creature moves nor its attacks, as it does none that nothing binds by
 * the older rules (see `BoonGiven.unbound`); by the newer such a one has a speed for swimming instead.
 */
function isUnhinderedInWater({ edition }: Battle, fighter: Fighter): boolean {
  return edition === '5.1' && boonsOf(fighter).some(({ unbound }) => unbound === 'all');
}

/**
 * Whether a creature gets over water without going under as it moves: in its own turn, where it is not under it yet.
 */
export function skimsWater(battle: Battle, fighter: Fighter): boolean {
  return runsAlong(battle, fighter, 'liquid') && !isUnderwater(battle, fighter);
}

/**
 * Whether a creature has to swim to be in a space so high up, where it has no speed for it: over its head, as it is neither flying
 * nor held up over that, nor running over the top of it. Each foot it goes there costs it one more.
 */
export function swimsHard(battle: Battle, fighter: Fighter, at: number, up = fighter.up): boolean {
  if (!hasWater(battle.ground) || swimsWell(fighter) || isUnhinderedInWater(battle, fighter)) return false;
  if (boonsOf(fighter).some(({ swims }) => swims === 'easily')) return false;
  const spot = { at, span: fighter.span, up, within: fighter.within };
  if (!isInWave(battle.ground, spot) && (flies(fighter) || walksOnWater(fighter) || skimsWater(battle, fighter)))
    return false;
  return isUnderwater(battle, spot);
}

/**
 * Lays what being under water does on those that are now, and takes it off those that are no more: fire harms them but
 * half as much, and those that do not breathe water go without air (see `goBreathless`).
 */
export function settleImmersed(battle: Battle): void {
  const isIt = ({ name }: EffectOn): boolean => name === IMMERSED;
  for (const one of battle.fighters) {
    const under = !one.dead && !one.gone && one.within === undefined && isUnderwater(battle, one);
    if (under === one.effects.some(isIt)) continue;
    one.effects = under
      ? [...one.effects, { name: IMMERSED, from: one.id, boon: { resists: ['fire'], airless: 'water' } }]
      : one.effects.filter((effect) => !isIt(effect));
  }
}

/** A creature as harm finds it that being under water is no use against (see `DamageRoll.scalds`). */
export function outOfWater(fighter: Fighter): Fighter {
  const effects = fighter.effects.filter(({ name }) => name !== IMMERSED);
  return effects.length === fighter.effects.length ? fighter : { ...fighter, effects };
}

/** The weapons that are struck and thrown under water as well as anywhere, by the older rules. */
const SHARP_OLDER = /dagger|javelin|shortsword|spear|trident/i;

/** What shoots, or is thrown, as well under water as anywhere within its range, by the older rules. */
const SHOOTS_OLDER = /crossbow|net\b|javelin|spear|trident|dart/i;

/**
 * What water does to a blow struck with a weapon by one under it, or shot at one under it: nothing, makes it the worse,
 * or, past the range a weapon is good for, has it miss. Up close it is the worse for one that has no speed for
 * swimming, but with a weapon that goes through water: one of a few by the older rules, and one that pierces by the
 * newer. Shot or thrown it is the worse for anybody, but with one of a few by the older rules.
 */
export function impededBy(
  battle: Battle,
  attacker: Fighter,
  target: Footing & Pick<Fighter, 'span'>,
  action: AttackAction | undefined,
  { far, long }: { readonly far: boolean; readonly long: boolean }
): 'misses' | 'worse' | undefined {
  if (!hasWater(battle.ground) || !action || action.spell) return undefined;
  const isIn = isUnderwater(battle, attacker);
  if (!isIn && !(far && isUnderwater(battle, target))) return undefined;
  if (isIn && isUnhinderedInWater(battle, attacker)) return undefined;
  if (far && long) return 'misses';
  if (far) return battle.edition === '5.1' && SHOOTS_OLDER.test(action.name) ? undefined : 'worse';
  return swimsWell(attacker) || goesThroughWater(action, battle.edition) ? undefined : 'worse';
}

function goesThroughWater({ name, hit }: AttackAction, edition: RulesEdition): boolean {
  return edition === '5.1' ? SHARP_OLDER.test(name) : hit?.damage?.[0]?.type === 'piercing';
}
