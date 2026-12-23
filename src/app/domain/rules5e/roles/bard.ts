import {
  CHA,
  CON,
  DEX,
  type Feature,
  has,
  INT,
  type Made,
  type Numbers,
  type RoleSheet,
  stepsAt,
  STR,
  until,
  WIS,
} from '@axe/domain/rules5e/adventurer-kit';
import { armedWith } from '@axe/domain/rules5e/arming';
import { ARMOURED, IN_STUDDED } from '@axe/domain/rules5e/gear-kit';
import { armsChoices, kitOf, trainedOf } from '@axe/domain/rules5e/kits';
import { skillsOf } from '@axe/domain/rules5e/proficiencies';
import { expertFrom } from '@axe/domain/rules5e/roles/shared-features';
import { castingOf } from '@axe/domain/rules5e/roles/spells-action';
import type { CreatureTrait, Mending, RulesEdition, SmallAction } from '@axe/domain/rules5e/rules-data';

/** What a bard adds to the checks it is not proficient in by an edition: by the later rules those made with a skill. */
const JACK: Readonly<Record<RulesEdition, Feature>> = {
  '5.2.1': has(
    'Jack of All Trades',
    'Adds half its proficiency bonus, rounded down, to ability checks made with a skill it is not proficient in.',
    undefined,
    2,
    { halfSkill: { round: 'down', onlySkills: true } }
  ),
  '5.1': has(
    'Jack of All Trades',
    'Adds half its proficiency bonus, rounded down, to ability checks it is not proficient in, initiative among them.',
    undefined,
    2,
    { halfSkill: { round: 'down' } }
  ),
};
const LEARNED = has('Bonus Proficiencies', 'Proficient in three skills more. Already counted in.', undefined, 3);
/** What a bard takes off the roll of a foe, by its reaction and the die of its inspiration. */
const CUTTING: Readonly<Record<RulesEdition, Feature>> = {
  '5.2.1': has(
    'Cutting Words',
    'When a creature it can see within 60 feet succeeds at an attack roll or an ability check, or rolls damage, it can use its reaction and one use of Bardic Inspiration to take the die of it off that roll.',
    undefined,
    3,
    { scale: (level) => cutting(level, {}) }
  ),
  '5.1': has(
    'Cutting Words',
    'When a creature it can see within 60 feet that can hear it makes an attack roll, an ability check or a damage roll, it can use its reaction and one use of Bardic Inspiration to take the die of it off that roll, before it is told whether that comes off. It does nothing to one that cannot be charmed.',
    undefined,
    3,
    { scale: (level) => cutting(level, { untold: true, heard: true }) }
  ),
};
const SECRETS = 'The spells it learns at this level may be of any list. Already counted in.';

/** What the inspiration of a bard goes by, which more than one thing it does is counted off. */
const INSPIRING = 'Bardic Inspiration';

/** What a bard's performance against charms goes by, by the older rules. */
const COUNTERCHARM = 'Countercharm';

/** The die of a bard's inspiration, by its level. */
function inspiringDie(level: number): string {
  return `1d${6 + 2 * stepsAt(level, [5, 10, 15])}`;
}

/** What a bard does about the rolls of those against it, as an edition has it. */
function cutting(level: number, how: Pick<Mending, 'untold' | 'heard'>): Partial<CreatureTrait> {
  const mending: Mending = {
    tests: ['attack', 'check'],
    harm: true,
    how: 'takes',
    dice: inspiringDie(level),
    whose: 'foes',
    feet: 60,
    sees: true,
    reaction: true,
    ...how,
  };
  return { pool: INSPIRING, mends: [mending] };
}

/** What a bard adds the die of its own inspiration to. */
function peerless(level: number, how: Pick<Mending, 'tests' | 'keeps' | 'untold'>): Partial<CreatureTrait> {
  return { pool: INSPIRING, mends: [{ how: 'add', dice: inspiringDie(level), ...how }] };
}

