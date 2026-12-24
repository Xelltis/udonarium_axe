import { byProficiency, type Feature, has } from '@axe/domain/rules5e/adventurer-kit';
import {
  ANCESTRY,
  deedsOfDragonsNewer,
  dragonChoice,
  dragonOf,
  FLIES_AS_DRAGONS,
  OF_DRAGONS,
} from '@axe/domain/rules5e/origins/dragons';
import { GIANTS, goliathOf } from '@axe/domain/rules5e/origins/giants';
import type { People } from '@axe/domain/rules5e/origins/origin-kit';
import {
  BRAVE,
  ENDURES,
  feelsStone,
  legacyOf,
  luckOf,
  NIMBLE,
  QUIET,
  TOUGH,
} from '@axe/domain/rules5e/origins/peoples-common';
import type { BornPractice } from '@axe/domain/rules5e/proficiencies';
import { HEROIC } from '@axe/domain/rules5e/roles/shared-features';
import type { DamageKind, SmallAction } from '@axe/domain/rules5e/rules-data';

/** The sizes of the peoples there are both small and larger ones of. */
const EITHER_SIZE = ['medium', 'small'] as const;

/** The skill an elf has by its senses. */
const KEEN_ELF: BornPractice = {
  chosen: [{ id: 'keen-senses', from: 1, many: 1, of: ['insight', 'perception', 'survival'], first: ['perception'] }],
};
const FEY = has('Fey Ancestry', 'Advantage on saving throws against being charmed.', 'feyAncestry');
const TRANCE = has(
  'Trance',
  'Does not sleep, and no magic puts it to sleep. 4 hours of a long rest are the whole of one to it.',
  undefined,
  1,
  { restsIn: 4 }
);
const KEEN = has(
  'Keen Senses',
  'Proficient in insight, perception or survival, whichever it chose. Already counted in.'
);

/** An elf of one of the lineages, by what that gives it. */
function elf(text: string, more: Pick<People, 'senses' | 'spells'> & Partial<People>): People {
  return {
    practice: KEEN_ELF,
    features: [has('Elven Lineage', text), FEY, KEEN, TRANCE],
    castsBy: 'chosen',
    tags: ['elf'],
    ...more,
  };
}

/** A gnome of one of the lineages. */
function gnome(text: string, spells: NonNullable<People['spells']>, does?: 'tinkers'): People {
  return {
    sizes: ['small'],
    senses: { darkvision: 60 },
    features: [
      has('Gnomish Cunning', 'Advantage on intelligence, wisdom and charisma saving throws.', 'gnomeCunning'),
      has('Gnomish Lineage', text, does),
    ],
    spells,
    castsBy: 'chosen',
    tags: ['gnome'],
  };
}

/** One descended from fiends, by the legacy of these. */
function tiefling(kind: DamageKind, text: string, spells: NonNullable<People['spells']>): People {
  const legacy: Feature = has('Fiendish Legacy', text);
  return {
    sizes: EITHER_SIZE,
    senses: { darkvision: 60 },
    resists: () => [kind],
    features: [legacy, has('Otherworldly Presence', 'It knows Thaumaturgy.')],
    spells,
    castsBy: 'chosen',
    tags: ['tiefling'],
  };
}

/** How an orc rushes on, so many times between two rests. */
function rushes(skill: number): SmallAction {
  return {
    kind: 'move',
    name: 'Adrenaline Rush',
    text: 'It dashes as a bonus action, as often between two rests as its proficiency bonus, and gains as many temporary hit points as that bonus.',
    move: 1,
    gives: { tempHp: String(skill) },
    perDay: skill,
    shortRest: 'all',
  };
}

