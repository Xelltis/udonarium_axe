import {
  CON,
  DEX,
  has,
  INT,
  type Made,
  type Numbers,
  type RoleSheet,
  SLOW,
  stepsAt,
  STR,
  VEX,
  weapon,
  WIS,
} from '@axe/domain/rules5e/adventurer-kit';
import { ARMOURED, IN_STUDDED } from '@axe/domain/rules5e/gear-kit';
import { ACTS_EARLY, DODGES, EXTRA_ATTACK_TEXT, FEY, TRANCE_NEWER } from '@axe/domain/rules5e/roles/shared-features';
import { castingOf } from '@axe/domain/rules5e/roles/spells-action';
import type { CreatureAction, SmallAction } from '@axe/domain/rules5e/rules-data';

const ARCHER = has('Archery', '+2 to attack rolls with ranged weapons. Already counted in.', undefined, 2);
const KEEN = has('Keen Senses', 'Proficient in perception. Already counted in.');
const SLAYER = has(
  'Colossus Slayer',
  'Once on each of its turns, a creature it hits with a weapon that is below its hit point maximum takes 1d8 damage more.',
  'oncePerTurnBlow',
  3,
  { hit: { damage: [{ dice: '1d8', type: 'same', when: 'hurt' }] } }
);
const HORDE = has(
  'Escape the Horde',
  'Opportunity attacks against it are made with disadvantage. Ruled by hand.',
  undefined,
  7
);
const FERAL = (text: string) => has('Feral Senses', text, undefined, 18);
const FOE_SLAYER = (text: string) => has('Foe Slayer', text, undefined, 20);

export const RANGER: RoleSheet = {
  name: 'Ranger',
  die: 10,
  saves: [STR, DEX],
  main: [DEX, WIS, CON, STR],
  born: {
    '5.2.1': {
      origin: 'Wood Elf Criminal',
      scores: [12, 17, 14, 10, 14, 8],
      grows: [0, 1, 0, 0, 1, 0],
      shape: { senses: { darkvision: 60 } },
      isAlert: true,
      spells: (level) => [
        { spell: 'druidcraft' },
        ...(level >= 3 ? [{ spell: 'longstrider', isFree: true }] : []),
        ...(level >= 5 ? [{ spell: 'pass-without-trace', isFree: true }] : []),
      ],
    },
    '5.1': {
      origin: 'High Elf',
      scores: [12, 17, 13, 11, 14, 8],
      grows: [0, 1, 0, 0, 1, 0],
      shape: { senses: { darkvision: 60 } },
      cantripOf: 'wizard',
    },
  },
  features: {
    '5.2.1': [
      FEY,
      TRANCE_NEWER,
      KEEN,
      has(
        'Elven Lineage',
        'Of the wood elves: its speed is 35 feet, it knows Druidcraft, and from levels 3 and 5 it casts Longstrider and Pass without Trace once between two long rests without a slot.'
      ),
      ACTS_EARLY,
      has(
        'Favored Enemy',
        "It always has Hunter's Mark ready, and casts it without a slot twice between two long rests, and once more from each of levels 5, 9, 13 and 17."
      ),
      has(
        'Weapon Mastery',
        'One hit with its longbow is 10 feet slower until the start of the next turn of the ranger. One hit with its shortsword gives it advantage on its next attack against that creature before the end of its next turn.'
      ),
      has(
        'Deft Explorer',
        'Twice its proficiency bonus for perception, already counted in, and two languages more.',
        undefined,
        2
      ),
      ARCHER,
      has(
        "Hunter's Lore",
        "It knows what the creature under its Hunter's Mark is immune, resistant and vulnerable to. Ruled by hand.",
        undefined,
        3
      ),
      SLAYER,
      has('Roving', 'Its speed is 10 feet more, and it climbs and swims as fast. Already counted in.', undefined, 6),
      HORDE,
      has('Expertise', 'Twice its proficiency bonus for stealth and survival, already counted in.', undefined, 9),
      has(
        "Superior Hunter's Prey",
        "Once on each of its turns, as it deals the damage of its Hunter's Mark, it can deal it to another creature within 30 feet of the first as well. Ruled by hand.",
        undefined,
        11
      ),
      has(
        'Relentless Hunter',
        "Taking damage does not break its concentration on Hunter's Mark. Ruled by hand.",
        undefined,
        13
      ),
      has(
        "Superior Hunter's Defense",
        'When it takes damage it can use its reaction to have resistance to that kind of damage until the end of the turn. Ruled by hand.',
        undefined,
        15
      ),
      has(
        'Precise Hunter',
        "Advantage on attack rolls against the creature under its Hunter's Mark. Ruled by hand.",
        undefined,
        17
      ),
      FERAL('It has blindsight out to 30 feet. Already counted in.'),
      FOE_SLAYER("The die of its Hunter's Mark is a d10. Ruled by hand."),
    ],
    '5.1': [
      FEY,
      has(
        'Trance',
        'Does not sleep, and no magic puts it to sleep. 4 hours of trance are a night of sleep to it, which is ruled by hand.'
      ),
      KEEN,
      has(
        'Favored Enemy',
        'Advantage on survival checks to track one kind of creature, and on intelligence checks to recall what is known of it. Ruled by hand.'
      ),
      has(
        'Natural Explorer',
        'In one kind of land it travels fast and unhindered, cannot be lost, and finds twice the food. Ruled by hand.'
      ),
      ARCHER,
      SLAYER,
      has(
        'Primeval Awareness',
        'It can spend a spell slot to know whether aberrations, celestials, dragons, elementals, fey, fiends or undead are within a mile. Ruled by hand.',
        undefined,
        3
      ),
      HORDE,
      has(
        "Land's Stride",
        'Rough ground that is not magic costs it no more movement, and it has advantage on saving throws against plants made to hinder by magic. Ruled by hand.',
        undefined,
        8
      ),
      has(
        'Hide in Plain Sight',
        'It can spend a minute making camouflage for +10 to stealth checks while it stays still. Ruled by hand.',
        undefined,
        10
      ),
      has(
        'Volley',
        'As an action it can make a ranged attack against every creature within 10 feet of a point in range of its weapon. Ruled by hand.',
        undefined,
        11
      ),
      { ...DODGES, from: 15 },
      FERAL(
        'It has no disadvantage on attacks against creatures it cannot see, and knows where invisible creatures within 30 feet are. Ruled by hand.'
      ),
      FOE_SLAYER(
        'Once on each of its turns it can add its wisdom modifier to the attack roll or the damage roll of an attack against one of its favored enemies. Ruled by hand.'
      ),
    ],
  },
  casting: {
    role: 'ranger',
    ability: WIS,
    given: (level, edition) =>
      edition === '5.2.1'
        ? [
            {
              spell: 'hunters-mark',
              level: 0,
              isExtra: true,
              isFree: true,
              freeTimes: 2 + stepsAt(level, [5, 9, 13, 17]),
            },
          ]
        : [],
  },
  make: ranger,
};

