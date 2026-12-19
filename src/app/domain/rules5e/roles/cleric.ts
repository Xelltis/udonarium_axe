import {
  CHA,
  CON,
  has,
  INT,
  type Made,
  type Numbers,
  plus,
  type RoleSheet,
  stepsAt,
  STR,
  until,
  weapon,
  WIS,
} from '@axe/domain/rules5e/adventurer-kit';
import { ARMOURED, IN_CHAIN, SHIELD_TRAINED } from '@axe/domain/rules5e/gear-kit';
import { TOUGH } from '@axe/domain/rules5e/roles/shared-features';
import { castingOf } from '@axe/domain/rules5e/roles/spells-action';
import type { CreatureAction, SaveAction, SmallAction } from '@axe/domain/rules5e/rules-data';
import { CLANKING } from '@axe/domain/rules5e/rules-data';

const HEALS_WELL =
  'A spell cast with a slot that restores hit points restores 2 more, and as many again as the level of the slot.';
const HEALER =
  'When it casts a spell with a slot that restores hit points to somebody else, it regains 2 + the level of the slot. Ruled by hand.';
const SUPREME = 'The dice of a spell it casts to restore hit points always come up as high as they can.';
const INTERVENTION =
  'Once between two long rests it can call on its god to cast for it any cleric spell of level 5 or lower that takes an action, without a slot. Ruled by hand.';

/** The undead a cleric of the older edition destroys as it turns them, by the levels it does so from. */
const DESTROYS: readonly (readonly [from: number, to: number, challenge: string])[] = [
  [5, 7, '1/2'],
  [8, 10, '1'],
  [11, 13, '2'],
  [14, 16, '3'],
  [17, 20, '4'],
];

export const CLERIC: RoleSheet = {
  name: 'Cleric',
  die: 8,
  saves: [WIS, CHA],
  main: [WIS, CON, STR, CHA],
  born: {
    '5.2.1': {
      origin: 'Dwarf Acolyte',
      scores: [13, 12, 14, 8, 17, 11],
      grows: [0, 0, 0, 0, 1, 1],
      shape: { senses: { darkvision: 120 }, resists: ['poison'] },
      tough: 1,
      initiate: 'cleric',
    },
    '5.1': {
      origin: 'Hill Dwarf Acolyte',
      scores: [14, 10, 15, 8, 16, 12],
      grows: [0, 0, 0, 0, 2, 0],
      shape: { speed: { walk: 25 }, senses: { darkvision: 60 }, resists: ['poison'] },
      tough: 1,
    },
  },
  features: {
    '5.2.1': [
      has(
        'Dwarven Resilience',
        'Resistance to poison damage, and advantage on saving throws against being poisoned.',
        'dwarvenResilience'
      ),
      TOUGH,
      has(
        'Stonecunning',
        'As a bonus action on stone, it feels what moves within 60 feet for 10 minutes, as often between two long rests as its proficiency bonus. Ruled by hand.'
      ),
      has('Divine Order: Protector', 'Trained with martial weapons and heavy armor. Already counted in.'),
      has(
        'Magic Initiate',
        'Knows two cleric cantrips more, and casts one level 1 cleric spell once between two long rests without a slot.'
      ),
      has('Disciple of Life', HEALS_WELL, 'discipleOfLife', 3),
      has(
        'Sear Undead',
        'Undead that fail their saving throw against Turn Undead take as many d8 of radiant damage as its wisdom modifier, and stay turned.',
        undefined,
        5
      ),
      has('Blessed Healer', HEALER, undefined, 6),
      until(
        has(
          'Blessed Strikes',
          'Once on each of its turns, a creature it hits with a weapon or with the attack of a cantrip takes 1d8 radiant damage more. Cantrips that ask a saving throw are ruled by hand.',
          'divineStrike',
          7,
          { dice: '1d8' }
        ),
        13
      ),
      has('Divine Intervention', INTERVENTION, undefined, 10),
      has(
        'Improved Blessed Strikes',
        'Once on each of its turns, a creature it hits with a weapon or with the attack of a cantrip takes 2d8 radiant damage more. Cantrips that ask a saving throw are ruled by hand.',
        'divineStrike',
        14,
        { dice: '2d8' }
      ),
      has('Supreme Healing', SUPREME, 'supremeHealing', 17),
      has(
        'Greater Divine Intervention',
        'Its Divine Intervention can cast Wish, after which it cannot call on it again for 2d4 long rests. Ruled by hand.',
        undefined,
        20
      ),
    ],
    '5.1': [
      has(
        'Dwarven Resilience',
        'Resistance to poison damage, and advantage on saving throws against poison.',
        'dwarvenResilience'
      ),
      TOUGH,
      has(
        'Stonecunning',
        'Twice its proficiency bonus for history checks about the origin of stonework. Ruled by hand.'
      ),
      has('Disciple of Life', HEALS_WELL, 'discipleOfLife'),
      ...DESTROYS.map(([from, to, challenge]) =>
        until(
          has(
            'Destroy Undead',
            `Undead of challenge ${challenge} or less that fail their saving throw against Turn Undead are destroyed.`,
            undefined,
            from
          ),
          to
        )
      ),
      has('Blessed Healer', HEALER, undefined, 6),
      until(
        has(
          'Divine Strike',
          'Once on each of its turns, a creature it hits with a weapon takes 1d8 radiant damage more.',
          'divineStrike',
          8,
          { dice: '1d8' }
        ),
        13
      ),
      has('Divine Intervention', INTERVENTION, undefined, 10),
      has(
        'Divine Strike',
        'Once on each of its turns, a creature it hits with a weapon takes 2d8 radiant damage more.',
        'divineStrike',
        14,
        { dice: '2d8' }
      ),
      has('Supreme Healing', SUPREME, 'supremeHealing', 17),
    ],
  },
  casting: {
    role: 'cleric',
    ability: WIS,
    given: (level, edition) =>
      (edition === '5.2.1' ? LIFE : LIFE_OLDER)
        .filter(([, from]) => level >= from)
        .map(([spell]) => ({ spell, level: 0, isExtra: true })),
  },
  make: cleric,
};

