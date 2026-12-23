import type { CreatureType } from '@axe/domain/rules5e/creature-types';
import type { Creature } from '@axe/domain/rules5e/rules-data';

/** The kinds whose bodies are of the stuff of an element, of slime or of wood. */
const UNFLESHED: readonly CreatureType[] = ['elemental', 'ooze', 'plant'];

/** The undead that are bones alone, or have no body at all. */
const BARE_UNDEAD: readonly string[] = [
  'ghost',
  'minotaur-skeleton',
  'shadow',
  'skeleton',
  'specter',
  'warhorse-skeleton',
  'will-o-wisp',
  'wraith',
];

/** What is made as a thing is, and yet of flesh. */
const MADE_OF_FLESH = 'flesh-golem';

/** Whether the body of a creature is made of flesh, as what turns flesh to something else asks. */
export function isOfFlesh({ id, type }: Pick<Creature, 'id' | 'type'>): boolean {
  if (type === 'construct') return id === MADE_OF_FLESH;
  return !UNFLESHED.includes(type) && !BARE_UNDEAD.includes(id);
}
