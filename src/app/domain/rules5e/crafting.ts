import type { Battle } from '@axe/domain/rules5e/battle';
import { clothed } from '@axe/domain/rules5e/clothing';
import { goodOf } from '@axe/domain/rules5e/gear-goods';
import { castsOfOwn, type GearPlace, RARITIES, type Rarity } from '@axe/domain/rules5e/gear-kit';
import { itemSpellOf } from '@axe/domain/rules5e/item-spells';
import {
  clothesAmong,
  curseOn,
  gearOf,
  type MagicItem,
  magicItemOf,
  placeOf,
  potionsOf,
  scrollOf,
  withGear,
} from '@axe/domain/rules5e/magic-items';
import type { Tool } from '@axe/domain/rules5e/proficiencies';
import type { Creature, RulesEdition, Spell } from '@axe/domain/rules5e/rules-data';
import { needsOf, setAside } from '@axe/domain/rules5e/spell-materials';
import {
  ammoWare,
  costBeneath,
  isUsedUp,
  kindOfShot,
  magicWare,
  type Market,
  wareOf,
  weaponWare,
} from '@axe/domain/rules5e/wares';
import {
  AMMO_KINDS,
  type AmmoKind,
  heldAs,
  type WeaponId,
  weaponNamed,
  WEAPONS,
  type WeaponSheet,
} from '@axe/domain/rules5e/weapons';
import { clothesOf } from '@axe/domain/rules5e/wearing';

/**
 * What adventurers make by the day between adventures: weapons, ammunition and other goods with no magic in them and
 * potions of healing by both books, and by the newer one scrolls of the spells they have ready and other things of magic.
 */

const GP = 100;

/** What each tool makes, by the newer book, and for the goods of the older alone what its tools would be. */
const MADE_WITH: Partial<Readonly<Record<Tool, readonly string[]>>> = {
  'alchemists-supplies': ['acid', 'alchemists-fire', 'component-pouch', 'oil', 'paper', 'perfume', 'soap'],
  'brewers-supplies': ['antitoxin'],
  'calligraphers-supplies': ['ink', 'book', 'spellbook', 'sealing-wax'],
  'carpenters-tools': ['barrel', 'chest', 'ladder', 'pole', 'portable-ram', 'torch', 'abacus'],
  'cartographers-tools': ['map'],
  'cobblers-tools': ['climbers-kit'],
  'cooks-utensils': ['rations'],
  'disguise-kit': ['costume'],
  'glassblowers-tools': ['bottle', 'magnifying-glass', 'spyglass', 'vial', 'hourglass'],
  'herbalism-kit': ['antitoxin', 'candle', 'healers-kit'],
  'jewelers-tools': [
    'crystal-focus',
    'orb-focus',
    'rod-focus',
    'staff-focus',
    'wand-focus',
    'holy-amulet',
    'holy-emblem',
    'holy-reliquary',
    'signet-ring',
  ],
  'leatherworkers-tools': [
    'hide',
    'leather',
    'studded-leather',
    'backpack',
    'bolt-case',
    'map-case',
    'parchment',
    'pouch',
    'quiver',
    'waterskin',
  ],
  'masons-tools': ['block-and-tackle', 'whetstone', 'chalk'],
  'painters-supplies': [
    'mistletoe-focus',
    'totem-focus',
    'wooden-staff-focus',
    'yew-wand-focus',
    'holy-amulet',
    'holy-emblem',
    'holy-reliquary',
  ],
  'poisoners-kit': ['basic-poison'],
  'potters-tools': ['jug', 'lamp'],
  'smiths-tools': [
    'chain-shirt',
    'scale-mail',
    'breastplate',
    'half-plate',
    'ring-mail',
    'chain-mail',
    'splint',
    'plate',
    'shield',
    'ball-bearings',
    'bucket',
    'caltrops',
    'chain',
    'crowbar',
    'grappling-hook',
    'iron-pot',
    'iron-spikes',
    'hammer',
    'sledgehammer',
    'miners-pick',
    'piton',
  ],
  'tinkers-tools': [
    'bell',
    'bullseye-lantern',
    'flask',
    'hooded-lantern',
    'hunting-trap',
    'lock',
    'manacles',
    'mirror',
    'shovel',
    'signal-whistle',
    'tinderbox',
    'mess-kit',
    'scale',
  ],
  'weavers-tools': [
    'padded',
    'basket',
    'bedroll',
    'blanket',
    'fine-clothes',
    'net',
    'robe',
    'rope',
    'silk-rope',
    'sack',
    'string',
    'tent',
    'travelers-clothes',
    'common-clothes',
  ],
  'woodcarvers-tools': [
    'crystal-focus',
    'orb-focus',
    'rod-focus',
    'staff-focus',
    'wand-focus',
    'mistletoe-focus',
    'totem-focus',
    'wooden-staff-focus',
    'yew-wand-focus',
    'ink-pen',
    'fishing-tackle',
  ],
};

