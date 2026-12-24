import { ARMOUR_SHEETS, isArmourName } from '@axe/domain/rules5e/gear-armour';
import { VIALS } from '@axe/domain/rules5e/poison-vials';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { BARDING } from '@axe/domain/rules5e/tack';

/**
 * Everything the books sell that is no weapon and has no magic in it: the adventuring gear, the tools, the packs, the
 * armour and the poisons, what each costs and weighs by each book, and how much there is in one of it.
 */

/** What stands behind some goods, for a shop to lay them out by and a party to find them under. */
export const GOOD_SORTS = ['gear', 'light', 'tool', 'focus', 'pack', 'armour', 'tack', 'poison', 'junk'] as const;
export type GoodSort = (typeof GOOD_SORTS)[number];

/** Something the books sell, by one of them. */
export interface Good {
  readonly id: string;
  readonly sort: GoodSort;
  /** What one costs, in copper pieces, and weighs, in pounds. */
  readonly cost: number;
  readonly weight: number;
  /** How many uses there are in one, for what is used up a use at a time: it is counted by those. */
  readonly uses?: number;
  /** How many come in one sale of it, for what is sold by the bundle. */
  readonly bundle?: number;
}

/** What one book has of something: its cost, in copper pieces, and its weight, in pounds. */
type Priced = readonly [cost: number, weight: number];
/** Something as both books have it, the older first, and nothing for a book that has it not. */
type Row = readonly [older: Priced | null, newer?: Priced | null];

const CP = 1;
const SP = 10;
const GP = 100;

/** A row for what both books have for the same. */
const both = (cost: number, weight: number): Row => [
  [cost, weight],
  [cost, weight],
];

const GEAR = {
  abacus: [[2 * GP, 2]],
  acid: both(25 * GP, 1),
  'alchemists-fire': both(50 * GP, 1),
  antitoxin: both(50 * GP, 0),
  backpack: both(2 * GP, 5),
  'ball-bearings': both(GP, 2),
  barrel: both(2 * GP, 70),
  basket: both(4 * SP, 2),
  bedroll: both(GP, 7),
  bell: both(GP, 0),
  blanket: both(5 * SP, 3),
  'block-and-tackle': both(GP, 5),
  book: both(25 * GP, 5),
  bottle: both(2 * GP, 2),
  bucket: both(5 * CP, 2),
  caltrops: both(GP, 2),
  'bolt-case': both(GP, 1),
  'map-case': both(GP, 1),
  chain: both(5 * GP, 10),
  chalk: [[CP, 0]],
  chest: both(5 * GP, 25),
  'clockwork-parts': [[10 * GP, 0]],
  'climbers-kit': both(25 * GP, 12),
  'common-clothes': [[5 * SP, 3]],
  costume: both(5 * GP, 4),
  'fine-clothes': both(15 * GP, 6),
  'travelers-clothes': both(2 * GP, 4),
  'component-pouch': both(25 * GP, 2),
  crowbar: both(2 * GP, 5),
  'fishing-tackle': [[GP, 4]],
  flask: both(2 * CP, 1),
  'grappling-hook': both(2 * GP, 4),
  hammer: [[GP, 3]],
  sledgehammer: [[2 * GP, 10]],
  'healers-kit': both(5 * GP, 3),
  'holy-water': both(25 * GP, 1),
  hourglass: [[25 * GP, 1]],
  'hunting-trap': both(5 * GP, 25),
  ink: both(10 * GP, 0),
  'ink-pen': both(2 * CP, 0),
  jug: both(2 * CP, 4),
  ladder: both(SP, 25),
  lock: both(10 * GP, 1),
  'magnifying-glass': both(100 * GP, 0),
  manacles: both(2 * GP, 6),
  map: [null, [GP, 0]],
  'mess-kit': [[2 * SP, 1]],
  mirror: both(5 * GP, 0.5),
  net: [null, [GP, 3]],
  oil: both(SP, 1),
  paper: both(2 * SP, 0),
  parchment: both(SP, 0),
  perfume: both(5 * GP, 0),
  'miners-pick': [[2 * GP, 10]],
  piton: [[5 * CP, 0.25]],
  pole: both(5 * CP, 7),
  'iron-pot': both(2 * GP, 10),
  pouch: both(5 * SP, 1),
  quiver: both(GP, 1),
  'portable-ram': both(4 * GP, 35),
  rations: both(5 * SP, 2),
  robe: both(GP, 4),
  rope: [
    [GP, 10],
    [GP, 5],
  ],
  'silk-rope': [[10 * GP, 5]],
  sack: both(CP, 0.5),
  scale: [[5 * GP, 3]],
  'sealing-wax': [[5 * SP, 0]],
  shovel: both(2 * GP, 5),
  'signal-whistle': both(5 * CP, 0),
  'signet-ring': [[5 * GP, 0]],
  soap: [[2 * CP, 0]],
  spellbook: [[50 * GP, 3]],
  'iron-spikes': both(GP, 5),
  spyglass: both(1000 * GP, 1),
  string: [null, [SP, 0]],
  tent: both(2 * GP, 20),
  tinderbox: both(5 * SP, 1),
  vial: both(GP, 0),
  waterskin: both(2 * SP, 5),
  whetstone: [[CP, 1]],
} as const satisfies Record<string, Row>;

