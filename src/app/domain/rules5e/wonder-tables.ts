import { ROUNDS_WITHOUT_END, type RulesEdition, type Spell, type SpellKnown } from '@axe/domain/rules5e/rules-data';

/** What something whose doing a die settles brings, for the faces up to one: a spell cast, or what is but told of. */
export interface WonderEntry {
  readonly upTo: number;
  /** What it is told by. */
  readonly id: string;
  /** The spell it has whoever used the thing cast, in what way of it where that has several. */
  readonly casts?: SpellKnown;
  /**
   * Whom or where that is cast at: the place that was chosen, whoever used the thing, or the creature nearest to that
   * place; or a creature that is there, where nobody else is but whoever used it.
   */
  readonly on?: 'place' | 'self' | 'nearest' | 'there';
  /** What comes instead where there is no creature at the place, for what is done to one alone. */
  readonly otherwise?: SpellKnown;
  /** Another die that settles which of several it is. */
  readonly again?: WonderTable;
}

/** The die thrown for what something does, and what each face of it brings, the lowest first. */
export interface WonderTable {
  readonly sides: number;
  readonly entries: readonly WonderEntry[];
}

/** What a wand of wonder does that is no spell of the books, by the name of each. */
export const wonderNamed = (what: string): string => `wonder-${what}`;

const FAR = { range: 120 } as const;
const cast = (spell: string, as: SpellKnown['as'] = FAR, way?: string): SpellKnown => ({
  spell,
  as,
  ...(way ? { way } : {}),
});
const own = (what: string): SpellKnown => ({ spell: wonderNamed(what) });

const SMALLER = cast('enlarge-reduce', FAR, 'reduce');
const LARGER = cast('enlarge-reduce', FAR, 'enlarge');

/** The animal a wand of wonder has appear, by the older rules and the newer. */
const ANIMAL: WonderTable = {
  sides: 4,
  entries: [
    { upTo: 1, id: 'rhinoceros', casts: own('rhinoceros') },
    { upTo: 2, id: 'elephant', casts: own('elephant') },
    { upTo: 4, id: 'rat', casts: own('rat') },
  ],
};

/** What a wand of wonder does, by the edition. */
const OF_THE_WAND: Readonly<Record<RulesEdition, WonderTable>> = {
  '5.1': {
    sides: 100,
    entries: [
      { upTo: 5, id: 'slow', casts: cast('slow') },
      { upTo: 10, id: 'faerie-fire', casts: cast('faerie-fire') },
      { upTo: 15, id: 'awed', casts: own('awed'), on: 'self' },
      { upTo: 20, id: 'gust-of-wind', casts: cast('gust-of-wind', {}) },
      {
        upTo: 25,
        id: 'detect-thoughts',
        casts: cast('detect-thoughts', FAR, 'read'),
        on: 'there',
        otherwise: own('ache'),
      },
      { upTo: 30, id: 'stinking-cloud', casts: cast('stinking-cloud') },
      { upTo: 33, id: 'rain', casts: own('rain') },
      { upTo: 36, id: 'animal', again: ANIMAL },
      { upTo: 46, id: 'lightning-bolt', casts: cast('lightning-bolt', {}) },
      { upTo: 49, id: 'butterflies', casts: own('butterflies') },
      { upTo: 53, id: 'enlarge', casts: LARGER, on: 'there', otherwise: LARGER },
      { upTo: 58, id: 'darkness', casts: cast('darkness', FAR, 'point') },
      { upTo: 62, id: 'grass' },
      { upTo: 65, id: 'vanishes' },
      { upTo: 69, id: 'reduce', casts: SMALLER, on: 'self' },
      { upTo: 79, id: 'fireball', casts: cast('fireball') },
      { upTo: 84, id: 'invisibility', casts: cast('invisibility', {}), on: 'self' },
      { upTo: 87, id: 'leaves' },
      { upTo: 90, id: 'gems', casts: own('gems') },
      { upTo: 95, id: 'shimmer', casts: own('shimmer'), on: 'self' },
      { upTo: 97, id: 'blue' },
      { upTo: 100, id: 'stone', casts: own('stone'), on: 'there', otherwise: own('stone') },
    ],
  },
  '5.2.1': {
    sides: 100,
    entries: [
      {
        upTo: 20,
        id: 'spell',
        again: {
          sides: 10,
          entries: [
            { upTo: 2, id: 'darkness', casts: cast('darkness', FAR, 'point') },
            { upTo: 4, id: 'faerie-fire', casts: cast('faerie-fire') },
            { upTo: 6, id: 'fireball', casts: cast('fireball') },
            { upTo: 8, id: 'slow', casts: cast('slow') },
            { upTo: 10, id: 'stinking-cloud', casts: cast('stinking-cloud') },
          ],
        },
      },
      { upTo: 25, id: 'awed', casts: own('awed'), on: 'self' },
      { upTo: 30, id: 'gust-of-wind', casts: cast('gust-of-wind', {}) },
      { upTo: 35, id: 'ache', casts: own('ache'), on: 'self' },
      { upTo: 40, id: 'rain', casts: own('rain') },
      { upTo: 45, id: 'butterflies', casts: own('butterflies') },
      { upTo: 50, id: 'lightning-bolt', casts: cast('lightning-bolt', {}) },
      { upTo: 55, id: 'enlarge', casts: LARGER, on: 'nearest' },
      { upTo: 60, id: 'animal', again: ANIMAL },
      { upTo: 64, id: 'grass' },
      { upTo: 68, id: 'vanishes' },
      { upTo: 72, id: 'reduce', casts: { ...SMALLER, as: { concentration: false } }, on: 'self' },
      { upTo: 77, id: 'leaves' },
      { upTo: 82, id: 'shimmer', casts: own('shimmer'), on: 'self' },
      { upTo: 87, id: 'invisibility', casts: cast('invisibility', {}), on: 'self' },
      { upTo: 92, id: 'gems', casts: own('gems') },
      {
        upTo: 97,
        id: 'polymorph',
        again: {
          sides: 4,
          entries: [
            { upTo: 1, id: 'black-bear', casts: cast('polymorph', FAR, 'black-bear'), on: 'nearest' },
            { upTo: 2, id: 'giant-wasp', casts: cast('polymorph', FAR, 'giant-wasp'), on: 'nearest' },
            { upTo: 4, id: 'frog', casts: cast('polymorph', FAR, 'frog'), on: 'nearest' },
          ],
        },
      },
      { upTo: 100, id: 'stone', casts: own('stone'), on: 'nearest' },
    ],
  },
};

