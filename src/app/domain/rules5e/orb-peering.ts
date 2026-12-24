import { rollCheck } from '@axe/domain/rules5e/ability-checks';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { rollSave } from '@axe/domain/rules5e/battle-rolls';
import { dropEffects } from '@axe/domain/rules5e/conditions';
import { bring } from '@axe/domain/rules5e/harm';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/** How hard it is to have a dragon's orb do as one likes, and not the other way about. */
const DC = 15;

/**
 * Has somebody look into the orb that holds what there is of a dragon: by a check of charisma or a save by it, as the
 * edition has it, they have power over it from then on, or it over them.
 */
export function peerInto(battle: Battle, who: Fighter, name: string, draw: Draw): Beat[] {
  const isOlder = battle.edition === '5.1';
  const met = ((): { beat: Beat; made: boolean } => {
    if (!isOlder) return rollSave(battle, who, 'cha', DC, { name, by: undefined, magic: true }, draw);
    const roll = rollCheck(battle, who, { ability: 'cha', dc: DC, name }, draw);
    const made = roll.total >= DC;
    return { beat: { is: 'save', who: who.id, name, ability: 'cha', dc: DC, roll, made, check: true }, made };
  })();
  const freed = dropEffects(who, (one) => one.name === name);
  if (!met.made)
    return [met.beat, ...freed, ...bring(battle, who, { is: 'charmed', until: 'cured' }, { name, by: who.id })];
  who.effects.push({ name, from: who.id, until: 'cured', boon: {} });
  return [met.beat, ...freed, { is: 'boon', who: who.id, name, on: true }];
}
