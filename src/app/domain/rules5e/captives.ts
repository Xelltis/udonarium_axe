import type { SpellStored } from '@axe/domain/rules5e/battle';
import { partOf } from '@axe/domain/rules5e/item-stores';
import type { RulesEdition, Spell } from '@axe/domain/rules5e/rules-data';
import { type Draw, rollDie } from '@axe/domain/rules5e/rules-dice';

/** What a mirror keeps those it has trapped out of the fight by, as whatever takes one out of it does. */
export const LOCKED_AWAY = 'gone';

/** The bottle an efreeti is in, what the die the books have thrown for it came to, and how often it has been opened. */
export const EFREETI_BOTTLE = 'efreeti-bottle';
export const NATURE = partOf(EFREETI_BOTTLE, 'nature');
export const OPENINGS = partOf(EFREETI_BOTTLE, 'openings');

/** The sides of the die thrown for what an efreeti in a bottle does, by the edition. */
export const NATURE_DIE = { '5.1': 100, '5.2.1': 10 } as const;

/** The flask that one creature of another plane is shut in at a time. */
export const IRON_FLASK = 'iron-flask';

const LET_OUT = `${IRON_FLASK}-out/`;

/** What a creature is let out of the flask by, by its own id. */
function freedAs(id: string): string {
  return `${LET_OUT}${id}`;
}

/** A creature shut in the flask, as what lets it out again is written down with that. */
export function capturedAs(id: string): SpellStored {
  return { known: { spell: freedAs(id), level: 1 }, by: '', dc: 10, bonus: 2, plus: 0 };
}

/** What letting a creature out of the flask is cast as: it heeds whoever does for an hour, and nobody after that. */
export function freedFromFlask(id: string): Spell | undefined {
  if (!id.startsWith(LET_OUT)) return undefined;
  return {
    id,
    name: id,
    level: 1,
    school: 'conjuration',
    cast: 'action',
    range: 30,
    lasts: 600,
    kind: 'summon',
    summon: {
      ways: [{ count: 1, ids: [id.slice(LET_OUT.length)] }],
      loosens: true,
      made: { wiseTo: IRON_FLASK },
      commands: { within: Infinity, unbidden: 'defends' },
    },
    notSpell: true,
    item: true,
    text: '',
  };
}

/** What a flask may be found with in it by the older book, for the faces of a d100 up to each: nothing for half of them. */
const FOUND_IN: readonly (readonly [upTo: number, creature: string])[] = [
  [50, ''],
  [54, 'vrock'],
  [58, 'hezrou'],
  [62, 'glabrezu'],
  [64, 'nalfeshnee'],
  [65, 'marilith'],
  [66, 'balor'],
  [67, 'deva'],
  [69, 'horned-devil'],
  [73, 'bearded-devil'],
  [75, 'djinni'],
  [77, 'efreeti'],
  [83, 'fire-elemental'],
  [86, 'invisible-stalker'],
  [90, 'night-hag'],
  [91, 'planetar'],
  [95, 'salamander'],
  [96, 'solar'],
  [99, 'succubus-incubus'],
  [100, 'xorn'],
];

/** The creature a flask is found with in it, by the die the older book has thrown for that; none by the newer. */
export function foundInFlask(edition: RulesEdition, draw: Draw): SpellStored | undefined {
  if (edition !== '5.1') return undefined;
  const face = rollDie(100, draw);
  const creature = FOUND_IN.find(([upTo]) => face <= upTo)?.[1] ?? '';
  return creature === '' ? undefined : capturedAs(creature);
}
