import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { dropEffects } from '@axe/domain/rules5e/conditions';
import { bring, grant } from '@axe/domain/rules5e/harm';
import type { TwentyEffect } from '@axe/domain/rules5e/rules-data';
import { type Draw, rollDie } from '@axe/domain/rules5e/rules-dice';

/** How many parts of its body somebody has had cut off and not got back (see `BoonGiven.maimed`). */
export function partsLost({ effects }: Pick<Fighter, 'effects'>): number {
  return effects.reduce((sum, { boon }) => sum + (boon?.maimed ?? 0), 0);
}

/**
 * What a 20 of a blade that cuts limbs off does besides its harm: a limb goes where another d20 comes up 20 as well,
 * and what losing it means is for whoever runs the adventure to say; or whoever is hit is a level more exhausted.
 */
export function cutDeep(
  battle: Battle,
  target: Fighter,
  { lops, wearies }: Pick<TwentyEffect, 'lops' | 'wearies'>,
  from: { readonly name: string; readonly by: string },
  draw: Draw
): Beat[] {
  if (target.dead || target.gone) return [];
  if (wearies) return bring(battle, target, { is: 'exhaustion' }, from);
  if (!lops || rollDie(20, draw) < 20) return [];
  const maimed = partsLost(target) + 1;
  target.effects = target.effects.filter(({ boon }) => boon?.maimed === undefined);
  return [
    { is: 'limbLost', who: target.id, count: 1 },
    ...grant(battle, target, { maimed, until: 'cured' }, from, draw),
  ];
}

/** Makes the body of somebody whole again of all that was cut off it. */
export function growBack(fighter: Fighter): Beat[] {
  const count = partsLost(fighter);
  if (count < 1) return [];
  dropEffects(fighter, ({ boon }) => boon?.maimed !== undefined);
  return [{ is: 'limbsGrown', who: fighter.id, count }];
}

/**
 * Has so many rounds go by for one a spell has the severed parts of grow again (see `BoonGiven.regrows`): once it has
 * been on them for long enough, whatever they have lost is whole again, and what they lose while it lasts still.
 */
export function regrow(fighter: Fighter, rounds: number): Beat[] {
  const on = fighter.effects.find(({ boon }) => boon?.regrows !== undefined);
  if (!on?.boon) return [];
  const left = Math.max(0, (on.boon.regrows ?? 0) - rounds);
  on.boon = { ...on.boon, regrows: left };
  return left > 0 ? [] : growBack(fighter);
}

/** Whether somebody a caster may touch has lost a part of the body, for a spell that has it knit where it is held. */
export function isStumpNear({ ground: { grid }, fighters }: Battle, caster: Fighter): boolean {
  return fighters.some((one) => !one.dead && !one.gone && partsLost(one) > 0 && feetBetween(grid, caster, one) <= 5);
}
