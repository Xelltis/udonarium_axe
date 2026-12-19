import { CHA, CON, DEX, INT, STR, WIS } from '@axe/domain/rules5e/adventurer-kit';
import type { Creature, CreatureTrait, RulesEdition } from '@axe/domain/rules5e/rules-data';

/** A feat an adventurer may take in place of raising its abilities, and what it asks of it. */
export interface Feat {
  id: string;
  trait: CreatureTrait;
  /** The abilities one of which it raises by one, where it raises any. */
  raises?: readonly number[];
  /** Whether it may be taken by one with these scores and spells. */
  may?: (scores: readonly number[], casts: boolean) => boolean;
  /** The level it is taken at, for the boons of the nineteenth. */
  epic?: boolean;
  /** The senses it gives. */
  senses?: Creature['senses'];
}

const ALL = [STR, DEX, CON, INT, WIS, CHA];

/** The feats each edition of the rules has. */
export const FEATS: Readonly<Record<RulesEdition, readonly Feat[]>> = {
  '5.1': [
    {
      id: 'grappler',
      trait: {
        name: 'Grappler',
        text: 'Advantage on attack rolls against a creature it is grappling, and it can try to pin one it grapples. Ruled by hand.',
      },
      may: (scores) => scores[STR] >= 13,
    },
  ],
  '5.2.1': [
    {
      id: 'grappler',
      trait: {
        name: 'Grappler',
        text: 'When it hits with an unarmed strike it can both deal damage and grapple, it has advantage on attacks against a creature it is grappling, and moving one costs it nothing more. Ruled by hand.',
      },
      raises: [STR, DEX],
      may: (scores) => scores[STR] >= 13 || scores[DEX] >= 13,
    },
    {
      id: 'boon-of-combat-prowess',
      epic: true,
      trait: {
        name: 'Boon of Combat Prowess',
        text: 'Once on each of its turns, when it misses with an attack, it can hit instead. Ruled by hand.',
      },
      raises: ALL,
    },
    {
      id: 'boon-of-dimensional-travel',
      epic: true,
      trait: {
        name: 'Boon of Dimensional Travel',
        text: 'Right after it attacks or takes the magic action, it can teleport up to 30 feet to a space it can see. Ruled by hand.',
      },
      raises: ALL,
    },
    {
      id: 'boon-of-fate',
      epic: true,
      trait: {
        name: 'Boon of Fate',
        text: 'Once between two rests, it can add or take away 2d4 from a d20 test of a creature within 60 feet. Ruled by hand.',
      },
      raises: ALL,
    },
    {
      id: 'boon-of-irresistible-offense',
      epic: true,
      trait: {
        name: 'Boon of Irresistible Offense',
        text: 'Its bludgeoning, piercing and slashing damage ignores resistance. Ruled by hand.',
      },
      raises: [STR, DEX],
    },
    {
      id: 'boon-of-spell-recall',
      epic: true,
      trait: {
        name: 'Boon of Spell Recall',
        text: 'Once between two long rests, it can cast a spell of level 1 to 4 it has ready without a slot. Ruled by hand.',
      },
      raises: [INT, WIS, CHA],
      may: (_, casts) => casts,
    },
    {
      id: 'boon-of-the-night-spirit',
      epic: true,
      trait: {
        name: 'Boon of the Night Spirit',
        text: 'While in dim light or darkness it can become invisible as a bonus action, and it has resistance to all damage but psychic and radiant there. Ruled by hand.',
      },
      raises: ALL,
    },
    {
      id: 'boon-of-truesight',
      epic: true,
      trait: { name: 'Boon of Truesight', text: 'It has truesight out to 60 feet.' },
      raises: ALL,
      senses: { truesight: 60 },
    },
  ],
};