/** What a hat of many spells brings where the spell pulled out of it is another than was meant (5.2.1). */
const OF_THE_HAT: WonderTable = {
  sides: 100,
  entries: [
    {
      upTo: 50,
      id: 'spell',
      again: {
        sides: 10,
        entries: [
          { upTo: 1, id: 'enlarge', casts: cast('enlarge-reduce', {}, 'enlarge') },
          { upTo: 2, id: 'reduce', casts: cast('enlarge-reduce', {}, 'reduce') },
          { upTo: 3, id: 'faerie-fire', casts: cast('faerie-fire', {}) },
          { upTo: 4, id: 'fireball', casts: cast('fireball', {}) },
          { upTo: 5, id: 'gust-of-wind', casts: cast('gust-of-wind', {}) },
          { upTo: 6, id: 'invisibility', casts: cast('invisibility', {}), on: 'self' },
          { upTo: 7, id: 'lightning-bolt', casts: cast('lightning-bolt', {}) },
          { upTo: 8, id: 'phantasmal-force', casts: cast('phantasmal-force', {}) },
          { upTo: 9, id: 'polymorph', casts: cast('polymorph', {}) },
          { upTo: 10, id: 'stinking-cloud', casts: cast('stinking-cloud', {}) },
        ],
      },
    },
    { upTo: 55, id: 'awed', casts: own('awed-longer'), on: 'self' },
    { upTo: 60, id: 'butterflies' },
    {
      upTo: 65,
      id: 'pulled',
      again: {
        sides: 4,
        entries: [
          { upTo: 1, id: 'acid', casts: own('acid') },
          { upTo: 2, id: 'alchemists-fire', casts: own('alchemists-fire') },
          { upTo: 3, id: 'crowbar', casts: own('crowbar') },
          { upTo: 4, id: 'torch', casts: own('torch') },
        ],
      },
    },
    { upTo: 70, id: 'sick', casts: own('sick'), on: 'self' },
    { upTo: 75, id: 'petrified', casts: own('petrified'), on: 'self' },
    {
      upTo: 80,
      id: 'pulled',
      again: {
        sides: 4,
        entries: [
          { upTo: 1, id: 'dagger' },
          { upTo: 2, id: 'rope', casts: own('rope') },
          { upTo: 3, id: 'caltrops', casts: own('caltrops') },
          { upTo: 4, id: 'gem' },
        ],
      },
    },
    {
      upTo: 85,
      id: 'creature',
      again: {
        sides: 4,
        entries: [
          { upTo: 1, id: 'camel', casts: own('camel'), on: 'self' },
          { upTo: 2, id: 'constrictor-snake', casts: own('constrictor-snake'), on: 'self' },
          { upTo: 3, id: 'elephant', casts: own('elephant'), on: 'self' },
          { upTo: 4, id: 'mule', casts: own('mule'), on: 'self' },
        ],
      },
    },
    { upTo: 90, id: 'bats', casts: own('bats'), on: 'self' },
    { upTo: 95, id: 'portal' },
    { upTo: 100, id: 'treasure' },
  ],
};