/** What sheds light by burning, and what it does so in. */
const LIGHTS = {
  candle: both(CP, 0),
  lamp: both(5 * SP, 1),
  'bullseye-lantern': both(10 * GP, 2),
  'hooded-lantern': both(5 * GP, 2),
  torch: both(CP, 1),
} as const satisfies Record<string, Row>;

const TOOLS = {
  'alchemists-supplies': both(50 * GP, 8),
  'brewers-supplies': both(20 * GP, 9),
  'calligraphers-supplies': both(10 * GP, 5),
  'carpenters-tools': both(8 * GP, 6),
  'cartographers-tools': both(15 * GP, 6),
  'cobblers-tools': both(5 * GP, 5),
  'cooks-utensils': both(GP, 8),
  'glassblowers-tools': both(30 * GP, 5),
  'jewelers-tools': both(25 * GP, 2),
  'leatherworkers-tools': both(5 * GP, 5),
  'masons-tools': both(10 * GP, 8),
  'painters-supplies': both(10 * GP, 5),
  'potters-tools': both(10 * GP, 3),
  'smiths-tools': both(20 * GP, 8),
  'tinkers-tools': both(50 * GP, 10),
  'weavers-tools': both(GP, 5),
  'woodcarvers-tools': both(GP, 5),
  bagpipes: both(30 * GP, 6),
  drum: both(6 * GP, 3),
  dulcimer: both(25 * GP, 10),
  flute: both(2 * GP, 1),
  horn: both(3 * GP, 2),
  lute: both(35 * GP, 2),
  lyre: both(30 * GP, 2),
  'pan-flute': both(12 * GP, 2),
  shawm: both(2 * GP, 1),
  viol: both(30 * GP, 1),
  'disguise-kit': both(25 * GP, 3),
  'forgery-kit': both(15 * GP, 5),
  'herbalism-kit': both(5 * GP, 3),
  'navigators-tools': both(25 * GP, 2),
  'poisoners-kit': both(50 * GP, 2),
  'thieves-tools': both(25 * GP, 1),
  'dice-set': both(SP, 0),
  'dragonchess-set': [null, [GP, 0]],
  'playing-cards': both(5 * SP, 0),
  'three-dragon-ante': [null, [GP, 0]],
} as const satisfies Record<string, Row>;

/** What spells are cast through. */
const FOCI = {
  'crystal-focus': both(10 * GP, 1),
  'orb-focus': both(20 * GP, 3),
  'rod-focus': both(10 * GP, 2),
  'staff-focus': both(5 * GP, 4),
  'wand-focus': both(10 * GP, 1),
  'mistletoe-focus': both(GP, 0),
  'totem-focus': [[GP, 0]],
  'wooden-staff-focus': both(5 * GP, 4),
  'yew-wand-focus': both(10 * GP, 1),
  'holy-amulet': both(5 * GP, 1),
  'holy-emblem': both(5 * GP, 0),
  'holy-reliquary': both(5 * GP, 2),
} as const satisfies Record<string, Row>;

/** What an animal is ridden and fed with; a saddle has the bit and the bridle with it by the newer book. */
const TACK = {
  'bit-and-bridle': [[2 * GP, 1]],
  feed: both(5 * CP, 10),
  'saddle-exotic': both(60 * GP, 40),
  'saddle-military': both(20 * GP, 30),
  'saddle-pack': [[5 * GP, 15]],
  'saddle-riding': both(10 * GP, 25),
  saddlebags: [[4 * GP, 8]],
} satisfies Readonly<Record<string, Row>>;

/**
 * The armour made for an animal: any there is, for four times what it costs made for people, and twice as heavy.
 */
const BARDINGS: Readonly<Record<string, Row>> = Object.fromEntries(
  Object.entries(ARMOUR_SHEETS).flatMap(([id, row]) =>
    isArmourName(id) ? [[`${BARDING}${id}`, madeForAnimals(row)]] : []
  )
);

function madeForAnimals([older, newer]: Row): Row {
  const made = (one: Priced | null): Priced | null => one && [one[0] * 4, one[1] * 2];
  return newer === undefined ? [made(older)] : [made(older), made(newer)];
}

