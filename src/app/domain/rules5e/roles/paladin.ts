import {
  CHA,
  CON,
  has,
  INT,
  type Made,
  type Numbers,
  type RoleSheet,
  SAP,
  SLOW,
  stepsAt,
  STR,
  until,
  weapon,
  WIS,
} from '@axe/domain/rules5e/adventurer-kit';
import { ARMOURED, IN_CHAIN, IN_PLATE, SHIELD_TRAINED } from '@axe/domain/rules5e/gear-kit';
import { EXTRA_ATTACK_TEXT, FIGHTS_GUARDED, SAVAGE } from '@axe/domain/rules5e/roles/shared-features';
import { castingOf } from '@axe/domain/rules5e/roles/spells-action';
import type { CreatureAction, SaveAction, SmallAction } from '@axe/domain/rules5e/rules-data';
import { CLANKING } from '@axe/domain/rules5e/rules-data';

const CHANNEL = 'Channel Divinity';
const SENSE = (how: string) =>
  has(
    'Divine Sense',
    `${how} it knows where celestials, fiends and undead within 60 feet are, and what is consecrated or desecrated. Ruled by hand.`
  );
const AURA = 'It and its friends within 10 feet add its charisma modifier to their saving throws while it can act.';
const AURA_WIDE =
  'It and its friends within 30 feet add its charisma modifier to their saving throws while it can act.';
const DEVOTION = (feet: number) =>
  `It and its friends within ${feet} feet cannot be charmed while it can act. Ruled by hand.`;
const COURAGE = (feet: number) =>
  `It and its friends within ${feet} feet cannot be frightened while it can act. Ruled by hand.`;
const NIMBUS = has(
  'Holy Nimbus',
  'Once between two long rests it can shine for a minute: foes that start their turn in its light take radiant damage, and it has advantage on saving throws against the spells of fiends and undead. Ruled by hand.',
  undefined,
  20
);
const STRIKES = { hit: { damage: [{ dice: '1d8', type: 'radiant' as const }] } };
const BREATH = has(
  'Draconic Ancestry',
  'Of the red dragons: its breath is fire, and it has resistance to fire damage.'
);

/** The auras of a paladin, which reach further from the eighteenth level. */
function auras(names: readonly [courage: string, devotion: string]): ReturnType<typeof has>[] {
  const [courage, devotion] = names;
  const protects = (text: string, size: number, from: number) =>
    has('Aura of Protection', text, 'auraOfProtection', from, { area: { shape: 'emanation', size } });
  return [
    until(protects(AURA, 10, 6), 17),
    protects(AURA_WIDE, 30, 18),
    until(has(devotion, DEVOTION(10), undefined, 7), 17),
    has(devotion, DEVOTION(30), undefined, 18),
    until(has(courage, COURAGE(10), undefined, 10), 17),
    has(courage, COURAGE(30), undefined, 18),
  ];
}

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
      origin: 'Dragonborn Soldier',
      scores: [17, 10, 14, 8, 12, 14],
      grows: [1, 0, 0, 0, 0, 1],
      shape: { senses: { darkvision: 60 }, resists: ['fire'] },
    },
    '5.1': {
      origin: 'Dragonborn',
      scores: [17, 10, 13, 8, 12, 15],
      grows: [1, 0, 0, 0, 0, 1],
      shape: { resists: ['fire'] },
    },
  },
  features: {
    '5.2.1': [
      BREATH,
      has(
        'Draconic Flight',
        'Once between two long rests, as a bonus action, it grows wings and flies at its speed for 10 minutes.',
        undefined,
        5
      ),
      SAVAGE,
      has(
        'Weapon Mastery',
        'One hit with its longsword has disadvantage on its next attack before the start of the next turn of the paladin. One hit with its javelin is 10 feet slower for as long.'
      ),
      { ...FIGHTS_GUARDED, from: 2 },
      has(
        "Paladin's Smite",
        'It always has Divine Smite ready, and casts it once between two long rests without a slot.',
        undefined,
        2
      ),
      { ...SENSE('For 10 minutes, with a use of Channel Divinity,'), from: 3 },
      has(
        'Faithful Steed',
        'It always has Find Steed ready, and casts it once between two long rests without a slot.',
        undefined,
        5
      ),
      ...auras(['Aura of Courage', 'Aura of Devotion']),
      has('Radiant Strikes', 'Its melee attacks deal 1d8 radiant damage more.', 'everyBlow', 11, STRIKES),
      has(
        'Restoring Touch',
        'With Lay on Hands it can also end being blinded, charmed, deafened, frightened, paralyzed or stunned, for 5 hit points of its pool each. Ruled by hand.',
        undefined,
        14
      ),
      has(
        'Smite of Protection',
        'When it casts Divine Smite, it and its friends in its aura have half cover until the start of its next turn. Ruled by hand.',
        undefined,
        15
      ),
      NIMBUS,
    ],
    '5.1': [
      BREATH,
      SENSE('As an action, until the end of its next turn,'),
      { ...FIGHTS_GUARDED, from: 2 },
      has(
        'Divine Smite',
        'As a bonus action it readies a smite with a spell slot: the next melee attack it hits with deals 2d8 radiant damage more, 1d8 more for each level of the slot above the first, and 1d8 more to a fiend or an undead.',
        undefined,
        2
      ),
      has('Divine Health', 'Immune to disease. Ruled by hand.', undefined, 3),
      ...auras(['Aura of Courage', 'Aura of Devotion']),
      has('Improved Divine Smite', 'Its melee attacks deal 1d8 radiant damage more.', 'everyBlow', 11, STRIKES),
      has(
        'Cleansing Touch',
        'As an action it ends one spell on itself or on a willing creature it touches, as often between two long rests as its charisma modifier. Ruled by hand.',
        undefined,
        14
      ),
      has(
        'Purity of Spirit',
        'It is always under the effects of Protection from Evil and Good. Ruled by hand.',
        undefined,
        15
      ),
      NIMBUS,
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
  },
  make: paladin,
};

