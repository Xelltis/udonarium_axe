import {
  CHA,
  CON,
  DEX,
  has,
  ifPicked,
  INT,
  type Made,
  type Numbers,
  plus,
  type RoleSheet,
  stepsAt,
  STR,
  until,
  WIS,
} from '@axe/domain/rules5e/adventurer-kit';
import { armedWith } from '@axe/domain/rules5e/arming';
import { ARMOURED, IN_CHAIN, IN_SCALE, SHIELD_TRAINED } from '@axe/domain/rules5e/gear-kit';
import { askedFor } from '@axe/domain/rules5e/interventions';
import { armsChoices, kitOf, trainedOf } from '@axe/domain/rules5e/kits';
import { skillsOf } from '@axe/domain/rules5e/proficiencies';
import { TURNED, turnedText } from '@axe/domain/rules5e/roles/shared-features';
import { castingOf } from '@axe/domain/rules5e/roles/spells-action';
import type {
  CreatureAction,
  DamageRoll,
  RulesEdition,
  SaveAction,
  SmallAction,
  Spell,
  SpellsAction,
} from '@axe/domain/rules5e/rules-data';
import { CLANKING, METAL_CLAD } from '@axe/domain/rules5e/rules-data';

const HEALS_WELL: Readonly<Record<RulesEdition, string>> = {
  '5.2.1':
    'When a spell it casts with a slot restores hit points to a creature, that regains 2 + the level of the slot more on the turn the spell is cast.',
  '5.1':
    'When it uses a spell of level 1 or higher to restore hit points to a creature, that regains 2 + the level of the spell more.',
};

/** The undead a cleric of the older edition destroys as it turns them, by the levels it does so from. */
const DESTROYS: readonly (readonly [from: number, to: number, challenge: string])[] = [
  [5, 7, '1/2'],
  [8, 10, '1'],
  [11, 13, '2'],
  [14, 16, '3'],
  [17, 20, '4'],
];

/**
 * The choices of a cleric by the newer rules: its place in the order of its god, and what its god lends it to fight by.
 */
const ORDER = 'divine-order';
const STRIKES = 'blessed-strikes';

/** What a strike blessed by a god deals more: of its two kinds the one worse for whom it hits. */
function blessing(dice: string): { hit: { damage: DamageRoll[] } } {
  return { hit: { damage: [{ dice, type: ['radiant', 'necrotic'] }] } };
}

