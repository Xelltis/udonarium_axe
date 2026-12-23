import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import { dropEffects } from '@axe/domain/rules5e/conditions';
import { wearsArmour } from '@axe/domain/rules5e/wearing';

/** Ends what gives one without armour a base for its armour class (see `BoonGiven.acBase`) on whoever puts any on. */
export function settleDonned(battle: Battle): Beat[] {
  return battle.fighters.flatMap((one) => {
    const over = wearsArmour(one) ? one.effects.filter(({ boon }) => boon?.acBase !== undefined) : [];
    if (over.length < 1) return [];
    const told = over.map(({ from, name }): Beat => ({ is: 'fade', who: from, spell: name }));
    return [...dropEffects(one, (effect) => over.includes(effect)), ...told];
  });
}