/** What a bean out of the bag brings up a minute after it was planted and watered, by the edition. */
const OF_THE_BEANS: Readonly<Record<RulesEdition, WonderTable>> = {
  '5.1': {
    sides: 100,
    entries: [
      { upTo: 1, id: 'toadstools' },
      { upTo: 10, id: 'geyser' },
      {
        upTo: 20,
        id: 'treant',
        again: {
          sides: 2,
          entries: [
            { upTo: 1, id: 'treant-evil', casts: own('treant') },
            { upTo: 2, id: 'treant-calm' },
          ],
        },
      },
      { upTo: 30, id: 'statue' },
      { upTo: 40, id: 'campfire' },
      { upTo: 50, id: 'shriekers', casts: own('shriekers') },
      { upTo: 60, id: 'toads' },
      { upTo: 70, id: 'bulette', casts: own('bulette') },
      { upTo: 80, id: 'fruit-tree' },
      { upTo: 90, id: 'eggs' },
      { upTo: 99, id: 'pyramid' },
      { upTo: 100, id: 'beanstalk' },
    ],
  },
  '5.2.1': {
    sides: 100,
    entries: [
      { upTo: 1, id: 'toadstools' },
      { upTo: 10, id: 'geyser' },
      {
        upTo: 20,
        id: 'treant',
        again: {
          sides: 2,
          entries: [
            { upTo: 1, id: 'treant-evil', casts: own('treant') },
            { upTo: 2, id: 'treant-calm' },
          ],
        },
      },
      { upTo: 30, id: 'statue' },
      { upTo: 40, id: 'campfire' },
      { upTo: 50, id: 'shriekers', casts: own('shriekers') },
      { upTo: 60, id: 'toads' },
      { upTo: 70, id: 'bulette', casts: own('bulette') },
      { upTo: 80, id: 'fruit-tree' },
      { upTo: 90, id: 'eggs' },
      { upTo: 95, id: 'pyramid' },
      { upTo: 100, id: 'beanstalk' },
    ],
  },
};

/** What each of the patches of a robe that no other robe need have turns into. */
const OF_THE_ROBE: WonderTable = {
  sides: 100,
  entries: [
    { upTo: 8, id: 'gold' },
    { upTo: 15, id: 'coffer' },
    { upTo: 22, id: 'iron-door' },
    { upTo: 30, id: 'jewels' },
    { upTo: 44, id: 'ladder', casts: own('ladder') },
    { upTo: 51, id: 'horse', casts: own('horse'), on: 'self' },
    { upTo: 59, id: 'pit' },
    { upTo: 68, id: 'potions', casts: own('potions') },
    { upTo: 75, id: 'rowboat' },
    { upTo: 83, id: 'scroll' },
    { upTo: 90, id: 'mastiffs', casts: own('mastiffs'), on: 'self' },
    { upTo: 96, id: 'window' },
    { upTo: 100, id: 'ram', casts: own('ram') },
  ],
};

