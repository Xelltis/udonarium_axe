import type { EffectOn, Fighter } from '@axe/domain/rules5e/battle';

/** What keeps down one that was struck senseless and not dead by a blow from near, by its English name. */
export const KNOCKED_OUT = 'Knocked Out';

/** Whether something on a creature is what keeps it senseless so, and not that it lies there, which outlasts that. */
export function isOutCold({ name, condition }: Pick<EffectOn, 'name' | 'condition'>): boolean {
  return name === KNOCKED_OUT && condition === 'unconscious';
}

/** Whether a creature with a hit point left lies there struck senseless, out of the fight till it comes round. */
export function isKnockedOut({ effects }: Pick<Fighter, 'effects'>): boolean {
  return effects.some(isOutCold);
}
