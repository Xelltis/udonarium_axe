import type { Battle, Beat, Fighter, Sapped } from '@axe/domain/rules5e/battle';
import { dropEffects } from '@axe/domain/rules5e/conditions';
import { type EffectFrom, lastingOf, sap } from '@axe/domain/rules5e/harm';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/**
 * Has the most hit points of somebody be so many fewer as by a disease: for an hour, or till anything that lifts a
 * disease does, and never fewer than 1. Of two of one name that last at once the worse does it alone.
 */
export function sicken(battle: Battle, target: Fighter, amount: number, from: EffectFrom, draw: Draw): Beat[] {
  const isOfIt = ({ name, till }: Sapped): boolean => name === from.name && till === 'over';
  const had = Math.max(0, ...(target.sapped ?? []).filter(isOfIt).map((one) => one.amount));
  if (target.dead || target.gone || amount <= had) return [];
  dropEffects(target, ({ name, ails }) => name === from.name && ails === 'disease');
  target.effects.push({
    name: from.name,
    from: from.by,
    ails: 'disease',
    ...lastingOf(battle, 'hour', from, target),
  });
  return sap(battle, target, amount, { name: from.name, by: from.by, till: 'over', isSparing: true }, draw);
}