function paladin(numbers: Numbers): Made {
  const { level, edition, mod, skill, slots } = numbers;
  const newer = edition === '5.2.1';
  const strong = { mod: mod[STR], skill, by: 'str' as const };
  const longsword = weapon('Longsword', ['1d8', 'slashing'], strong, { reach: 5 }, newer ? { effect: SAP } : {});
  const javelin = weapon(
    'Javelin',
    ['1d6', 'piercing'],
    strong,
    { reach: 5, range: [30, 120] },
    newer ? { effect: SLOW } : {}
  );
  const twice: CreatureAction = {
    kind: 'multi',
    name: 'Extra Attack',
    text: EXTRA_ATTACK_TEXT,
    steps: [{ times: 2, of: [longsword.name, javelin.name] }],
  };
  const hands: SmallAction = {
    kind: 'heal',
    name: 'Lay on Hands',
    text: newer
      ? 'As a bonus action it restores 5 hit points by its touch, out of a pool of five times its level.'
      : 'As an action it restores 5 hit points by its touch, out of a pool of five times its level.',
    dice: '5',
    perDay: level,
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
      ? 'As it attacks it channels divinity into its weapon: for 10 minutes it adds its charisma modifier to its attack rolls.'
      : 'As an action it channels divinity into its weapon: for a minute it adds its charisma modifier to its attack rolls.',
    lasts: newer ? 100 : 10,
    gives: { toHit: Math.max(1, mod[CHA]) },
    ...(newer ? { free: true } : {}),
    ...store,
  };
  const turn: SaveAction = newer
    ? {
        kind: 'save',
        name: 'Abjure Foes',
        text: 'It channels divinity at as many creatures within 60 feet as its charisma modifier: those that fail a wisdom saving throw are frightened for a minute, or until they are hurt.',
        save: 'wis',
        dc,
        range: 60,
        targets: Math.max(1, mod[CHA]),
        fail: { conditions: [{ is: 'frightened', until: 'hurt' }] },
        ...store,
      }
    : {
        kind: 'save',
        name: 'Turn the Unholy',
        text: 'Fiends and undead within 30 feet that fail their saving throw do nothing but flee for a minute, or until they are hurt.',
        save: 'wis',
        dc,
        area: { shape: 'emanation', size: 30 },
        only: ['fiend', 'undead'],
        fail: {
          conditions: [
            { is: 'frightened', until: 'hurt' },
            { is: 'incapacitated', until: 'hurt' },
          ],
        },
        ...store,
      };
  const breathes = newer ? 1 + stepsAt(level, [5, 11, 17]) : 2 + stepsAt(level, [6, 11, 16]);
  const breath: SaveAction = {
    kind: 'save',
    name: 'Breath Weapon',
    text: 'It breathes fire in a cone of 15 feet: those in it take fire damage, half as much on a dexterity saving throw made.',
    save: 'dex',
    dc: 8 + skill + mod[CON],
    half: true,
    area: { shape: 'cone', size: 15 },
    fail: { damage: [{ dice: `${breathes}d${newer ? 10 : 6}`, type: 'fire' }] },
    perDay: newer ? skill : 1,
    ...(newer ? {} : { shortRest: 'all' as const }),
  };
  const wings: SmallAction = {
    kind: 'gives',
    name: 'Draconic Flight',
    text: 'It grows wings as a bonus action and flies at its speed for 10 minutes.',
    lasts: 100,
    gives: { fly: 30 },
    perDay: 1,
  };
  const cast = castingOf(numbers, CHA);
  const spells = newer || level < 2 ? cast : { ...cast, spells: [...cast.spells, { spell: 'divine-smite', slot: 1 }] };
  const channels = level >= (newer ? 9 : 3);
  return {
    ac: (level >= 2 ? 19 : 18) + stepsAt(level, [5, 11]),
    tags: ['shield', SHIELD_TRAINED, ARMOURED, CLANKING, ...(level >= 11 ? [IN_PLATE] : level >= 5 ? [] : [IN_CHAIN])],
    skills: {
      athletics: mod[STR] + skill,
      insight: mod[WIS] + skill,
      persuasion: mod[CHA] + skill,
      ...(newer ? { intimidation: mod[CHA] + skill } : { religion: mod[INT] + skill }),
    },
    actions: [
      ...(level >= 5 ? [twice] : []),
      longsword,
      javelin,
      ...(Object.keys(slots).length > 0 ? [spells] : []),
      breath,
      ...(newer ? [] : [hands]),
      ...(!newer && level >= 3 ? [sacred] : []),
      ...(channels ? [turn] : []),
    ],
    bonus: [
      ...(newer ? [hands] : []),
      ...(newer && level >= 3 ? [sacred] : []),
      ...(newer && level >= 5 ? [wings] : []),
    ],
  };
}