export const BARD: RoleSheet = {
  name: 'Bard',
  die: 8,
  saves: [DEX, CHA],
  main: [CHA, DEX, CON, WIS],
  born: {
    '5.2.1': {
      people: 'human',
      past: 'acolyte',
      spread: [CHA, DEX, CON, WIS, INT, STR],
      feat: 'alert',
      firsts: { skillful: ['perception'] },
    },
    '5.1': {
      people: 'half-elf',
      past: 'own',
      spread: [CHA, DEX, CON, WIS, INT, STR],
      firsts: { versatility: ['insight', 'perception'], 'past-skills': ['deception', 'acrobatics'] },
    },
  },
  choices: armsChoices('Bard'),
  features: {
    '5.2.1': [
      JACK['5.2.1'],
      expertFrom(2),
      LEARNED,
      CUTTING['5.2.1'],
      has(
        'Font of Inspiration',
        'It gets back all its uses of Bardic Inspiration at a short rest as well, already counted in. It can also spend a spell slot, which takes no action, to get one use back.',
        undefined,
        5
      ),
      has(
        'Magical Discoveries',
        'It has two spells of the cleric, druid or wizard list always ready. Already counted in.',
        undefined,
        6
      ),
      has(
        'Countercharm',
        'When it or a creature within 30 feet fails a saving throw against being charmed or frightened, it can use its reaction to have the save rolled again with advantage.',
        undefined,
        7,
        {
          mends: [
            {
              tests: ['save'],
              how: 'again',
              better: true,
              whose: 'friends',
              feet: 30,
              brings: ['charmed', 'frightened'],
              reaction: true,
            },
          ],
        }
      ),
      has(
        'Magical Secrets',
        'The spells it readies may be of the cleric, druid and wizard lists as well as its own. Already counted in.',
        undefined,
        10
      ),
      has(
        'Peerless Skill',
        'When it fails an ability check or an attack roll, it can roll the die of Bardic Inspiration and add it to the d20, which spends one use of it only where that turns the failure into a success.',
        undefined,
        14,
        { scale: (level) => peerless(level, { tests: ['attack', 'check'], keeps: true }) }
      ),
      has(
        'Superior Inspiration',
        'When it rolls initiative it gets back uses of Bardic Inspiration until it has two.',
        undefined,
        18,
        { onInitiative: { pool: INSPIRING, upTo: 2 } }
      ),
      has(
        'Words of Creation',
        'It always has Power Word Heal and Power Word Kill ready, and casts either on two creatures within 10 feet of each other. Already counted in.',
        undefined,
        20
      ),
    ],
    '5.1': [
      JACK['5.1'],
      until(
        has(
          'Song of Rest',
          'Those who hear it play at a short rest and spend hit dice regain 1d6 hit points more.',
          'songOfRest',
          2,
          { dice: '1d6' }
        ),
        8
      ),
      has(
        'Song of Rest',
        'Those who hear it play at a short rest and spend hit dice regain 1d8 hit points more, 1d10 from level 13 and 1d12 from level 17.',
        'songOfRest',
        9,
        { scale: (level) => ({ dice: `1d${8 + 2 * stepsAt(level, [13, 17])}` }) }
      ),
      expertFrom(3),
      LEARNED,
      CUTTING['5.1'],
      has(
        'Font of Inspiration',
        'It gets back all its uses of Bardic Inspiration at a short rest as well. Already counted in.',
        undefined,
        5
      ),
      has(
        'Countercharm',
        'As an action it starts a performance that lasts until the end of its next turn, and gives it and friends within 30 feet that can hear it advantage on saving throws against being charmed or frightened. It ends early where the bard is incapacitated or cannot speak, or as the bard likes.',
        undefined,
        6
      ),
      has('Additional Magical Secrets', SECRETS, undefined, 6),
      has('Magical Secrets', SECRETS, undefined, 10),
      has(
        'Peerless Skill',
        'When it makes an ability check, it can spend one use of Bardic Inspiration to add the die of it to the check, before it is told whether that comes off.',
        undefined,
        14,
        { scale: (level) => peerless(level, { tests: ['check'], untold: true }) }
      ),
      has(
        'Superior Inspiration',
        'When it rolls initiative with no use of Bardic Inspiration left, it gets one back.',
        undefined,
        20,
        { onInitiative: { pool: INSPIRING, upTo: 1 } }
      ),
    ],
  },
  casting: {
    role: 'bard',
    ability: CHA,
    given: (level, edition) =>
      edition === '5.2.1' && level >= 20
        ? ['power-word-heal', 'power-word-kill'].map((spell) => ({
            spell,
            level: 0,
            isExtra: true,
            as: { targets: 2, within: 10 },
          }))
        : [],
    listsAt: (level, edition) => (edition === '5.2.1' && level >= 10 ? ['cleric', 'druid', 'wizard'] : []),
    secretsAt: (edition) => (edition === '5.1' ? { 10: 2, 14: 2, 18: 2 } : undefined),
    extraAt: (edition) =>
      edition === '5.2.1'
        ? { 6: { sort: 'discovery', count: 2, lists: ['cleric', 'druid', 'wizard'], isTraded: true } }
        : { 6: { sort: 'secret-more', count: 2 } },
  },
  make: bard,
};