/** The spells of the domain of life, always ready from a level on. */
const LIFE: readonly (readonly [spell: string, from: number])[] = [
  ['aid', 3],
  ['bless', 3],
  ['cure-wounds', 3],
  ['lesser-restoration', 3],
  ['mass-healing-word', 5],
  ['revivify', 5],
  ['aura-of-life', 7],
  ['death-ward', 7],
  ['greater-restoration', 9],
  ['mass-cure-wounds', 9],
];
const LIFE_OLDER: readonly (readonly [spell: string, from: number])[] = [
  ['bless', 1],
  ['cure-wounds', 1],
  ['lesser-restoration', 3],
  ['spiritual-weapon', 3],
  ['beacon-of-hope', 5],
  ['revivify', 5],
  ['death-ward', 7],
  ['guardian-of-faith', 7],
  ['mass-cure-wounds', 9],
  ['raise-dead', 9],
];

function cleric(numbers: Numbers): Made {
  const { level, edition, mod, skill } = numbers;
  return {
    ac: 18,
    tags: ['shield', SHIELD_TRAINED, ARMOURED, CLANKING, IN_CHAIN],
    skills: {
      insight: mod[WIS] + skill,
      medicine: mod[WIS] + skill,
      persuasion: mod[CHA] + skill,
      religion: mod[INT] + skill,
    },
    actions: [
      weapon('Warhammer', ['1d8', 'bludgeoning'], { mod: mod[STR], skill, by: 'str' }, { reach: 5 }),
      castingOf(numbers, WIS),
      ...(level >= 2 ? channelled(numbers, edition === '5.2.1') : []),
    ],
  };
}

/** What a cleric channels the power of its god into, all of it out of one store. */
function channelled({ level, mod, skill }: Numbers, newer: boolean): CreatureAction[] {
  const store = {
    pool: 'Channel Divinity',
    perDay: (newer ? 2 : 1) + stepsAt(level, [6, 18]),
    shortRest: newer ? ('one' as const) : ('all' as const),
  };
  const dc = 8 + skill + mod[WIS];
  const spark = `1d8${plus(mod[WIS])}`;
  const destroys = DESTROYS.find(([from, to]) => level >= from && level <= to)?.[2];
  const turn: SaveAction = {
    kind: 'save',
    name: 'Turn Undead',
    text: 'Undead that fail their saving throw do nothing but flee for a minute, or until they are hurt.',
    save: 'wis',
    dc,
    area: { shape: 'emanation', size: 30 },
    only: ['undead'],
    fail: {
      ...(level >= 5 && newer ? { damage: [{ dice: `${Math.max(1, mod[WIS])}d8`, type: 'radiant' }] } : {}),
      ...(!newer && destroys ? { killsOfChallenge: destroys === '1/2' ? 0.5 : Number(destroys) } : {}),
      conditions: [
        { is: 'frightened', until: 'hurt' },
        { is: 'incapacitated', until: 'hurt' },
      ],
    },
    ...store,
  };
  const sparks: CreatureAction[] = [
    {
      kind: 'heal',
      name: 'Divine Spark (Healing)',
      text: 'It gives back hit points to somebody else within 30 feet.',
      dice: spark,
      range: 30,
      on: 'others',
      ...store,
    },
    {
      kind: 'save',
      name: 'Divine Spark (Harm)',
      text: 'It hurts somebody within 30 feet, by half as much on a saving throw made.',
      save: 'con',
      dc,
      range: 30,
      half: true,
      fail: { damage: [{ dice: spark, type: ['radiant', 'necrotic'] }] },
      ...store,
    },
  ];
  const preserve: SmallAction = {
    kind: 'heal',
    name: 'Preserve Life',
    text: 'It shares out so many hit points among those within 30 feet, and brings nobody past half of all they have.',
    dice: `${5 * level}`,
    range: 30,
    upToHalf: true,
    shared: true,
    ...store,
  };
  return [turn, ...(newer ? sparks : []), ...(level >= (newer ? 3 : 2) ? [preserve] : [])];
}