export const CLERIC: RoleSheet = {
  name: 'Cleric',
  die: 8,
  saves: [WIS, CHA],
  main: [WIS, CON, STR, CHA],
  born: {
    '5.2.1': {
      people: 'dwarf',
      past: 'acolyte',
      spread: [WIS, CON, STR, DEX, CHA, INT],
      grows: [0, 0, 0, 0, 1, 1],
    },
    '5.1': {
      people: 'hill-dwarf',
      past: 'acolyte',
      spread: [WIS, STR, CON, CHA, DEX, INT],
      grows: [0, 0, 0, 0, 2, 0],
    },
  },
  choices: [
    { id: ORDER, from: 1, edition: '5.2.1', of: ['protector', 'thaumaturge'] },
    { id: STRIKES, from: 7, edition: '5.2.1', of: ['divine-strike', 'potent-spellcasting'] },
    ...armsChoices('Cleric'),
  ],
  features: {
    '5.2.1': [
      ifPicked(
        ORDER,
        'protector',
        has('Divine Order: Protector', 'Trained with martial weapons and heavy armor. Already counted in.')
      ),
      ifPicked(
        ORDER,
        'thaumaturge',
        has(
          'Divine Order: Thaumaturge',
          'Knows one cleric cantrip more, and adds its wisdom modifier, at least 1, to its arcana and religion checks. Already counted in.'
        )
      ),
      has('Disciple of Life', HEALS_WELL['5.2.1'], 'discipleOfLife', 3),
      has(
        'Sear Undead',
        'Undead that fail their saving throw against Turn Undead take as many d8 of radiant damage as its wisdom modifier, and stay turned.',
        undefined,
        5
      ),
      has(
        'Blessed Healer',
        'When it casts a spell with a slot that restores hit points to somebody else, it regains 2 + the level of the slot.',
        undefined,
        6,
        { onCast: { by: 'healing', counts: 'slot' } }
      ),
      ifPicked(
        STRIKES,
        'divine-strike',
        until(
          has(
            'Blessed Strikes: Divine Strike',
            'Once on each of its turns, a creature it hits with a weapon takes 1d8 radiant or necrotic damage more, whichever is worse for it.',
            'divineStrike',
            7,
            blessing('1d8')
          ),
          13
        )
      ),
      ifPicked(
        STRIKES,
        'potent-spellcasting',
        has(
          'Blessed Strikes: Potent Spellcasting',
          'Adds its wisdom modifier to the damage of its cleric cantrips.',
          'potentSpellcasting',
          7,
          { with: 'cleric' }
        )
      ),
      has(
        'Divine Intervention',
        'Once between two long rests, as an action, it can call on its god to cast for it any cleric spell of level 5 or lower that is no reaction, without a slot or what the spell needs.',
        undefined,
        10
      ),
      ifPicked(
        STRIKES,
        'divine-strike',
        has(
          'Improved Blessed Strikes',
          'Once on each of its turns, a creature it hits with a weapon takes 2d8 radiant or necrotic damage more, whichever is worse for it.',
          'divineStrike',
          14,
          blessing('2d8')
        )
      ),
      ifPicked(
        STRIKES,
        'potent-spellcasting',
        has(
          'Improved Blessed Strikes',
          'When a cleric cantrip of its deals damage, it gives itself or another creature within 60 feet as many temporary hit points as twice its wisdom modifier.',
          undefined,
          14,
          { scale: (_, mod) => ({ onCast: { by: 'cantrip', of: 'cleric', tempHp: 2 * mod[WIS], within: 60 } }) }
        )
      ),
      has(
        'Supreme Healing',
        'The dice of a spell it casts or of its Channel Divinity to restore hit points always come up as high as they can.',
        'supremeHealing',
        17,
        { with: 'Channel Divinity' }
      ),
      has(
        'Greater Divine Intervention',
        'Its Divine Intervention can cast Wish, after which it cannot call on it again for 2d4 long rests.',
        undefined,
        20
      ),
    ],
    '5.1': [
      has('Disciple of Life', HEALS_WELL['5.1'], 'discipleOfLife'),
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
      has(
        'Blessed Healer',
        'When it casts a spell of level 1 or higher that restores hit points to somebody else, it regains 2 + the level of the spell.',
        undefined,
        6,
        { onCast: { by: 'healing', counts: 'spell' } }
      ),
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
      until(
        has(
          'Divine Intervention',
          'As an action it calls on its god and rolls d100: at its level or lower the god steps in, in a way the GM chooses, as with the effect of any cleric spell, and does not again for 7 days. Otherwise it can call again after a long rest.',
          undefined,
          10
        ),
        19
      ),
      has(
        'Divine Intervention',
        'As an action it calls on its god, who steps in without fail, in a way the GM chooses, as with the effect of any cleric spell, and does not again for 7 days.',
        undefined,
        20
      ),
      has(
        'Divine Strike',
        'Once on each of its turns, a creature it hits with a weapon takes 2d8 radiant damage more.',
        'divineStrike',
        14,
        { dice: '2d8' }
      ),
      has(
        'Supreme Healing',
        'The dice of a spell it casts to restore hit points always come up as high as they can.',
        'supremeHealing',
        17
      ),
    ],
  },
  casting: {
    role: 'cleric',
    ability: WIS,
    given: (level, edition) =>
      (edition === '5.2.1' ? LIFE : LIFE_OLDER)
        .filter(([, from]) => level >= from)
        .map(([spell]) => ({ spell, level: 0, isExtra: true })),
    extraAt: (_, picks) =>
      picks[ORDER] === 'thaumaturge'
        ? { 1: { sort: 'cantrip-more', count: 1, lists: ['cleric'], isCantrip: true } }
        : undefined,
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
  const { level, edition, mod, picks } = numbers;
  const isThaumaturge = picks[ORDER] === 'thaumaturge';
  const wise = isThaumaturge ? Math.max(1, mod[WIS]) : 0;
  const main = [{ of: isThaumaturge ? 'mace' : 'warhammer', count: 1 } as const];
  const armed = armedWith(numbers, {
    trained: trainedOf('Cleric', numbers, picks[ORDER] === 'protector'),
    focus: { shield: true },
    pack: kitOf('Cleric', numbers, { main, shield: true, far: [] }),
  });
  const { shield } = armed.arms.pack;
  return {
    ac: (isThaumaturge ? 14 + Math.min(2, mod[DEX]) : 16) + (shield ? 2 : 0),
    tags: [
      ...(shield ? ['shield'] : []),
      SHIELD_TRAINED,
      ARMOURED,
      CLANKING,
      METAL_CLAD,
      isThaumaturge ? IN_SCALE : IN_CHAIN,
    ],
    skills: skillsOf(numbers, isThaumaturge ? { arcana: wise, religion: wise } : {}),
    arms: armed.arms,
    actions: [
      ...armed.blows,
      castingOf(numbers, WIS),
      ...(level >= 2 ? channelled(numbers, edition === '5.2.1') : []),
      ...(level >= 10 ? intervened(numbers) : []),
    ],
    bonus: [...(edition === '5.1' && level >= 10 ? [answered(numbers)] : []), ...armed.other],
  };
}

const INTERVENTION = 'Divine Intervention';
const ANSWER = 'Divine Answer';
/** The highest level of a spell a god casts for its cleric by the newer rules, and of one a wish brings about. */
const MOST_ASKED = 5;
const MOST_WISHED = 8;

/**
 * How a cleric calls on its god: for one of its spells outright by the newer rules, and to be heard first by the older.
 */
function intervened(numbers: Numbers): CreatureAction[] {
  const { level, edition, book } = numbers;
  if (edition === '5.1') {
    const chance = level < 20 ? { chance: level } : {};
    return [
      {
        kind: 'calls',
        name: INTERVENTION,
        text: 'It calls on its god, who may cast any cleric spell for it in the same turn.',
        perDay: 1,
        calls: { opens: ANSWER, days: 7, ...chance },
      },
    ];
  }
  const asks = askingOf(numbers);
  const isAsked = ({ level: of, classes, cast }: Spell): boolean =>
    of <= MOST_ASKED && cast !== 'reaction' && classes?.includes('cleric') === true;
  const store = { pool: INTERVENTION, perDay: 1, magic: true, asked: true as const };
  return [
    {
      ...asks,
      ...store,
      name: INTERVENTION,
      text: 'Its god casts for it any cleric spell of level 5 or lower that is no reaction, without a slot.',
      spells: askedFor(book, isAsked, 'action', 'cleric'),
    },
    ...(level >= 20
      ? [
          {
            ...asks,
            ...store,
            name: 'Divine Intervention (Wish)',
            text: 'Its god grants it a wish, which comes to any spell of level 8 or lower, and hears it no more for 2d4 long rests.',
            restsFor: '2d4',
            spells: askedFor(book, ({ level: of }) => of <= MOST_WISHED, 'action'),
          },
        ]
      : []),
  ];
}

/** What a god that heard its cleric does for it by the older rules: any spell of clerics, or of the domain of life. */
function answered(numbers: Numbers): CreatureAction {
  const domain = LIFE_OLDER.map(([spell]) => spell);
  const isAsked = ({ id, classes }: Spell): boolean => classes?.includes('cleric') === true || domain.includes(id);
  return {
    ...askingOf(numbers),
    name: ANSWER,
    text: 'The god that heard it casts any cleric spell for it, without a slot. It takes no action.',
    free: true,
    granted: true,
    asked: true,
    spells: askedFor(numbers.book, isAsked, 'free', 'cleric'),
  };
}

/** The numbers its spells go by, for those its god casts for it. */
function askingOf({ mod, skill }: Numbers): Pick<SpellsAction, 'kind' | 'ability' | 'dc' | 'bonus'> {
  const bonus = skill + mod[WIS];
  return { kind: 'spells', ability: 'wis', dc: 8 + bonus, bonus };
}

/** What a cleric channels the power of its god into, all of it out of one store. */
function channelled({ level, mod, skill }: Numbers, newer: boolean): CreatureAction[] {
  const store = {
    pool: 'Channel Divinity',
    perDay: (newer ? 2 : 1) + stepsAt(level, [6, 18]),
    shortRest: newer ? ('one' as const) : ('all' as const),
    ...(newer ? { magic: true } : {}),
  };
  const dc = 8 + skill + mod[WIS];
  const spark = `${1 + stepsAt(level, [7, 13, 18])}d8${plus(mod[WIS])}`;
  const destroys = DESTROYS.find(([from, to]) => level >= from && level <= to)?.[2];
  const turn: SaveAction = {
    kind: 'save',
    name: 'Turn Undead',
    text: newer
      ? 'Undead it chooses within 30 feet that fail their saving throw are frightened and incapacitated for a minute, and move as far from it as they can, until they are hurt, or it is incapacitated or dies.'
      : turnedText('Undead'),
    save: 'wis',
    dc,
    area: { shape: 'emanation', size: 30 },
    only: ['undead'],
    ...(newer ? { choosy: true } : { heeds: 'seeOrHear' as const }),
    fail: newer
      ? {
          ...(level >= 5 ? { damage: [{ dice: `${Math.max(1, mod[WIS])}d8`, type: 'radiant' }] } : {}),
          conditions: [
            { is: 'frightened', until: 'hurt', flees: 'far', whileUp: true },
            { is: 'incapacitated', until: 'hurt', whileUp: true },
          ],
        }
      : {
          ...(destroys ? { killsOfChallenge: destroys === '1/2' ? 0.5 : Number(destroys) } : {}),
          gives: TURNED,
        },
    byMagic: true,
    ...store,
  };
  const sparks: CreatureAction[] = [
    {
      kind: 'heal',
      name: 'Divine Spark (Healing)',
      text: 'It gives back hit points to somebody else within 30 feet.',
      dice: spark,
      range: 30,
      sighted: true,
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
      sighted: true,
      half: true,
      fail: { damage: [{ dice: spark, type: ['radiant', 'necrotic'] }] },
      byMagic: true,
      ...store,
    },
  ];
  const preserve: SmallAction = {
    kind: 'heal',
    name: 'Preserve Life',
    text: newer
      ? 'It shares out so many hit points among those within 30 feet, and brings nobody past half of all they have.'
      : 'It shares out so many hit points among those within 30 feet but undead and constructs, and brings nobody past half of all they have.',
    dice: `${5 * level}`,
    range: 30,
    upToHalf: true,
    shared: true,
    ...(newer ? {} : { spares: ['undead', 'construct'] }),
    ...store,
  };
  return [turn, ...(newer ? sparks : []), ...(level >= (newer ? 3 : 2) ? [preserve] : [])];
}
