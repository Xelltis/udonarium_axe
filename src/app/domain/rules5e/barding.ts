import { clothed } from '@axe/domain/rules5e/clothing';
import type { Clothes } from '@axe/domain/rules5e/gear-armour';
import type { ArmourName, ArmourTraining, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { bardingOf } from '@axe/domain/rules5e/tack';

/** An animal knows how to go in any armour made for it; what is too heavy for it slows it down (see `armourDragOf`). */
const FOR_ANIMALS: ArmourTraining = { armour: 'heavy' };

/** The armour some tack of an animal's has it wear, or nothing where none of it is armour. */
export function bardingAmong(clad: readonly string[]): ArmourName | undefined {
  return clad.flatMap((id) => bardingOf(id) ?? [])[0];
}

/** An animal that no magic is on in what it has on of the goods of a party: in the armour among that. */
export function barded(creature: Creature, clad: readonly string[], edition: RulesEdition): Creature {
  const armour = bardingAmong(clad);
  const clothes: Clothes = { armour };
  return armour ? clothed({ ...creature, trainedIn: FOR_ANIMALS }, clothes, edition) : creature;
}