function ranger(numbers: Numbers): Made {
  const { level, edition, mod, skill, slots } = numbers;
  const newer = edition === '5.2.1';
  const deft = { mod: mod[DEX], skill, by: 'dex' as const };
  const aimed = level >= 2 ? { bonus: mod[DEX] + skill + 2 } : {};
  const bow = weapon(
    'Longbow',
    ['1d8', 'piercing'],
    deft,
    { range: [150, 600] },
    { ...aimed, ...(newer ? { effect: SLOW } : {}) }
  );
  const sword = weapon('Shortsword', ['1d6', 'piercing'], deft, { reach: 5 }, newer ? { effect: VEX } : {});
  const twice: CreatureAction = {
    kind: 'multi',
    name: 'Extra Attack',
    text: EXTRA_ATTACK_TEXT,
    steps: [{ times: 2, of: [bow.name, sword.name] }],
  };
  const often = { perDay: Math.max(1, mod[WIS]) };
  const tireless: SmallAction = {
    kind: 'gives',
    name: 'Tireless',
    text: 'As an action it gains 1d8 + its wisdom modifier temporary hit points, as often between two long rests as its wisdom modifier.',
    gives: { tempHp: `1d8+${Math.max(1, mod[WIS])}` },
    lasts: 600,
    ...often,
  };
  const veil: SmallAction = {
    kind: 'gives',
    name: "Nature's Veil",
    text: 'As a bonus action it is invisible until the end of its next turn, as often between two long rests as its wisdom modifier.',
    gives: { conditions: ['invisible'], until: 'sourceEnd' },
    ...often,
  };
  const vanish: SmallAction = { kind: 'hide', name: 'Vanish', text: 'It hides as a bonus action.' };
  const sharp = (more: boolean): number => skill * (more ? 2 : 1);
  const bonus = [...(newer && level >= 14 ? [veil] : []), ...(!newer && level >= 14 ? [vanish] : [])];
  return {
    ac: (level >= 3 ? 12 : 11) + mod[DEX],
    tags: [ARMOURED, 'elf', ...(level >= 3 ? [IN_STUDDED] : [])],
    speed: newer ? { walk: level >= 6 ? 45 : 35, ...(level >= 6 ? { climb: 45, swim: 45 } : {}) } : { walk: 30 },
    ...(newer && level >= 18 ? { senses: { blindsight: 30 } } : {}),
    skills: {
      athletics: mod[STR] + skill,
      nature: mod[INT] + skill,
      perception: mod[WIS] + sharp(newer && level >= 2),
      stealth: mod[DEX] + sharp(newer && level >= 9),
      survival: mod[WIS] + sharp(newer && level >= 9),
      ...(newer ? { 'sleight-of-hand': mod[DEX] + skill } : {}),
    },
    actions: [
      ...(level >= 5 ? [twice] : []),
      bow,
      sword,
      ...(Object.keys(slots).length > 0 ? [castingOf(numbers, WIS)] : []),
      ...(newer && level >= 10 ? [tireless] : []),
    ],
    ...(bonus.length > 0 ? { bonus } : {}),
  };
}
