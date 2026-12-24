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
import { armourTrainingOf } from '@axe/domain/rules5e/armour-laid-out';
import type { CreatureType } from '@axe/domain/rules5e/creature-types';
import { castOfFeature, CLEANSING_TOUCH, holyNimbusOf } from '@axe/domain/rules5e/feature-spells';
import { armsChoices } from '@axe/domain/rules5e/kits';
import { skillsOf } from '@axe/domain/rules5e/proficiencies';
import { armsOf, styleChoice, STYLES, stylesOf, styleTraits } from '@axe/domain/rules5e/roles/fighting-styles';
import { EXTRA_ATTACK_TEXT, MASTERS_WEAPONS, TURNED, turnedText } from '@axe/domain/rules5e/roles/shared-features';
import { castingOf } from '@axe/domain/rules5e/roles/spells-action';
import type { CreatureAction, RulesEdition, SaveAction, SmallAction } from '@axe/domain/rules5e/rules-data';

const CHANNEL = 'Channel Divinity';

/** What the points drawn on the store of Lay on Hands are counted under. */
export const LAY_ON_HANDS_POOL = 'Lay on Hands pool';

/** The conditions Lay on Hands also ends from the fourteenth level, by the newer book's Restoring Touch. */
const RESTORED = ['blinded', 'charmed', 'deafened', 'frightened', 'paralyzed', 'stunned'] as const;
const SENSE: Record<RulesEdition, string> = {
  '5.2.1':
    'As a bonus action, with a use of Channel Divinity, it knows for 10 minutes or until it is incapacitated where celestials, fiends and undead within 60 feet are and which of the three each is, and what there is consecrated or desecrated.',
  '5.1':
    'As an action, 1 + its charisma modifier times between two long rests, it knows until the end of its next turn where celestials, fiends and undead within 60 feet that are not behind total cover are and which of the three each is, and what there is consecrated or desecrated.',
};
/** How long the auras of a paladin last by an edition. */
const LASTS_WHILE: Record<RulesEdition, string> = { '5.2.1': 'while it can act', '5.1': 'while it is conscious' };
/** The damage the holy nimbus of the older rules deals, and the level of the slot that gives back that of the newer. */
const NIMBUS_HURTS = 10;
const NIMBUS_SLOT = 5;
/** Whom a paladin senses, and how far off. */
const SENSED: CreatureType[] = ['celestial', 'fiend', 'undead'];
const SENSED_FEET = 60;
const STRIKES = { hit: { damage: [{ dice: '1d8', type: 'radiant' as const }] } };
const STRIKES_A_CREATURE = {
  hit: { damage: [{ dice: '1d8', type: 'radiant' as const, creature: true }] },
  onlyIf: { armed: true as const },
};
/** The choice of the dragons a dragonborn comes of. */

/**
 * The auras of a paladin, which reach further from the eighteenth level. The newer edition has them last while the
 * paladin is not incapacitated, and the older one while it is conscious.
 */
function auras(edition: RulesEdition): Feature[] {
  const lasts = LASTS_WHILE[edition];
  const protects = (feet: number, from: number) =>
    has(
      'Aura of Protection',
      `It and its friends within ${feet} feet add its charisma modifier to their saving throws ${lasts}.`,
      'auraOfProtection',
      from,
      { area: { shape: 'emanation', size: feet } }
    );
  const wards = (name: string, condition: 'charmed' | 'frightened', feet: number, from: number) =>
    has(name, `It and its friends within ${feet} feet cannot be ${condition} ${lasts}.`, undefined, from, {
      boon: { proofAgainst: [condition], suspends: true },
      lends: { feet },
      counts: edition === '5.1' ? 'conscious' : 'able',
    });
  return [
    until(protects(10, 6), 17),
    protects(30, 18),
    until(wards('Aura of Devotion', 'charmed', 10, 7), 17),
    wards('Aura of Devotion', 'charmed', 30, 18),
    until(wards('Aura of Courage', 'frightened', 10, 10), 17),
    wards('Aura of Courage', 'frightened', 30, 18),
  ];
}

