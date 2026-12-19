import {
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
import { castOfFeature, wildShapeOf } from '@axe/domain/rules5e/feature-spells';
import { ARMOURED, IN_SCALE, SHIELD_TRAINED } from '@axe/domain/rules5e/gear-kit';
import { castingOf } from '@axe/domain/rules5e/roles/spells-action';
import type { CreatureAction, SaveAction } from '@axe/domain/rules5e/rules-data';
import { CLANKING } from '@axe/domain/rules5e/rules-data';
import { firstRanked } from '@axe/domain/rules5e/spell-learning';

const WILD_SHAPE = 'Wild Shape';
const BEAST_SPELLS = has(
  'Beast Spells',
  'It can cast its spells in the shape of a beast. Ruled by hand.',
  undefined,
  18
);
const SANCTUARY = has(
  "Nature's Sanctuary",
  'Beasts and plants hesitate to attack it, by the older rules; by the newer it can spend a use of Wild Shape to raise a cube of 15 feet that gives half cover and its resistance to its friends. Ruled by hand.',
  undefined,
  14
);
const SHAPES = (most: string): string =>
  `It can turn itself into a beast of challenge ${most} or less, which it stays for as long as the shape has hit points left.`;
const SHAPES_AT: readonly (readonly [from: number, to: number, most: string])[] = [
  [2, 3, '1/4'],
  [4, 7, '1/2'],
  [8, 20, '1'],
];
const SHAPING = SHAPES_AT.map(([from, to, most]) => until(has(WILD_SHAPE, SHAPES(most), undefined, from), to));

/** The spells of a circle of the land, always ready from a level on: of the forest by the older rules, of temperate land by the newer. */
const LAND: readonly (readonly [spell: string, from: number])[] = [
  ['misty-step', 3],
  ['shocking-grasp', 3],
  ['sleep', 3],
  ['lightning-bolt', 5],
  ['freedom-of-movement', 7],
  ['tree-stride', 9],
];
const LAND_OLDER: readonly (readonly [spell: string, from: number])[] = [
  ['barkskin', 3],
  ['spider-climb', 3],
  ['call-lightning', 5],
  ['plant-growth', 5],
  ['divination', 7],
  ['freedom-of-movement', 7],
  ['commune-with-nature', 9],
  ['tree-stride', 9],
];

export const DRUID: RoleSheet = {
  name: 'Druid',
  die: 8,
  saves: [INT, WIS],
  main: [WIS, CON, DEX, INT],
  born: {
    '5.2.1': {
      origin: 'Gnome Sage',
      scores: [8, 13, 15, 12, 17, 10],
      grows: [0, 0, 1, 0, 1, 0],
      shape: { size: 'small', senses: { darkvision: 60 } },
      initiate: 'wizard',
      spells: () => [{ spell: 'minor-illusion' }, { spell: 'speak-with-animals', isFree: true }],
    },
    '5.1': {
      origin: 'Rock Gnome',
      scores: [8, 13, 15, 14, 15, 10],
      grows: [0, 0, 1, 0, 1, 0],
      shape: { size: 'small', speed: { walk: 25 }, senses: { darkvision: 60 } },
    },
  },
  features: {
    '5.2.1': [
      has('Gnomish Cunning', 'Advantage on intelligence, wisdom and charisma saving throws.', 'gnomeCunning'),
      has(
        'Gnomish Lineage',
        'Of the forest gnomes: it knows Minor Illusion, and casts Speak with Animals without a slot.'
      ),
      has(
        'Magic Initiate',
        'Knows two wizard cantrips more, and casts one level 1 wizard spell once between two long rests without a slot.'
      ),
      has('Druidic', 'It knows the secret language of druids, and always has Speak with Animals ready.'),
      has('Primal Order: Warden', 'Trained with martial weapons and medium armor. Already counted in.'),
      ...SHAPING,
      has(
        'Wild Companion',
        'It can spend a use of Wild Shape to cast Find Familiar without what the spell needs. Ruled by hand.',
        undefined,
        2
      ),
      has(
        "Land's Aid",
        'Those it chooses besides in the sphere of its action of this name regain as many hit points as the others lose. Ruled by hand.',
        undefined,
        3
      ),
      has(
        'Wild Resurgence',
        'Once on each of its turns it can spend a spell slot for a use of Wild Shape, and once between two long rests a use of Wild Shape for a level 1 slot. Ruled by hand.',
        undefined,
        5
      ),
      has(
        'Natural Recovery',
        'Once a day, at the end of a short rest, it gets back spell slots whose levels come to no more than half its own level, rounded up. Casting one spell of its circle without a slot is ruled by hand.',
        'slotsRecovered',
        6
      ),
      has(
        'Elemental Fury: Potent Spellcasting',
        'Adds its wisdom modifier to the damage of its cantrips.',
        'potentSpellcasting',
        7
      ),
      has(
        "Nature's Ward",
        'It cannot be poisoned, and has resistance to lightning damage. Already counted in.',
        undefined,
        10
      ),
      SANCTUARY,
      has(
        'Improved Elemental Fury',
        'Its cantrips with a range of 10 feet or more reach 300 feet further. Ruled by hand.',
        undefined,
        15
      ),
      BEAST_SPELLS,
      has(
        'Archdruid',
        'When it rolls initiative with no use of Wild Shape left it gets one back, and it can turn uses of Wild Shape into a spell slot once between two long rests. Ruled by hand.',
        undefined,
        20
      ),
    ],
    '5.1': [
      has(
        'Gnome Cunning',
        'Advantage on intelligence, wisdom and charisma saving throws against magic.',
        'gnomeCunning',
        1,
        { with: 'magic' }
      ),
      has('Tinker', 'It can spend an hour to make a small clockwork toy, fire starter or music box. Ruled by hand.'),
      has('Druidic', 'It knows the secret language of druids.'),
      ...SHAPING.map((one) => (one.to === 20 ? until(one, 19) : one)),
      has('Bonus Cantrip', 'It knows one druid cantrip more. Already counted in.', undefined, 2),
      has(
        'Natural Recovery',
        'Once a day, at the end of a short rest, it gets back spell slots whose levels come to no more than half its own level, rounded up.',
        'slotsRecovered',
        2
      ),
      has(
        "Land's Stride",
        'Rough ground that is not magic costs it no more movement, and it has advantage on saving throws against plants made to hinder by magic. Ruled by hand.',
        undefined,
        6
      ),
      has(
        "Nature's Ward",
        'It cannot be charmed or frightened by elementals or fey, and is immune to poison and disease. The poison is already counted in; the rest is ruled by hand.',
        undefined,
        10
      ),
      SANCTUARY,
      has('Timeless Body', 'It ages a year for every ten that pass. Ruled by hand.', undefined, 18),
      BEAST_SPELLS,
      has(
        'Archdruid',
        'It can turn itself into a beast of challenge 1 or less as often as it likes, and needs no words or gestures for its spells. The spells are ruled by hand.',
        undefined,
        20
      ),
    ],
  },
  casting: {
    role: 'druid',
    ability: WIS,
    given: (level, edition) =>
      (edition === '5.2.1' ? LAND : LAND_OLDER)
        .filter(([, from]) => level >= from)
        .map(([spell]) => ({ spell, level: 0, isExtra: true })),
    after: (ready, level, rank, spells, edition) => {
      if (edition !== '5.1' || level < 2) return [...ready];
      const known = new Set(ready.map(({ spell }) => spell));
      const open = spells.filter((one) => one.level === 0 && one.classes?.includes('druid') && !known.has(one.id));
      const one = firstRanked(open, rank, ({ id }) => id);
      return one ? [...ready, { spell: one.id, level: 0, isExtra: true }] : [...ready];
    },
  },
  make: druid,
};

function druid(numbers: Numbers): Made {
  const { level, edition, mod, skill } = numbers;
  const newer = edition === '5.2.1';
  const deft = { mod: mod[DEX], skill, by: 'dex' as const };
  const shape = castOfFeature(WILD_SHAPE, wildShapeOf(level), {
    ...(newer || level < 20 ? { perDay: newer ? 2 + stepsAt(level, [6, 17]) : 2 } : {}),
    shortRest: newer ? 'one' : 'all',
  });
  const aid: SaveAction = {
    kind: 'save',
    name: "Land's Aid",
    text: 'It spends a use of Wild Shape to fill a sphere of 10 feet within 60 feet with thorns and flowers: those in it that it chooses take necrotic damage, half as much on a constitution saving throw made.',
    save: 'con',
    dc: 8 + skill + mod[WIS],
    half: true,
    choosy: true,
    area: { shape: 'sphere', size: 10, range: 60 },
    fail: { damage: [{ dice: `${2 + stepsAt(level, [10, 14])}d6`, type: 'necrotic' }] },
    pool: WILD_SHAPE,
    perDay: 2 + stepsAt(level, [6, 17]),
    shortRest: 'one',
  };
  const shaping: CreatureAction[] = level >= 2 ? [shape] : [];
  return {
    ac: (newer ? 14 + Math.min(2, mod[DEX]) : 11 + mod[DEX]) + 2,
    tags: ['shield', SHIELD_TRAINED, ARMOURED, ...(newer ? [IN_SCALE, CLANKING] : [])],
    skills: {
      'animal-handling': mod[WIS] + skill,
      nature: mod[INT] + skill,
      perception: mod[WIS] + skill,
      survival: mod[WIS] + skill,
      ...(newer ? { arcana: mod[INT] + skill, history: mod[INT] + skill } : {}),
    },
    ...(level >= 10
      ? { conditionImmune: ['poisoned'], ...(newer ? { resists: ['lightning'] } : { immune: ['poison'] }) }
      : {}),
    actions: [
      weapon('Scimitar', ['1d6', 'slashing'], deft, { reach: 5 }),
      weapon('Sling', ['1d4', 'bludgeoning'], deft, { range: [30, 120] }),
      castingOf(numbers, WIS),
      ...(newer ? [] : shaping),
      ...(newer && level >= 3 ? [aid] : []),
    ],
    ...(newer && shaping.length > 0 ? { bonus: shaping } : {}),
  };
}
