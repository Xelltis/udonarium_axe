import {
  CHA,
  CON,
  DEX,
  has,
  INT,
  type Made,
  type Numbers,
  type RoleSheet,
  stepsAt,
  until,
  weapon,
  WIS,
} from '@axe/domain/rules5e/adventurer-kit';
import { ARMOURED, IN_STUDDED } from '@axe/domain/rules5e/gear-kit';
import { ACTS_EARLY, FEY, HEROIC } from '@axe/domain/rules5e/roles/shared-features';
import { castingOf } from '@axe/domain/rules5e/roles/spells-action';
import type { SmallAction } from '@axe/domain/rules5e/rules-data';

const JACK = has(
  'Jack of All Trades',
  'Adds half its proficiency bonus, rounded down, to ability checks it is not proficient in. Ruled by hand.',
  undefined,
  2
);
const EXPERT = has(
  'Expertise',
  'Twice its proficiency bonus for persuasion and performance, already counted in.',
  undefined,
  2
);
const CUTTING = has(
  'Cutting Words',
  'When a creature within 60 feet makes an attack roll, an ability check or a damage roll, it can use its reaction and one use of Bardic Inspiration to take the die of it off that roll. Ruled by hand.',
  undefined,
  3
);
const FONT = has(
  'Font of Inspiration',
  'It gets back all its uses of Bardic Inspiration at a short rest as well. Already counted in.',
  undefined,
  5
);
const PEERLESS = has(
  'Peerless Skill',
  'When it makes an ability check, it can spend one use of Bardic Inspiration to add the die of it to the check. Ruled by hand.',
  undefined,
  14
);
const MAGIC_INITIATE = has(
  'Magic Initiate',
  'Knows two cleric cantrips more, and casts one level 1 cleric spell once between two long rests without a slot.'
);
const SECRETS = 'The spells it learns at this level may be of any list. Already counted in.';

/** The die of a bard's inspiration, by its level. */
function inspiringDie(level: number): number {
  return 6 + 2 * stepsAt(level, [5, 10, 15]);
}

export const BARD: RoleSheet = {
  name: 'Bard',
  die: 8,
  saves: [DEX, CHA],
  main: [CHA, DEX, CON, WIS],
  born: {
    '5.2.1': {
      origin: 'Human Acolyte',
      scores: [8, 14, 13, 10, 13, 17],
      grows: [0, 0, 1, 0, 0, 1],
      isAlert: true,
      initiate: 'cleric',
    },
    '5.1': {
      origin: 'Half-Elf',
      scores: [8, 15, 14, 10, 12, 17],
      grows: [0, 1, 0, 0, 0, 1],
      shape: { senses: { darkvision: 60 } },
    },
  },
  features: {
    '5.2.1': [
      HEROIC,
      ACTS_EARLY,
      MAGIC_INITIATE,
      JACK,
      EXPERT,
      CUTTING,
      FONT,
      has(
        'Magical Discoveries',
        'It has two spells of the cleric, druid or wizard list always ready. Already counted in.',
        undefined,
        6
      ),
      has(
        'Countercharm',
        'When it or a creature within 30 feet fails a saving throw against being charmed or frightened, it can use its reaction to have the save rolled again with advantage. Ruled by hand.',
        undefined,
        7
      ),
      has(
        'Magical Secrets',
        'The spells it readies may be of the cleric, druid and wizard lists as well as its own. Already counted in.',
        undefined,
        10
      ),
      PEERLESS,
      has(
        'Superior Inspiration',
        'When it rolls initiative it gets back uses of Bardic Inspiration until it has two. Ruled by hand.',
        undefined,
        18
      ),
      has(
        'Words of Creation',
        'It always has Power Word Heal and Power Word Kill ready. Already counted in.',
        undefined,
        20
      ),
    ],
    '5.1': [
      FEY,
      has('Skill Versatility', 'Proficient in two skills more. Already counted in.'),
      JACK,
      until(
        has(
          'Song of Rest',
          'Those who hear it play at a short rest and spend hit dice regain 1d6 hit points more. Ruled by hand.',
          undefined,
          2
        ),
        8
      ),
      has(
        'Song of Rest',
        'Those who hear it play at a short rest and spend hit dice regain 1d8 hit points more, 1d10 from level 13 and 1d12 from level 17. Ruled by hand.',
        undefined,
        9
      ),
      { ...EXPERT, from: 3 },
      CUTTING,
      FONT,
      has(
        'Countercharm',
        'As an action it starts a performance that lasts until the end of its next turn, and gives it and friends within 30 feet advantage on saving throws against being charmed or frightened. Ruled by hand.',
        undefined,
        6
      ),
      has('Additional Magical Secrets', SECRETS, undefined, 6),
      has('Magical Secrets', SECRETS, undefined, 10),
      PEERLESS,
      has(
        'Superior Inspiration',
        'When it rolls initiative with no use of Bardic Inspiration left, it gets one back. Ruled by hand.',
        undefined,
        20
      ),
    ],
  },
  casting: {
    role: 'bard',
    ability: CHA,
    given: (level, edition) =>
      edition === '5.2.1' && level >= 20
        ? ['power-word-heal', 'power-word-kill'].map((spell) => ({ spell, level: 0, isExtra: true }))
        : [],
    listsAt: (level, edition) => (edition === '5.2.1' && level >= 10 ? ['cleric', 'druid', 'wizard'] : []),
    secretsAt: (edition) => (edition === '5.1' ? { 6: 2, 10: 2, 14: 2, 18: 2 } : undefined),
    extraAt: (edition) => (edition === '5.2.1' ? { 6: { count: 2, lists: ['cleric', 'druid', 'wizard'] } } : undefined),
  },
  make: bard,
};

function bard(numbers: Numbers): Made {
  const { level, edition, mod, skill } = numbers;
  const newer = edition === '5.2.1';
  const deft = { mod: mod[DEX], skill, by: 'dex' as const };
  const dagger = weapon('Dagger', ['1d4', 'piercing'], deft, { reach: 5, range: [20, 60] });
  const blade = newer ? dagger : weapon('Rapier', ['1d8', 'piercing'], deft, { reach: 5 });
  const far = newer ? weapon('Shortbow', ['1d6', 'piercing'], deft, { range: [80, 320] }) : dagger;
  const inspire: SmallAction = {
    kind: 'gives',
    name: 'Bardic Inspiration',
    text: 'As a bonus action it inspires somebody else within 60 feet, who adds the die of it to one attack roll or saving throw. Adding it to an ability check is ruled by hand.',
    range: 60,
    on: 'others',
    perDay: Math.max(1, mod[CHA]),
    ...(level >= 5 ? { shortRest: 'all' as const } : {}),
    lasts: 100,
    gives: { rolls: `+1d${inspiringDie(level)}`, once: true },
  };
  const expert = level >= (newer ? 2 : 3) ? 2 : 1;
  return {
    ac: (level >= 3 ? 12 : 11) + mod[DEX],
    tags: [ARMOURED, ...(level >= 3 ? [IN_STUDDED] : [])],
    skills: {
      insight: mod[WIS] + skill,
      perception: mod[WIS] + skill,
      performance: mod[CHA] + skill * expert,
      persuasion: mod[CHA] + skill * expert,
      ...(newer ? { religion: mod[INT] + skill } : { deception: mod[CHA] + skill, stealth: mod[DEX] + skill }),
    },
    actions: [blade, far, castingOf(numbers, CHA)],
    bonus: [inspire],
  };
}