/** The half cover those in the aura of a paladin have for its divine smite, as far as that aura reaches. */
function smiteGuards(feet: number, from: number): Feature {
  return has(
    'Smite of Protection',
    'When it casts Divine Smite, it and its friends in its aura have half cover until the start of its next turn.',
    undefined,
    from,
    {
      onCast: {
        by: 'spell',
        spell: 'divine-smite',
        gives: { cover: 2, lends: { feet }, whileUp: true, until: 'sourceStart' },
      },
    }
  );
}

/** The kinds of creature Protection from Evil and Good wards from. */
const WARDED: readonly CreatureType[] = ['aberration', 'celestial', 'elemental', 'fey', 'fiend', 'undead'];

/** The spells of the oath of devotion, always ready from a level on. */
const OATH: readonly (readonly [spell: string, from: number])[] = [
  ['protection-from-evil-and-good', 3],
  ['shield-of-faith', 3],
  ['aid', 5],
  ['zone-of-truth', 5],
  ['beacon-of-hope', 9],
  ['dispel-magic', 9],
  ['freedom-of-movement', 13],
  ['guardian-of-faith', 13],
  ['commune', 17],
  ['flame-strike', 17],
];
const OATH_OLDER: readonly (readonly [spell: string, from: number])[] = [
  ['protection-from-evil-and-good', 3],
  ['sanctuary', 3],
  ['lesser-restoration', 5],
  ['zone-of-truth', 5],
  ['beacon-of-hope', 9],
  ['dispel-magic', 9],
  ['freedom-of-movement', 13],
  ['guardian-of-faith', 13],
  ['commune', 17],
  ['flame-strike', 17],
];

export const PALADIN: RoleSheet = {
  name: 'Paladin',
  die: 10,
  saves: [WIS, CHA],
  main: [STR, CHA, CON, WIS],
  born: {
    '5.2.1': {
      people: 'dragonborn',
      past: 'soldier',
      spread: [STR, CHA, CON, WIS, DEX, INT],
    },
    '5.1': {
      people: 'dragonborn',
      past: 'own',
      spread: [STR, CHA, CON, WIS, DEX, INT],
      firsts: { 'past-skills': ['athletics', 'religion'] },
    },
  },
  choices: [
    styleChoice(2, '5.2.1', [...STYLES['5.2.1'], 'blessed-warrior']),
    styleChoice(2, '5.1', ['defense', 'dueling', 'great-weapon', 'protection']),
    ...armsChoices('Paladin'),
  ],
  features: {
    '5.2.1': [
      MASTERS_WEAPONS,
      has(
        "Paladin's Smite",
        'It always has Divine Smite ready, and casts it once between two long rests without a slot.',
        undefined,
        2
      ),
      has('Divine Sense', SENSE['5.2.1'], undefined, 3),
      has(
        'Faithful Steed',
        'It always has Find Steed ready, and casts it once between two long rests without a slot.',
        undefined,
        5
      ),
      ...auras('5.2.1'),
      has(
        'Radiant Strikes',
        'Its hits with a melee weapon, thrown ones too, or an unarmed strike deal 1d8 radiant damage more.',
        'everyBlow',
        11,
        STRIKES
      ),
      has(
        'Restoring Touch',
        'With Lay on Hands it can also end being blinded, charmed, deafened, frightened, paralyzed or stunned, for 5 hit points of its pool each.',
        undefined,
        14
      ),
      until(smiteGuards(10, 15), 17),
      smiteGuards(30, 18),
    ],
    '5.1': [
      has('Divine Sense', SENSE['5.1']),
      has(
        'Divine Smite',
        'When it hits a creature with a melee weapon attack it can spend a spell slot: 2d8 radiant damage more, 1d8 more for each level of the slot above the first, up to 5d8, and 1d8 more to a fiend or an undead.',
        undefined,
        2
      ),
      has('Divine Health', 'Immune to disease.', 'noDisease', 3),
      ...auras('5.1'),
      has(
        'Improved Divine Smite',
        'A creature it hits with a melee weapon, thrown or not, takes 1d8 radiant damage more.',
        'everyBlow',
        11,
        STRIKES_A_CREATURE
      ),
      has(
        'Cleansing Touch',
        'As an action it ends one spell on itself or on a willing creature it touches, as often between two long rests as its charisma modifier, and at least once.',
        undefined,
        14
      ),
      has('Purity of Spirit', 'It is always under the effects of Protection from Evil and Good.', undefined, 15, {
        boon: { wardedFrom: [...WARDED] },
      }),
    ],
  },
  casting: {
    role: 'paladin',
    ability: CHA,
    given: (level, edition) => [
      ...(edition === '5.2.1' ? OATH : OATH_OLDER)
        .filter(([, from]) => level >= from)
        .map(([spell]) => ({ spell, level: 0, isExtra: true })),
      ...(edition === '5.2.1' && level >= 2 ? [{ spell: 'divine-smite', level: 0, isExtra: true, isFree: true }] : []),
      ...(edition === '5.2.1' && level >= 5 ? [{ spell: 'find-steed', level: 0, isExtra: true, isFree: true }] : []),
    ],
    extraAt: (edition, picks) =>
      stylesOf({ picks, edition }).includes('blessed-warrior')
        ? { 2: { sort: 'style-cantrip', count: 2, lists: ['cleric'], isCantrip: true, isTraded: true } }
        : undefined,
  },
  make: paladin,
};

