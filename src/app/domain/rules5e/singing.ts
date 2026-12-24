import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { canAct } from '@axe/domain/rules5e/battle';
import { dropEffects } from '@axe/domain/rules5e/conditions';

/**
 * Has one go on as its turn starts with what lasts only while it does (see `ConditionGiven.sung`), spending its bonus
 * action on it; where it has none to spend, that ends for everybody under it.
 */
export function singOn(battle: Battle, fighter: Fighter): Beat[] {
  const isIts = (one: EffectOn): boolean => one.sung === true && one.from === fighter.id;
  const under = battle.fighters.filter(({ effects }) => effects.some(isIts));
  if (under.length < 1) return [];
  if (!canAct(fighter) || fighter.spent.bonus) return under.flatMap((one) => dropEffects(one, isIts));
  fighter.spent.bonus = true;
  const names = new Set(under.flatMap(({ effects }) => effects.filter(isIts).map(({ name }) => name)));
  const targets = under.map(({ id }) => id);
  return [...names].map((name) => ({ is: 'use', who: fighter.id, name, as: 'bonus', targets }));
}