function bard(numbers: Numbers): Made {
  const { level, edition, mod } = numbers;
  const newer = edition === '5.2.1';
  const armed = armedWith(numbers, { trained: trainedOf('Bard', numbers), pack: kitOf('Bard', numbers) });
  const inspire: SmallAction = {
    kind: 'gives',
    name: INSPIRING,
    text: newer
      ? 'As a bonus action it inspires somebody else within 60 feet that can see or hear it, who once within the next hour can add the die of it to an attack roll, an ability check or a saving throw that failed.'
      : 'As a bonus action it inspires somebody else within 60 feet that can hear it, who once within the next 10 minutes can add the die of it to an attack roll, an ability check or a saving throw, before it is told whether that comes off.',
    range: 60,
    on: 'others',
    heeds: newer ? 'seeOrHear' : 'hear',
    perDay: Math.max(1, mod[CHA]),
    ...(level >= 5 ? { shortRest: 'all' as const } : {}),
    lasts: newer ? 600 : 100,
    gives: { aid: inspiringDie(level) },
  };
  const font: SmallAction = {
    kind: 'trade',
    name: 'Font of Inspiration',
    text: 'It spends a spell slot to get back one use of Bardic Inspiration, which takes no action.',
    free: true,
    trades: [{ pay: 'slot', gain: { pool: INSPIRING } }],
  };
  const performance: SmallAction = {
    kind: 'gives',
    name: COUNTERCHARM,
    text: 'It performs until the end of its next turn: it and friends within 30 feet that can hear it have advantage on saving throws against being charmed or frightened.',
    on: 'self',
    gives: {
      savesWellAgainst: ['charmed', 'frightened'],
      lends: { feet: 30, hears: true },
      until: 'sourceEnd',
      whileUp: true,
      voiced: true,
    },
  };
  const falls: SmallAction = {
    kind: 'ends',
    name: 'End Countercharm',
    text: 'It ends its performance, which takes no action.',
    ends: [COUNTERCHARM],
    free: true,
  };
  const performs = !newer && level >= 6;
  return {
    ac: (level >= 3 ? 12 : 11) + mod[DEX],
    tags: [ARMOURED, ...(level >= 3 ? [IN_STUDDED] : [])],
    skills: skillsOf(numbers),
    arms: armed.arms,
    actions: [...armed.blows, castingOf(numbers, CHA), ...(performs ? [performance] : [])],
    bonus: [inspire, ...(newer && level >= 5 ? [font] : []), ...(performs ? [falls] : []), ...armed.other],
  };
}