function paladin(numbers: Numbers): Made {
  const { level, edition, mod, skill, slots } = numbers;
  const newer = edition === '5.2.1';
  const times = level >= 5 ? 2 : 1;
  const arms = armsOf(numbers, 'Paladin', { times });
  const twice: CreatureAction = {
    kind: 'multi',
    name: 'Extra Attack',
    text: EXTRA_ATTACK_TEXT,
    steps: [{ times: 2, of: arms.blows.map(({ name }) => name) }],
    attackAction: true,
  };
  const hands: SmallAction = {
    kind: 'heal',
    name: 'Lay on Hands',
    text: newer
      ? 'As a bonus action it heals by its touch as many hit points as it chooses out of a pool of five times its level, and for 5 of them ends being poisoned.'
      : 'As an action it heals by its touch as many hit points as it chooses out of a pool of five times its level, and for 5 of them each cures a disease or neutralizes a poison. It does nothing to undead or constructs.',
    perDay: 5 * level,
    pool: LAY_ON_HANDS_POOL,
    pooled: newer
      ? { cures: level >= 14 ? ['poisoned', ...RESTORED] : ['poisoned'], cost: 5 }
      : { cures: ['disease', 'poisoned'], cost: 5, each: true },
    ...(newer ? {} : { spares: ['undead', 'construct'] }),
  };
  const store = {
    pool: CHANNEL,
    perDay: newer ? 2 + stepsAt(level, [11]) : 1,
    shortRest: newer ? ('one' as const) : ('all' as const),
  };
  const dc = 8 + skill + mod[CHA];
  const sacred: SmallAction = {
    kind: 'gives',
    name: 'Sacred Weapon',
    text: newer
      ? 'As it takes the Attack action it channels divinity into a melee weapon it holds: for 10 minutes, or until it no longer carries it, it adds its charisma modifier to its attack rolls with it, each hit deals its normal kind of damage or radiant as it likes, and the weapon sheds bright light for 20 feet and dim light for 20 more.'
      : 'As an action it channels divinity into a weapon it holds: for a minute, or until it no longer carries it or falls unconscious, it adds its charisma modifier to its attack rolls with it, the weapon is magical, and it sheds bright light for 20 feet and dim light for 20 more.',
    on: 'self',
    lasts: newer ? 100 : 10,
    imbues: { toHit: Math.max(1, mod[CHA]), ...(newer ? { melee: true, or: 'radiant' as const } : { magical: true }) },
    gives: { sheds: { bright: 20, dim: 20 }, ...(newer ? {} : { whileAwake: true }) },
    ...(newer ? { free: true, during: 'attackAction' } : {}),
    ...store,
  };
  const dims: SmallAction = {
    kind: 'ends',
    name: 'End Sacred Weapon',
    text: 'It ends its Sacred Weapon, which takes no action.',
    ends: [sacred.name],
    free: true,
  };
  const sense: SmallAction = {
    kind: 'gives',
    name: 'Divine Sense',
    text: SENSE[edition],
    on: 'self',
    feelsHallowed: true,
    ...(newer
      ? { lasts: 100, gives: { knows: { kinds: SENSED, feet: SENSED_FEET, through: true }, whileUp: true }, ...store }
      : {
          gives: { knows: { kinds: SENSED, feet: SENSED_FEET }, until: 'sourceEnd' },
          perDay: 1 + Math.max(0, mod[CHA]),
        }),
  };
  const cleanses = castOfFeature('Cleansing Touch', CLEANSING_TOUCH, { perDay: Math.max(1, mod[CHA]) });
  const turn: SaveAction = newer
    ? {
        kind: 'save',
        name: 'Abjure Foes',
        text: 'It channels divinity at as many creatures it can see within 60 feet as its charisma modifier: those that fail a wisdom saving throw are frightened for a minute, or until they are hurt, and while so can only move, take an action or take a bonus action on each of their turns.',
        save: 'wis',
        dc,
        range: 60,
        sighted: true,
        targets: Math.max(1, mod[CHA]),
        fail: { conditions: [{ is: 'frightened', until: 'hurt', oneOf: 'moveActionOrBonus' }] },
        byMagic: true,
        magic: true,
        ...store,
      }
    : {
        kind: 'save',
        name: 'Turn the Unholy',
        text: turnedText('Fiends and undead'),
        save: 'wis',
        dc,
        area: { shape: 'emanation', size: 30 },
        only: ['fiend', 'undead'],
        heeds: 'seeOrHear',
        fail: { gives: TURNED },
        byMagic: true,
        ...store,
      };
  const cast = castingOf(numbers, CHA);
  const spells = newer || level < 2 ? cast : { ...cast, spells: [...cast.spells, { spell: 'divine-smite', slot: 1 }] };
  const channels = level >= (newer ? 9 : 3);
  const nimbus = castOfFeature('Holy Nimbus', holyNimbusOf(newer ? mod[CHA] + skill : NIMBUS_HURTS), {
    perDay: 1,
    ...(newer ? { restoredBySlot: NIMBUS_SLOT } : {}),
  });
  const shines = level >= 20 ? [nimbus] : [];
  return {
    trainedIn: armourTrainingOf('Paladin', numbers),
    traits: styleTraits(numbers),
    skills: skillsOf(numbers),
    arms: arms.arms,
    actions: [
      ...(times > 1 ? [twice] : []),
      ...arms.both,
      ...arms.blows,
      ...(Object.keys(slots).length > 0 ? [spells] : []),
      ...(newer ? [] : [hands]),
      ...(newer ? [] : [sense]),
      ...(!newer && level >= 3 ? [sacred] : []),
      ...(!newer && level >= 14 ? [cleanses] : []),
      ...(channels ? [turn] : []),
      ...(newer ? [] : shines),
    ],
    bonus: [
      ...arms.other,
      ...(newer ? [hands] : []),
      ...(newer && level >= 3 ? [sense, sacred] : []),
      ...(level >= 3 ? [dims] : []),
      ...(newer ? shines : []),
    ],
  };
}
