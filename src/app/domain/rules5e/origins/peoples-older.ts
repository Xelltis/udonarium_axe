import { has } from '@axe/domain/rules5e/adventurer-kit';
import { STURDY } from '@axe/domain/rules5e/gear-kit';
import { ANCESTRY, deedsOfDragonsOlder, dragonChoice, dragonOf, OF_DRAGONS } from '@axe/domain/rules5e/origins/dragons';
import type { People } from '@axe/domain/rules5e/origins/origin-kit';
import {
  BRAVE,
  ENDURES,
  HELLISH,
  legacyOf,
  luckOf,
  NIMBLE,
  QUIET,
  TOUGH,
} from '@axe/domain/rules5e/origins/peoples-common';

/** What the smaller peoples, and the dwarves, walk in a turn by the older rules. */
const SHORT_LEGS = 25;
const FEY = has(
  'Fey Ancestry',
  'Advantage on saving throws against being charmed, and no magic puts it to sleep.',
  'feyAncestry'
);
const IN_THE_DARK = { darkvision: 60 } as const;

/** The peoples of the older rules, each of the one kind its book has where there are more elsewhere. */
export const PEOPLES_OLDER = {
  human: {
    raises: [1, 1, 1, 1, 1, 1],
    tongues: { chooses: 1 },
    features: [],
    tags: ['human'],
  },
  'hill-dwarf': {
    walk: SHORT_LEGS,
    senses: IN_THE_DARK,
    resists: () => ['poison'],
    raises: [0, 0, 2, 0, 1, 0],
    practice: {
      chosen: [
        {
          id: 'dwarven-trade',
          from: 1,
          many: 1,
          of: ['smiths-tools', 'brewers-supplies', 'masons-tools'],
          first: ['smiths-tools'],
        },
      ],
    },
    trained: ['battleaxe', 'handaxe', 'light-hammer', 'warhammer'],
    tongues: { knows: ['dwarvish'] },
    features: [
      has(
        'Dwarven Resilience',
        'Resistance to poison damage, and advantage on saving throws against poison.',
        'dwarvenResilience'
      ),
      has(
        'Dwarven Combat Training',
        'Proficient with the battleaxe, the handaxe, the light hammer and the warhammer. Already counted in.'
      ),
      TOUGH,
      has(
        'Stonecunning',
        'Twice its proficiency bonus for history checks about the origin of stonework.',
        undefined,
        1,
        { versed: [{ about: 'stonework', skills: ['history'], doubled: true }] }
      ),
    ],
    tough: 1,
    tags: ['dwarf', STURDY],
  },
  'high-elf': {
    senses: IN_THE_DARK,
    raises: [0, 2, 0, 1, 0, 0],
    practice: { given: ['perception'] },
    trained: ['longsword', 'shortsword', 'shortbow', 'longbow'],
    tongues: { knows: ['elvish'], chooses: 1 },
    features: [
      FEY,
      has('Trance', 'Does not sleep: 4 hours of meditation a day do for it what 8 hours of sleep do for a human.'),
      has('Keen Senses', 'Proficient in perception. Already counted in.'),
      has(
        'Elf Weapon Training',
        'Proficient with the longsword, the shortsword, the shortbow and the longbow. Already counted in.'
      ),
      has('Cantrip', 'Knows one wizard cantrip more, of its people.'),
    ],
    cantripOf: 'wizard',
    castsBy: 'int',
    tags: ['elf'],
  },
  'lightfoot-halfling': {
    sizes: ['small'],
    walk: SHORT_LEGS,
    raises: [0, 2, 0, 0, 0, 1],
    tongues: { knows: ['halfling'] },
    features: [BRAVE, NIMBLE, luckOf('Lucky'), QUIET],
    tags: ['halfling'],
  },
  'rock-gnome': {
    sizes: ['small'],
    walk: SHORT_LEGS,
    senses: IN_THE_DARK,
    raises: [0, 0, 1, 2, 0, 0],
    practice: { given: ['tinkers-tools'] },
    tongues: { knows: ['gnomish'] },
    features: [
      has(
        'Gnome Cunning',
        'Advantage on intelligence, wisdom and charisma saving throws against magic.',
        'gnomeCunning',
        1,
        { with: 'magic' }
      ),
      has(
        "Artificer's Lore",
        'Twice its proficiency bonus for history checks about magic items, alchemical objects and technological devices.',
        undefined,
        1,
        { versed: [{ about: 'devices', skills: ['history'], doubled: true }] }
      ),
      has(
        'Tinker',
        'With tinker’s tools it spends an hour and 10 gold pieces’ worth of materials to make a tiny clockwork toy, fire starter or music box, which stops after 24 hours unless it spends an hour on it again. It has no more than three of them at a time.',
        'tinkers'
      ),
    ],
    tags: ['gnome'],
  },
  dragonborn: {
    raises: [2, 0, 0, 0, 0, 1],
    resists: (picks) => [dragonOf(picks, ANCESTRY).breathes],
    tongues: { knows: ['draconic'] },
    features: [OF_DRAGONS],
    choices: [dragonChoice(ANCESTRY, '5.1')],
    tags: ['dragonborn'],
    deeds: deedsOfDragonsOlder,
  },
  'half-elf': {
    senses: IN_THE_DARK,
    raises: [0, 0, 0, 0, 0, 2],
    raisesMore: 2,
    practice: { chosen: [{ id: 'versatility', from: 1, many: 2, first: ['insight', 'perception'] }] },
    tongues: { knows: ['elvish'], chooses: 1 },
    features: [FEY, has('Skill Versatility', 'Proficient in two skills more. Already counted in.')],
    tags: ['half-elf'],
  },
  'half-orc': {
    senses: IN_THE_DARK,
    raises: [2, 0, 1, 0, 0, 0],
    practice: { given: ['intimidation'] },
    tongues: { knows: ['orc'] },
    features: [
      has('Menacing', 'Proficient in intimidation. Already counted in.'),
      ENDURES,
      has(
        'Savage Attacks',
        'On a critical hit with a melee weapon it rolls one of the damage dice of the weapon once more.',
        undefined,
        1,
        { critDice: 1 }
      ),
    ],
    tags: ['half-orc'],
  },
  tiefling: {
    senses: IN_THE_DARK,
    resists: () => ['fire'],
    raises: [0, 0, 0, 1, 0, 2],
    tongues: { knows: ['infernal'] },
    features: [
      HELLISH,
      has(
        'Infernal Legacy',
        'It knows Thaumaturgy, and from levels 3 and 5 it casts Hellish Rebuke, as a level 2 spell, and Darkness once between two long rests without a slot.'
      ),
    ],
    spells: legacyOf(
      ['thaumaturgy'],
      { spell: 'hellish-rebuke', isOnlyFree: true, freeLevel: 2 },
      { spell: 'darkness', isOnlyFree: true }
    ),
    castsBy: 'cha',
    tags: ['tiefling'],
  },
} as const satisfies Readonly<Record<string, People>>;