/** The peoples of the newer rules, one to each lineage, legacy or ancestry one of a people chooses with it. */
export const PEOPLES_NEWER = {
  human: {
    sizes: EITHER_SIZE,
    practice: { chosen: [{ id: 'skillful', from: 1, many: 1, first: ['perception'] }] },
    features: [
      HEROIC,
      has('Skillful', 'Proficient in one skill it chose. Already counted in.'),
      has('Versatile', 'It has one more feat of those a past comes with, which it chose.'),
    ],
    isVersatile: true,
    tags: ['human'],
  },
  dwarf: {
    senses: { darkvision: 120 },
    resists: () => ['poison'],
    features: [
      has(
        'Dwarven Resilience',
        'Resistance to poison damage, and advantage on saving throws against being poisoned.',
        'dwarvenResilience'
      ),
      TOUGH,
      has(
        'Stonecunning',
        'As a bonus action on stone, it feels what moves within 60 feet for 10 minutes, as often between two long rests as its proficiency bonus.'
      ),
    ],
    tough: 1,
    tags: ['dwarf'],
    deeds: ({ skill }) => ({ bonus: [feelsStone(skill)] }),
  },
  drow: elf(
    'Of the drow: it sees 120 feet in the dark, it knows Dancing Lights, and from levels 3 and 5 it casts Faerie Fire and Darkness once between two long rests without a slot.',
    {
      senses: { darkvision: 120 },
      spells: legacyOf(['dancing-lights'], { spell: 'faerie-fire' }, { spell: 'darkness' }),
    }
  ),
  'high-elf': elf(
    'Knows Prestidigitation. From level 3 it casts Detect Magic, and from level 5 Misty Step, once each between two long rests without a slot. It can change that cantrip for another of the wizard list as it finishes a long rest.',
    {
      senses: { darkvision: 60 },
      spells: legacyOf(['prestidigitation'], { spell: 'detect-magic' }, { spell: 'misty-step' }),
      traded: [{ gone: 'prestidigitation', list: 'wizard' }],
    }
  ),
  'wood-elf': elf(
    'Of the wood elves: its speed is 35 feet, it knows Druidcraft, and from levels 3 and 5 it casts Longstrider and Pass without Trace once between two long rests without a slot.',
    {
      walk: 35,
      senses: { darkvision: 60 },
      spells: legacyOf(['druidcraft'], { spell: 'longstrider' }, { spell: 'pass-without-trace' }),
    }
  ),
  halfling: {
    sizes: ['small'],
    features: [BRAVE, NIMBLE, luckOf('Luck'), QUIET],
    tags: ['halfling'],
  },
  'forest-gnome': gnome(
    'Of the forest gnomes: it knows Minor Illusion, and casts Speak with Animals without a slot as often between two long rests as its proficiency bonus.',
    (level) => [
      { spell: 'minor-illusion' },
      { spell: 'speak-with-animals', isFree: true, freeTimes: byProficiency(level) },
    ]
  ),
  'rock-gnome': gnome(
    'Of the rock gnomes: it knows Mending and Prestidigitation, and by casting Prestidigitation for 10 minutes it makes a tiny clockwork device that does one thing that spell does whenever it is touched. It has no more than three of them at a time, and each falls apart after 8 hours.',
    () => [{ spell: 'mending' }, { spell: 'prestidigitation' }],
    'tinkers'
  ),
  dragonborn: {
    senses: { darkvision: 60 },
    resists: (picks) => [dragonOf(picks, ANCESTRY).breathes],
    features: [OF_DRAGONS, FLIES_AS_DRAGONS],
    choices: [dragonChoice(ANCESTRY, '5.2.1')],
    tags: ['dragonborn'],
    deeds: deedsOfDragonsNewer,
  },
  ...(Object.fromEntries(GIANTS.map((giant) => [`goliath-${giant}`, goliathOf(giant)])) as Record<
    `goliath-${(typeof GIANTS)[number]}`,
    People
  >),
  orc: {
    senses: { darkvision: 120 },
    features: [
      has(
        'Adrenaline Rush',
        'As a bonus action it dashes and gains as many temporary hit points as its proficiency bonus, as often between two rests as that bonus.'
      ),
      ENDURES,
    ],
    tags: ['orc'],
    deeds: ({ skill }) => ({ bonus: [rushes(skill)] }),
  },
  'tiefling-abyssal': tiefling(
    'poison',
    'Of the abyss: it has resistance to poison damage, it knows Poison Spray, and from levels 3 and 5 it casts Ray of Sickness and Hold Person once between two long rests without a slot.',
    legacyOf(['poison-spray', 'thaumaturgy'], { spell: 'ray-of-sickness' }, { spell: 'hold-person' })
  ),
  'tiefling-chthonic': tiefling(
    'necrotic',
    'Of the underworld: it has resistance to necrotic damage, it knows Chill Touch, and from levels 3 and 5 it casts False Life and Ray of Enfeeblement once between two long rests without a slot.',
    legacyOf(['chill-touch', 'thaumaturgy'], { spell: 'false-life' }, { spell: 'ray-of-enfeeblement' })
  ),
  'tiefling-infernal': tiefling(
    'fire',
    'Of the infernal: it has resistance to fire damage, it knows Fire Bolt, and from levels 3 and 5 it casts Hellish Rebuke and Darkness once between two long rests without a slot.',
    legacyOf(['fire-bolt', 'thaumaturgy'], { spell: 'hellish-rebuke' }, { spell: 'darkness' })
  ),
} as const satisfies Readonly<Record<string, People>>;