/** What weapons are made with that are not of the kind most of their sort are, which a smith makes, or a carver of wood. */
const ARMED_WITH: Partial<Readonly<Record<WeaponId, readonly Tool[]>>> = {
  club: ['carpenters-tools', 'woodcarvers-tools'],
  greatclub: ['carpenters-tools', 'woodcarvers-tools'],
  quarterstaff: ['carpenters-tools', 'woodcarvers-tools'],
  whip: ['leatherworkers-tools'],
  sling: ['leatherworkers-tools'],
  net: ['weavers-tools'],
  musket: ['tinkers-tools'],
  pistol: ['tinkers-tools'],
};
const SMITHS: readonly Tool[] = ['smiths-tools'];
const CARVERS: readonly Tool[] = ['woodcarvers-tools'];

/** What each kind of ammunition is made with. */
const SHOT_WITH: Readonly<Record<AmmoKind, readonly Tool[]>> = {
  arrow: CARVERS,
  bolt: CARVERS,
  needle: CARVERS,
  stone: SMITHS,
  bullet: SMITHS,
};

/** The kit potions of healing are brewed with, what a dose is worth, and its materials. */
const BREWED_WITH: Tool = 'herbalism-kit';
const HEALING = 'potion-of-healing';
const HEALING_COST = 50 * GP;

/** How much of the worth of a thing gets done in a day, by each book. */
const WORTH_A_DAY: Readonly<Record<RulesEdition, number>> = { '5.1': 5 * GP, '5.2.1': 10 * GP };
/** The most of something cheap made in a day, for a day is worth so much of it by the older book. */
const MOST_A_DAY = 20;

/** The days a scroll takes and its cost in gold, by the level of its spell. */
const SCROLLS: readonly (readonly [days: number, gold: number])[] = [
  [1, 15],
  [1, 25],
  [3, 100],
  [5, 150],
  [10, 1000],
  [25, 1500],
  [40, 10_000],
  [50, 12_500],
  [60, 15_000],
  [120, 50_000],
];

/** The days something else of magic takes and its cost in gold, by how hard it is to come by. */
const MAGIC: Partial<Readonly<Record<Rarity, readonly [days: number, gold: number]>>> = {
  common: [5, 50],
  uncommon: [10, 200],
  rare: [50, 2000],
  veryRare: [125, 20_000],
  legendary: [250, 100_000],
};

const ARCANA = 'arcana';
const WRITES: Tool = 'calligraphers-supplies';

/** How likely it is that there is what something magic is made of, in a hundred, in a city and anywhere else. */
const FOUND_IN: Readonly<Record<Market, number>> = { none: 25, town: 25, city: 75, wondrous: 75 };
/** How many make one thing together by the newer book: whoever makes it, and one to help. */
const TWO = 2;

/**
 * The tools for what is of magic and worn or held, any of them, but for weapons, which each have their own; those of a
 * tinker for the rest.
 */
