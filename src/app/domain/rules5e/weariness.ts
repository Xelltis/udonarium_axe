import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';

/**
 * What the levels of exhaustion do one after another by the older rules, each with all of those before it: checks at a
 * disadvantage, half the speed, attacks and saves at a disadvantage, half the most hit points, and no speed at all.
 */
const STEPS = ['checks', 'halfSpeed', 'attacksAndSaves', 'halfHitPoints', 'still'] as const;

type WornStep = (typeof STEPS)[number];

/** How many levels of exhaustion a creature dies of, by either edition. */
const DEADLY = 6;

/** How many levels of exhaustion a creature has. */
export function exhaustionOf(fighter: Fighter): number {
  return fighter.effects.filter((one) => one.condition === 'exhaustion').length;
}

/** Whether a creature has as many levels of exhaustion as one dies of. */
export function isWornToDeath(fighter: Fighter): boolean {
  return exhaustionOf(fighter) >= DEADLY;
}

/** Whether a creature is as exhausted as one thing comes at by the older rules, by which each level does one more. */
export function isWornTo({ edition }: Pick<Battle, 'edition'>, fighter: Fighter, step: WornStep): boolean {
  return edition === '5.1' && exhaustionOf(fighter) > STEPS.indexOf(step);
}

/**
 * What a creature is the worse for: what is taken off each d20 rolled for a check, an attack or a save, and off its
 * speed in feet. By the newer rules each level of its exhaustion takes of both; by either, coming back from the dead
 * takes of the first (see `BoonGiven.ordeal`).
 */
export function wornBy({ edition }: Pick<Battle, 'edition'>, fighter: Fighter): { d20: number; feet: number } {
  const levels = edition === '5.1' ? 0 : exhaustionOf(fighter);
  const ordeal = Math.max(0, ...fighter.effects.map(({ boon }) => boon?.ordeal ?? 0));
  return { d20: levels * 2 + ordeal, feet: levels * 5 };
}

/**
 * Halves the most hit points of a creature as exhausted as that comes at by the older rules, once; what is taken so is
 * given back as it is less exhausted (see `isLessWorn`).
 */
export function halveWorn(battle: Battle, fighter: Fighter): Beat[] {
  if (!isWornTo(battle, fighter, 'halfHitPoints') || fighter.sapped?.some(({ till }) => till === 'worn')) return [];
  const amount = Math.ceil(fighter.maxHp / 2);
  fighter.maxHp -= amount;
  fighter.hp = Math.min(fighter.hp, fighter.maxHp);
  fighter.sapped = [...(fighter.sapped ?? []), { name: 'exhaustion', from: fighter.id, amount, till: 'worn' }];
  return [{ is: 'sapped', who: fighter.id, name: 'exhaustion', amount, maxHp: fighter.maxHp }];
}

/** Whether a creature is no longer as exhausted as halves its most hit points (see `halveWorn`). */
export function isLessWorn(fighter: Fighter): boolean {
  return exhaustionOf(fighter) <= STEPS.indexOf('halfHitPoints');
}