/** What only comes in a pack, and is sold by itself by neither book. */
const JUNK = {
  'alms-box': [[0, 0]],
  incense: [[0, 0]],
  censer: [[0, 0]],
  vestments: [[0, 0]],
  sand: [[0, 0]],
  'small-knife': [[0, 0]],
  'pack-string': [[0, 0]],
} as const satisfies Record<string, Row>;

/** What a flower against rotting eyes goes by, which nobody sells: it grows in swamps. */
const FOUND = { eyebright: [[0, 0]] } as const satisfies Record<string, Row>;

const PACK_COSTS = {
  'burglars-pack': both(16 * GP, 0),
  'diplomats-pack': both(39 * GP, 0),
  'dungeoneers-pack': both(12 * GP, 0),
  'entertainers-pack': both(40 * GP, 0),
  'explorers-pack': both(10 * GP, 0),
  'priests-pack': [
    [19 * GP, 0],
    [33 * GP, 0],
  ],
  'scholars-pack': both(40 * GP, 0),
} as const satisfies Record<string, Row>;
export type PackId = keyof typeof PACK_COSTS;

/** So many of each of some goods, by what they go by. */
export type Goods = Readonly<Record<string, number>>;

/** What is in each pack, by each book. */
const PACKS: Readonly<Record<RulesEdition, Readonly<Record<PackId, Goods>>>> = {
  '5.1': {
    'burglars-pack': {
      backpack: 1,
      'ball-bearings': 1,
      'pack-string': 1,
      bell: 1,
      candle: 5,
      crowbar: 1,
      hammer: 1,
      piton: 10,
      'hooded-lantern': 1,
      oil: 2,
      rations: 5,
      tinderbox: 1,
      waterskin: 1,
      rope: 1,
    },
    'diplomats-pack': {
      chest: 1,
      'map-case': 2,
      'fine-clothes': 1,
      ink: 1,
      'ink-pen': 1,
      lamp: 1,
      oil: 2,
      paper: 5,
      perfume: 1,
      'sealing-wax': 1,
      soap: 1,
    },
    'dungeoneers-pack': {
      backpack: 1,
      crowbar: 1,
      hammer: 1,
      piton: 10,
      torch: 10,
      tinderbox: 1,
      rations: 10,
      waterskin: 1,
      rope: 1,
    },
    'entertainers-pack': {
      backpack: 1,
      bedroll: 1,
      costume: 2,
      candle: 5,
      rations: 5,
      waterskin: 1,
      'disguise-kit': 1,
    },
    'explorers-pack': {
      backpack: 1,
      bedroll: 1,
      'mess-kit': 1,
      tinderbox: 1,
      torch: 10,
      rations: 10,
      waterskin: 1,
      rope: 1,
    },
    'priests-pack': {
      backpack: 1,
      blanket: 1,
      candle: 10,
      tinderbox: 1,
      'alms-box': 1,
      incense: 2,
      censer: 1,
      vestments: 1,
      rations: 2,
      waterskin: 1,
    },
    'scholars-pack': { backpack: 1, book: 1, ink: 1, 'ink-pen': 1, parchment: 10, sand: 1, 'small-knife': 1 },
  },
  '5.2.1': {
    'burglars-pack': {
      backpack: 1,
      'ball-bearings': 1,
      bell: 1,
      candle: 10,
      crowbar: 1,
      'hooded-lantern': 1,
      oil: 7,
      rations: 5,
      rope: 1,
      tinderbox: 1,
      waterskin: 1,
    },
    'diplomats-pack': {
      chest: 1,
      'fine-clothes': 1,
      ink: 1,
      'ink-pen': 5,
      lamp: 1,
      'map-case': 2,
      oil: 4,
      paper: 5,
      parchment: 5,
      perfume: 1,
      tinderbox: 1,
    },
    'dungeoneers-pack': {
      backpack: 1,
      caltrops: 1,
      crowbar: 1,
      oil: 2,
      rations: 10,
      rope: 1,
      tinderbox: 1,
      torch: 10,
      waterskin: 1,
    },
    'entertainers-pack': {
      backpack: 1,
      bedroll: 1,
      bell: 1,
      'bullseye-lantern': 1,
      costume: 3,
      mirror: 1,
      oil: 8,
      rations: 9,
      tinderbox: 1,
      waterskin: 1,
    },
    'explorers-pack': {
      backpack: 1,
      bedroll: 1,
      oil: 2,
      rations: 10,
      rope: 1,
      tinderbox: 1,
      torch: 10,
      waterskin: 1,
    },
    'priests-pack': { backpack: 1, blanket: 1, 'holy-water': 1, lamp: 1, rations: 7, robe: 1, tinderbox: 1 },
    'scholars-pack': { backpack: 1, book: 1, ink: 1, 'ink-pen': 1, lamp: 1, oil: 10, parchment: 10, tinderbox: 1 },
  },
};