const WORN_WITH: Partial<Readonly<Record<GearPlace, readonly Tool[]>>> = {
  armour: ['smiths-tools', 'leatherworkers-tools', 'weavers-tools'],
  shield: ['smiths-tools', 'woodcarvers-tools'],
  ring: ['jewelers-tools'],
  hand: ['woodcarvers-tools'],
  cloak: ['weavers-tools', 'tinkers-tools'],
  body: ['weavers-tools', 'tinkers-tools'],
  feet: ['cobblers-tools', 'leatherworkers-tools', 'tinkers-tools'],
  hooves: ['smiths-tools', 'tinkers-tools'],
  hands: ['leatherworkers-tools', 'tinkers-tools'],
  belt: ['leatherworkers-tools', 'tinkers-tools'],
  neck: ['jewelers-tools', 'tinkers-tools'],
  head: ['jewelers-tools', 'tinkers-tools'],
};
const POTION_WITH: readonly Tool[] = ['alchemists-supplies', 'herbalism-kit'];
const TINKERS: readonly Tool[] = ['tinkers-tools'];
/** The suits of magic no tailor or tanner has a hand in, all of metal as they are. */
const FORGED: readonly string[] = ['adamantine-armour', 'mithral-armour', 'elven-chain', 'dragon-scale-mail'];
/** What is carved whatever else it is, and what is drunk or spread on something, by how their names begin. */
const CARVED = /^(rod|staff|wand)-/;
const BREWED = /^(potion|oil)-/;
/** The ropes of magic, which are ropes to begin with. */
const ROPES = /^rope-/;
const ROPED_WITH: readonly Tool[] = ['weavers-tools', 'tinkers-tools'];

/**
 * What is made: a weapon or ammunition, some other of the goods of the party, or something of magic for its pouch. What
 * a weapon or ammunition goes by is as in a shop (see `wareOf`).
 */
export type MadeAs = 'good' | 'arms' | 'item';

/** Something somebody may make, and what it takes: the days for one alone, and the materials, in copper pieces. */
export interface Making {
  readonly id: string;
  readonly as: MadeAs;
  /** How many come of it at once, in the uses they are counted by. */
  readonly count: number;
  readonly days: number;
  readonly cost: number;
  /** The level of the spell it is a scroll of. */
  readonly level?: number;
  /** How many may work at one of it together; any number of them where nothing is said. */
  readonly hands?: number;
  /** How likely it is, in a hundred, that its materials are to be had whenever one of it is begun; sure otherwise. */
  readonly chance?: number;
}

/**
 * What is asked of a board for what is made on it: the book, what tools the party has, and who there is to use it; and
 * what kind of place that is in, a town where nothing is said.
 */
export type Workshop = Pick<Battle, 'edition' | 'goods' | 'spellOf' | 'fighters'> & { readonly market?: Market };

/** Everything somebody may make as things stand, by what it can do and with what tools the party has. */
export function makingsOf(shop: Workshop, creature: Creature): Making[] {
  return [
    ...goodsMade(shop, creature),
    ...armsMade(shop, creature),
    ...brewed(shop, creature),
    ...(shop.edition === '5.2.1' ? [...scribed(shop, creature), ...wrought(shop, creature)] : []),
  ];
}

/**
 * Whether somebody may help another make something it could not make itself: a thing of magic, with the lore and the
 * tools it takes, by the spells the other has ready.
 */
export function mayHelpMake(shop: Workshop, creature: Creature, { id, chance }: Making): boolean {
  const item = chance === undefined ? null : magicItemOf(id);
  return item !== null && isVersed(creature) && isEquippedFor(shop, creature, item);
}

/** Whether somebody may use a tool to make things with: it is proficient with it, and by the newer rules has one there. */
function mayUse({ edition, goods = {} }: Workshop, { tools = {} }: Creature, tool: Tool): boolean {
  return Object.hasOwn(tools, tool) && (edition === '5.1' || (goods[tool] ?? 0) > 0);
}