/** The creatures a deck of illusions has images of, with how many feet across each image is, in the order of the cards. */
type Pictured = readonly (readonly [creature: string, feet: 5 | 10 | 15])[];
const OLDER_CARDS: Pictured = [
  ['adult-red-dragon', 15],
  ['knight', 5],
  ['succubus-incubus', 5],
  ['druid', 5],
  ['cloud-giant', 15],
  ['ettin', 10],
  ['bugbear', 5],
  ['goblin', 5],
  ['beholder', 10],
  ['archmage', 5],
  ['night-hag', 5],
  ['assassin', 5],
  ['fire-giant', 15],
  ['oni', 10],
  ['gnoll', 5],
  ['kobold', 5],
  ['lich', 5],
  ['priest', 5],
  ['medusa', 5],
  ['veteran', 5],
  ['frost-giant', 15],
  ['troll', 10],
  ['hobgoblin', 5],
  ['goblin', 5],
  ['iron-golem', 10],
  ['bandit-captain', 5],
  ['erinyes', 5],
  ['berserker', 5],
  ['hill-giant', 15],
  ['ogre', 10],
  ['orc', 5],
  ['kobold', 5],
  ['yourself', 5],
  ['yourself', 5],
];
const NEWER_CARDS: Pictured = [
  ['adult-red-dragon', 15],
  ['archmage', 5],
  ['assassin', 5],
  ['bandit-captain', 5],
  ['basilisk', 5],
  ['berserker', 5],
  ['bugbear-warrior', 5],
  ['cloud-giant', 15],
  ['druid', 5],
  ['erinyes', 5],
  ['ettin', 10],
  ['fire-giant', 15],
  ['frost-giant', 15],
  ['gnoll-warrior', 5],
  ['goblin-warrior', 5],
  ['guardian-naga', 10],
  ['hill-giant', 15],
  ['hobgoblin-warrior', 5],
  ['incubus', 5],
  ['iron-golem', 10],
  ['knight', 5],
  ['kobold-warrior', 5],
  ['lich', 5],
  ['medusa', 5],
  ['night-hag', 5],
  ['ogre', 10],
  ['oni', 10],
  ['priest', 5],
  ['succubus', 5],
  ['troll', 10],
  ['warrior-veteran', 5],
  ['wyvern', 10],
];

/** What a deck of illusions has an image of, by the edition: one card as likely as another, or three faces for each. */
const OF_THE_CARDS: Readonly<Record<RulesEdition, WonderTable>> = {
  '5.1': {
    sides: OLDER_CARDS.length,
    entries: OLDER_CARDS.map(([id, feet], at) => ({ upTo: at + 1, id, casts: own(`image-${feet}`) })),
  },
  '5.2.1': {
    sides: 100,
    entries: [
      ...NEWER_CARDS.map(([id, feet], at) => ({ upTo: (at + 1) * 3, id, casts: own(`image-${feet}`) })),
      { upTo: 100, id: 'yourself', casts: own('image-5') },
    ],
  },
};

/** What has a table of its own a die is thrown on as it is used, by its name. */
export type WonderSort = 'wand' | 'hat' | 'beans' | 'patches' | 'cards';

/** The table a thing has thrown on as it is used. */
export function wondersOf(sort: WonderSort, edition: RulesEdition): WonderTable {
  switch (sort) {
    case 'hat':
      return OF_THE_HAT;
    case 'beans':
      return OF_THE_BEANS[edition];
    case 'patches':
      return OF_THE_ROBE;
    case 'cards':
      return OF_THE_CARDS[edition];
    case 'wand':
      return OF_THE_WAND[edition];
  }
}

const NO_SPELL = { level: 0, school: 'conjuration', cast: 'action', notSpell: true, text: '' } as const;
/** Something done to whoever used the thing, with no save. */
const SELF = { ...NO_SPELL, range: 0, lasts: 0, kind: 'save', save: 'con', sure: true, targets: 1 } as const;

type Told = Omit<Spell, 'id' | 'name'>;

/** A creature that comes up near a place, under nobody, or against whoever brought it. */
function comes(id: string, hours: number, more: Partial<NonNullable<Spell['summon']>> = {}, count = 1): Told {
  return {
    ...NO_SPELL,
    range: 120,
    lasts: hours * 600,
    kind: 'summon',
    summon: { ways: [{ count, ids: [id] }], idle: true, ...more },
  };
}

/** Something plain that comes to hand, one of it, among what the party has. */
function pulled(goods: string): Told {
  return { ...NO_SPELL, range: 0, lasts: 0, kind: 'works', works: { does: 'yields', goods } };
}

/** The image of a creature that comes up over a card where that was thrown, and may be moved about it. */
function pictured(feet: number): Told {
  return {
    ...NO_SPELL,
    school: 'illusion',
    range: 30,
    lasts: ROUNDS_WITHOUT_END,
    kind: 'zone',
    area: { shape: 'cube', size: feet, range: 30 },
    illusory: 'image',
    stays: { as: 'zone', moves: { feet: 30, within: 120, as: 'action' } },
  };
}

