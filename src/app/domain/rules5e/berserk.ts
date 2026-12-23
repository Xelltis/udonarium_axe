import type { Beat, Fighter } from '@axe/domain/rules5e/battle';
import { homeOf, isBloodied } from '@axe/domain/rules5e/battle';
import { dropEffects } from '@axe/domain/rules5e/conditions';
import type { Creature, CreatureTrait } from '@axe/domain/rules5e/rules-data';
import { type Draw, rollDie } from '@axe/domain/rules5e/rules-dice';

/** The trait a creature goes berserk by. */
function berserkOf({ traits = [] }: Creature): CreatureTrait | undefined {
  return traits.find(({ berserk }) => berserk !== undefined);
}

/** Has a creature gone berserk come to itself where it is hale enough for that again (see `CreatureTrait.berserk`). */
export function calmDown(fighter: Fighter): Beat[] {
  const isHale =
    berserkOf(fighter.creature)?.berserk === 'bloodied' ? !isBloodied(fighter) : fighter.hp >= fighter.maxHp;
  return isHale ? dropEffects(fighter, ({ wild }) => wild === true) : [];
}

/**
 * Has a creature that may go berserk (see `CreatureTrait.berserk`) do so as its turn starts, on a 6 of a d6: it is against everybody
 * from then on, and on each of its turns goes for the nearest creature it sees.
 */
export function goBerserk(fighter: Fighter, draw: Draw): Beat[] {
  const trait = berserkOf(fighter.creature);
  if (!trait?.berserk || fighter.effects.some(({ wild }) => wild)) return [];
  const { berserk } = trait;
  if (berserk === 'bloodied' ? !isBloodied(fighter) : fighter.hp > berserk.under) return [];
  const face = rollDie(6, draw);
  const on = face === 6;
  if (on) {
    fighter.effects.push({ name: trait.name, from: fighter.id, wild: true });
    fighter.home = homeOf(fighter);
    fighter.side = 'wild';
  }
  return [{ is: 'berserk', who: fighter.id, on, face }];
}