function goodsMade(shop: Workshop, creature: Creature): Making[] {
  const { edition } = shop;
  const ids = Object.entries(MADE_WITH).flatMap(([tool, made]) => (mayUse(shop, creature, tool as Tool) ? made : []));
  return [...new Set(ids)].flatMap((id) => {
    const { cost = 0, uses = 1, bundle = 1 } = goodOf(id, edition) ?? {};
    return cost > 0 ? [plainly({ id, cost, lot: uses * bundle }, 'good', edition)] : [];
  });
}

function armsMade(shop: Workshop, creature: Creature): Making[] {
  const { edition, spellOf } = shop;
  const isMade = (tools: readonly Tool[]): boolean => tools.some((tool) => mayUse(shop, creature, tool));
  const ids = [
    ...WEAPONS[edition].filter((one) => isMade(toolsForWeapon(one))).map(({ id }) => weaponWare(id)),
    ...AMMO_KINDS.filter((kind) => isMade(SHOT_WITH[kind])).map((kind) => ammoWare(kind)),
  ];
  return ids.flatMap((id) => {
    const ware = wareOf(id, edition, spellOf);
    return ware && ware.cost > 0 ? [plainly(ware, 'arms', edition)] : [];
  });
}

function toolsForWeapon({ id, kind }: WeaponSheet): readonly Tool[] {
  return ARMED_WITH[id] ?? (kind === 'melee' ? SMITHS : CARVERS);
}

/** What it takes to make something with no magic in it, by what so many of it at once cost. */
function plainly(
  { id, cost, lot }: { readonly id: string; readonly cost: number; readonly lot: number },
  as: MadeAs,
  edition: RulesEdition
): Making {
  const worth = WORTH_A_DAY[edition];
  const many = edition === '5.1' ? Math.max(1, Math.min(MOST_A_DAY, Math.floor(worth / cost))) : 1;
  return {
    id,
    as,
    count: many * lot,
    days: Math.ceil((many * cost) / worth),
    cost: Math.floor((many * cost) / 2),
    ...(edition === '5.2.1' ? { hands: TWO } : {}),
  };
}

function brewed(shop: Workshop, creature: Creature): Making[] {
  if (!mayUse(shop, creature, BREWED_WITH)) return [];
  const made = { id: HEALING, as: 'item', count: 1, cost: HEALING_COST / 2 } as const;
  return [
    shop.edition === '5.1' ? { ...made, days: HEALING_COST / WORTH_A_DAY['5.1'] } : { ...made, days: 1, hands: 1 },
  ];
}

/**
 * The scrolls somebody may write: of the spells it has ready, by a hand that knows either the lore or the letters. What
 * a spell uses up is paid for with the rest; what it but takes there has to be among the goods of the party.
 */
function scribed(shop: Workshop, creature: Creature): Making[] {
  if (!isVersed(creature) && !mayUse(shop, creature, WRITES)) return [];
  const { edition, goods } = shop;
  const isAtHand = (spell: Spell): boolean =>
    !goods || needsOf(edition, spell).every((need) => need.used || setAside(goods, need) !== undefined);
  return readyIn(creature, shop.spellOf)
    .filter(isAtHand)
    .flatMap((spell) => {
      const row = SCROLLS[spell.level];
      const cost = (row[1] + (spell.consumes ?? 0)) * GP;
      return [{ id: scrollOf(spell), as: 'item' as const, count: 1, days: row[0], cost, level: spell.level, hands: 1 }];
    });
}

/** The spells somebody casts of its own that it has ready, each once, the lowest first. */
function readyIn(creature: Creature, spellOf: Battle['spellOf']): Spell[] {
  const lists = castsOfOwn(creature).filter(({ slots }) => slots !== undefined);
  const ids = lists.flatMap(({ spells }) => spells.map(({ spell }) => spell));
  return [...new Set(ids)]
    .flatMap((id) => spellOf(id) ?? [])
    .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
}

function isVersed({ skills = {} }: Creature): boolean {
  return skills[ARCANA] !== undefined;
}

function isEquippedFor(shop: Workshop, creature: Creature, item: MagicItem): boolean {
  return toolsFor(item, shop.edition).some((tool) => mayUse(shop, creature, tool));
}