/** What those tables have that is no spell of the books, by the name of each. */
const DEEDS: Readonly<Record<string, (edition: RulesEdition) => Told>> = {
  awed: () => ({ ...SELF, fail: { conditions: [{ is: 'stunned', until: 'sourceStart' }] } }),
  'awed-longer': () => ({ ...SELF, fail: { conditions: [{ is: 'stunned', until: 'sourceEnd' }] } }),
  ache: () => ({ ...SELF, fail: { damage: [{ dice: '1d6', type: 'psychic' }] } }),
  sick: () => ({ ...SELF, fail: { conditions: [{ is: 'poisoned', until: 'hour' }] } }),
  petrified: () => ({ ...SELF, fail: { conditions: [{ is: 'petrified', until: 'sourceEnd' }] } }),
  rain: (edition) => ({
    ...NO_SPELL,
    range: 120,
    lasts: edition === '5.1' ? 1 : 10,
    kind: 'zone',
    area: { shape: 'sphere', size: 60, range: 120 },
    stays: { as: 'zone' },
    obscures: 'light',
    douses: 'open',
  }),
  butterflies: () => ({
    ...NO_SPELL,
    range: 120,
    lasts: 100,
    kind: 'zone',
    area: { shape: 'sphere', size: 30, range: 120 },
    stays: { as: 'zone' },
    obscures: 'heavy',
  }),
  gems: () => ({
    ...NO_SPELL,
    range: 0,
    lasts: 0,
    kind: 'save',
    save: 'dex',
    sure: true,
    area: { shape: 'line', size: 30, width: 5 },
    parted: { dice: '1d4', times: 10 },
    fail: { damage: [{ dice: '0', type: 'bludgeoning' }] },
  }),
  shimmer: () => ({
    ...NO_SPELL,
    range: 0,
    lasts: 10,
    kind: 'save',
    save: 'con',
    seen: true,
    area: { shape: 'emanation', size: 30, itself: true },
    fail: { conditions: [{ is: 'blinded', until: 'minute', saveEnds: true }] },
  }),
  stone: (edition) => ({
    ...NO_SPELL,
    range: 120,
    lasts: 0,
    kind: 'save',
    save: 'con',
    targets: 1,
    fail: { conditions: [{ is: 'restrained', saveEnds: 'next' }] },
    worse: { conditions: [{ is: 'petrified', until: 'cured' }] },
    ...(edition === '5.1' ? { skipsBy: 5 } : {}),
  }),
  rhinoceros: () => comes('rhinoceros', 1),
  elephant: () => comes('elephant', 1),
  rat: () => comes('rat', 1),
  camel: () => comes('camel', 1),
  'constrictor-snake': () => comes('constrictor-snake', 1),
  mule: () => comes('mule', 1),
  bats: () => comes('swarm-of-bats', 24, { idle: undefined, hostile: true }),
  treant: () => comes('treant', 24, { idle: undefined, hostile: true }),
  bulette: () => comes('bulette', 24, { idle: undefined, hostile: true }),
  shriekers: (edition) => comes(edition === '5.1' ? 'shrieker' : 'shrieker-fungus', 24, {}, edition === '5.1' ? 9 : 3),
  acid: () => pulled('acid'),
  'alchemists-fire': () => pulled('alchemists-fire'),
  crowbar: () => pulled('crowbar'),
  torch: () => pulled('torch'),
  rope: () => pulled('rope'),
  caltrops: () => pulled('caltrops'),
  ladder: () => pulled('ladder'),
  ram: () => pulled('portable-ram'),
  potions: () => ({
    ...NO_SPELL,
    range: 0,
    lasts: 0,
    kind: 'works',
    works: { does: 'yields', goods: 'potion-of-healing', count: 4, pouch: true },
  }),
  horse: () => ({ ...comes('riding-horse', 0, { idle: undefined, tame: true }), lasts: ROUNDS_WITHOUT_END }),
  mastiffs: () => ({ ...comes('mastiff', 0, { idle: undefined }, 2), lasts: ROUNDS_WITHOUT_END }),
  'image-5': () => pictured(5),
  'image-10': () => pictured(10),
  'image-15': () => pictured(15),
};

/** What of those tables something goes by the name of, as a spell only they cast; nothing for anything else. */
export function wonderOf(id: string, edition: RulesEdition): Spell | undefined {
  const what = id.startsWith('wonder-') ? id.slice('wonder-'.length) : '';
  return Object.hasOwn(DEEDS, what) ? { ...DEEDS[what](edition), id, name: id } : undefined;
}