/** How many uses there are in one of what is used up so, and how many come at once of what is sold by the bundle. */
const USES: Goods = { 'healers-kit': 10 };
const BUNDLES: Goods = { 'iron-spikes': 10 };

/** Something either book sells, by what it goes by. */
export type GearId =
  | keyof typeof GEAR
  | keyof typeof LIGHTS
  | keyof typeof TOOLS
  | keyof typeof FOCI
  | keyof typeof TACK
  | keyof typeof JUNK
  | keyof typeof FOUND;

const TABLE: readonly (readonly [GoodSort, Readonly<Record<string, Row>>])[] = [
  ['gear', GEAR],
  ['light', LIGHTS],
  ['tool', TOOLS],
  ['focus', FOCI],
  ['pack', PACK_COSTS],
  ['armour', ARMOUR_SHEETS],
  ['tack', { ...TACK, ...BARDINGS }],
  ['poison', VIALS],
  ['junk', { ...JUNK, ...FOUND }],
];

function readBy(edition: RulesEdition): ReadonlyMap<string, Good> {
  const at = edition === '5.1' ? 0 : 1;
  const all = TABLE.flatMap(([sort, rows]) =>
    Object.entries(rows).flatMap(([id, row]): Good[] => {
      const priced = row[at];
      if (!priced) return [];
      const [cost, weight] = priced;
      const uses = USES[id] === undefined ? {} : { uses: USES[id] };
      return [{ id, sort, cost, weight, ...uses, ...(BUNDLES[id] === undefined ? {} : { bundle: BUNDLES[id] }) }];
    })
  );
  const known = new Map(all.map((one) => [one.id, one]));
  for (const [id, goods] of Object.entries(PACKS[edition])) {
    const weight = Object.entries(goods).reduce((sum, [each, count]) => sum + weightIn(known.get(each), count), 0);
    known.set(id, { ...known.get(id)!, weight });
  }
  return known;
}

const BY_ID: Readonly<Record<RulesEdition, ReadonlyMap<string, Good>>> = {
  '5.1': readBy('5.1'),
  '5.2.1': readBy('5.2.1'),
};

/** Something a book sells, by what it goes by, or nothing for what it does not have. */
export function goodOf(id: string, edition: RulesEdition): Good | undefined {
  return BY_ID[edition].get(id);
}

/** Everything a book sells, in the order of its tables; what comes in packs alone is not among it. */
export function goodsOf(edition: RulesEdition): readonly Good[] {
  return [...BY_ID[edition].values()].filter(({ sort }) => sort !== 'junk');
}

/** What nobody sells, but whoever runs an adventure may have be found. */
export const FOUND_ONLY: readonly string[] = Object.keys(FOUND);

/** What so many of something weigh, one that is used up by the use as much as it does whole till the last of them. */
export function weightIn(good: Good | undefined, count: number): number {
  if (!good) return 0;
  const { weight, uses, bundle } = good;
  if (bundle !== undefined) return (weight * count) / bundle;
  return weight * (uses === undefined ? count : Math.ceil(count / uses));
}

/** Whether something is a pack, of which nothing is left once it is unpacked but what was in it. */
export function isPack(id: string): id is PackId {
  return Object.hasOwn(PACK_COSTS, id);
}

/**
 * What so many of something come to once somebody has them: what is in it for a pack, all its uses for what is used up
 * so, every piece for what is sold by the bundle, and itself for anything else.
 */
export function unpacked(id: string, edition: RulesEdition, count = 1): Goods {
  if (isPack(id)) return times(PACKS[edition][id], count, edition);
  const { uses = 1, bundle = 1 } = goodOf(id, edition) ?? {};
  return { [id]: count * uses * bundle };
}

function times(goods: Goods, count: number, edition: RulesEdition): Goods {
  return Object.fromEntries(
    Object.entries(goods).map(([id, each]) => [id, each * count * (goodOf(id, edition)?.uses ?? 1)])
  );
}

/** Some goods and others put together. */
export function allOf(...many: readonly (Goods | undefined)[]): Goods {
  const all: Record<string, number> = {};
  for (const goods of many)
    for (const [id, count] of Object.entries(goods ?? {})) if (count > 0) all[id] = (all[id] ?? 0) + count;
  return all;
}

/** Some goods with so many of one taken out, or nothing where there are not so many. */
export function without(goods: Goods, id: string, count = 1): Goods | undefined {
  const { [id]: had = 0, ...others } = goods;
  if (had < count) return undefined;
  return had > count ? { ...others, [id]: had - count } : others;
}

/** How many there are of something among some goods. */
export function countOf(goods: Goods | undefined, id: string): number {
  return goods && Object.hasOwn(goods, id) ? goods[id] : 0;
}