/**
 * What else of magic somebody may make that is any good to one of the party, nothing with a curse on it among that. The
 * plain thing it is made of is paid for besides.
 */
function wrought(shop: Workshop, creature: Creature): Making[] {
  if (!isVersed(creature)) return [];
  const { edition, spellOf, market = 'town' } = shop;
  const party = shop.fighters.filter(({ side, called }) => side === 'party' && !called).map((one) => one.creature);
  const ready = new Set(readyIn(creature, shop.spellOf).map(({ id }) => id));
  return RARITIES.flatMap((rarity) => {
    const row = MAGIC[rarity];
    if (!row) return [];
    const ids = [...potionsOf(rarity, edition, party), ...gearOf(rarity, edition, party, true)];
    return [...new Set(ids)].flatMap((id): Making[] => {
      const item = id === HEALING ? null : magicItemOf(id);
      if (!item || curseOn(id) || item.takenFor) return [];
      if (!isEquippedFor(shop, creature, item)) return [];
      if (castsOf(item, edition, party).some((spell) => !ready.has(spell))) return [];
      const share = isUsedUp(item) ? 0.5 : 1;
      const count = wareOf(magicWare(id), edition, spellOf)?.lot ?? 1;
      const cost = Math.round((row[1] * share + costBeneath(item, edition)) * GP);
      return [{ id, as: 'item', count, days: Math.ceil(row[0] * share), cost, hands: TWO, chance: FOUND_IN[market] }];
    });
  });
}

/** The tools something of magic is made with, any of them. */
function toolsFor(item: MagicItem, edition: RulesEdition): readonly Tool[] {
  const { base, arms, of, toldBy } = item;
  if (arms === 'shot') return SHOT_WITH[kindOfShot(item)];
  if (BREWED.test(base)) return POTION_WITH;
  if (CARVED.test(base)) return CARVERS;
  if (ROPES.test(base)) return ROPED_WITH;
  const weapon = toldBy === 'blow' ? weaponNamed(edition, heldAs(of)) : undefined;
  if (weapon) return toolsForWeapon(weapon);
  const like = item.suit ?? (placeOf(item) === 'shield' ? 'shield' : undefined);
  if (like) return (Object.keys(MADE_WITH) as Tool[]).filter((tool) => MADE_WITH[tool]?.includes(like));
  return FORGED.includes(base) ? SMITHS : (WORN_WITH[placeOf(item)] ?? TINKERS);
}

/** Somebody in the armour or with the shield something magic is, for what that does to be told. */
function clothedFor(wearer: Creature, id: string, edition: RulesEdition): Creature {
  const { armour, shield } = clothesAmong([id]);
  return armour || shield ? clothed(wearer, { ...clothesOf(wearer), ...clothesAmong([id]) }, edition) : wearer;
}

/** What {@link castsOf} worked out, by the book and by what each thing goes by: a thing never casts anything else. */
const CASTS = new Map<string, readonly string[]>();

/**
 * The spells of the book whoever has something of magic casts by it, told by one of those given whom it is any good to:
 * nothing of what the thing does of its own.
 */
function castsOf({ id, sort }: MagicItem, edition: RulesEdition, party: readonly Creature[]): readonly string[] {
  if (sort !== 'gear') return [];
  const key = `${edition} ${id}`;
  const known = CASTS.get(key);
  if (known) return known;
  for (const { bare, ...plain } of party) {
    const wearer = bare ?? plain;
    const geared = withGear(clothedFor(wearer, id, edition), [id], edition);
    if (geared === wearer) continue;
    const own = new Set(wearer.actions?.map(({ name }) => name));
    const given = (geared.actions ?? []).filter(({ name }) => !own.has(name));
    const spells = given
      .flatMap((one) => (one.kind === 'spells' ? one.spells.map(({ spell }) => spell) : []))
      .filter((spell) => !itemSpellOf(spell, edition));
    CASTS.set(key, spells);
    return spells;
  }
  return [];
}
