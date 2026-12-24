import { FOUND_ONLY, type Good, goodOf, goodsOf, type GoodSort } from '@axe/domain/rules5e/gear-goods';
import { RARITIES, type Rarity } from '@axe/domain/rules5e/gear-kit';
import {
  gearOf,
  HEALING_POTIONS,
  type MagicItem,
  magicItemOf,
  mayRead,
  placeOf,
  potionsOf,
  rarityOf,
  rarityOfScroll,
  scrollOf,
} from '@axe/domain/rules5e/magic-items';
import type { Creature, RulesEdition, Spell } from '@axe/domain/rules5e/rules-data';
import {
  isLooseStuff,
  isWholeStuff,
  type LooseStuff,
  materialBehind,
  type MaterialHad,
  materialId,
  materialsOf,
  spellsWithMaterials,
  type WholeStuff,
} from '@axe/domain/rules5e/spell-materials';
import {
  AMMO_KINDS,
  type AmmoKind,
  heldAs,
  isWeaponId,
  type WeaponId,
  weaponNamed,
  weaponOf,
  WEAPONS,
} from '@axe/domain/rules5e/weapons';

/** What a shop has its wares set out by. */
export const WARE_SHELVES = [
  'weapon',
  'ammo',
  'armour',
  'gear',
  'pack',
  'tool',
  'mount',
  'poison',
  'spell',
  'potion',
  'magic',
] as const;
export type WareShelf = (typeof WARE_SHELVES)[number];

/** Something a shop sells, or takes. */
export interface Ware {
  readonly id: string;
  readonly shelf: WareShelf;
  /** What is paid for as much of it as is sold at once, in copper pieces. */
  readonly cost: number;
  /** What that weighs, in pounds. */
  readonly weight: number;
  /** How many there are in that, as whoever has it counts them. */
  readonly lot: number;
  /** The fewest of it a shop takes off somebody. */
  readonly least: number;
  /** Whether it is worth as much to whoever sells it as to whoever buys it, as gems and works of art are. */
  readonly whole?: true;
}

/**
 * How large the place is where a party buys and sells magic, by which the newer book says what may be had there:
 * nothing where whoever runs the adventure has no such trade at all.
 */
export type Market = 'none' | 'town' | 'city' | 'wondrous';

/** Finds a spell of the book in use by its id. */
type SpellOf = (id: string) => Spell | undefined;

const COPPER = 100;
const WEAPON = 'weapon/';
const SILVERED = 'silvered/';
const AMMO = 'ammo/';
const ANIMAL = 'mount/';
const MAGIC = 'magic/';

/** What silver on a weapon, or on so much ammunition, costs by the older book, which alone has a price for it. */
export const SILVERING = { cost: 100 * COPPER, shots: 10 } as const;

/**
 * How ammunition is sold: how many at once, for how much in copper pieces, and what they weigh, as both books have it.
 */
const QUIVERS: Readonly<Record<AmmoKind, readonly [lot: number, cost: number, weight: number]>> = {
  arrow: [20, 100, 1],
  bolt: [20, 100, 1.5],
  stone: [20, 4, 1.5],
  needle: [50, 100, 1],
  bullet: [10, 300, 2],
};

/** What a weapon, silver on it or not, goes by among the wares of a shop and the goods of a party. */
export function weaponWare(of: WeaponId, isSilvered = false): string {
  return `${WEAPON}${isSilvered ? SILVERED : ''}${of}`;
}

/** The weapon behind what {@link weaponWare} wrote, nothing for anything else. */
export function weaponBehind(id: string): { readonly of: WeaponId; readonly isSilvered: boolean } | undefined {
  if (!id.startsWith(WEAPON)) return undefined;
  const { rest, isSilvered } = bare(id.slice(WEAPON.length));
  return isWeaponId(rest) ? { of: rest, isSilvered } : undefined;
}

/** What ammunition, silvered or not, goes by among the wares of a shop and the goods of a party. */
export function ammoWare(kind: AmmoKind, isSilvered = false): string {
  return `${AMMO}${isSilvered ? SILVERED : ''}${kind}`;
}

/** The ammunition behind what {@link ammoWare} wrote, nothing for anything else. */
export function ammoBehind(id: string): { readonly kind: AmmoKind; readonly isSilvered: boolean } | undefined {
  if (!id.startsWith(AMMO)) return undefined;
  const { rest, isSilvered } = bare(id.slice(AMMO.length));
  const kind = AMMO_KINDS.find((one) => one === rest);
  return kind ? { kind, isSilvered } : undefined;
}

function bare(named: string): { readonly rest: string; readonly isSilvered: boolean } {
  const isSilvered = named.startsWith(SILVERED);
  return { rest: isSilvered ? named.slice(SILVERED.length) : named, isSilvered };
}

/** What the books tell of an animal that is sold. */
export interface AnimalSheet {
  /** What it costs, in pieces of gold. */
  readonly cost: number;
  /** How far it goes in a turn, in feet. */
  readonly feet: number;
  /** How many pounds it carries. */
  readonly carries: number;
}

const animal = (cost: number, feet: number, carries: number): AnimalSheet => ({ cost, feet, carries });

/** The animals that are sold to be ridden and to carry things, the same in both books but for what a camel carries. */
const ANIMALS = {
  camel: animal(50, 50, 450),
  elephant: animal(200, 40, 1320),
  'draft-horse': animal(50, 40, 540),
  'riding-horse': animal(75, 60, 480),
  mastiff: animal(25, 40, 195),
  mule: animal(8, 40, 420),
  pony: animal(30, 40, 225),
  warhorse: animal(400, 60, 540),
} as const;
const CAMEL_OF_OLD = 480;
/** An animal that is sold, by its id. */
export type AnimalId = keyof typeof ANIMALS;

/** Whether the id of a creature is that of an animal that is sold. */
export function isAnimalId(id: string): id is AnimalId {
  return Object.hasOwn(ANIMALS, id);
}

/** What a book tells of an animal that is sold. */
export function animalSheetOf(id: AnimalId, edition: RulesEdition): AnimalSheet {
  return id === 'camel' && edition === '5.1' ? { ...ANIMALS.camel, carries: CAMEL_OF_OLD } : ANIMALS[id];
}

/** What an animal goes by among the wares of a shop, by the id of the creature it is. */
export function animalWare(id: AnimalId): string {
  return `${ANIMAL}${id}`;
}

/** The animal behind what {@link animalWare} wrote, nothing for anything else. */
export function animalBehind(id: string): AnimalId | undefined {
  const creature = id.startsWith(ANIMAL) ? id.slice(ANIMAL.length) : '';
  return isAnimalId(creature) ? creature : undefined;
}

/** What something magic goes by among the wares of a shop: the pouch has it by what stands after that. */
export function magicWare(item: string): string {
  return `${MAGIC}${item}`;
}

/** What something magic goes by in the pouch, by what {@link magicWare} wrote of it, nothing for anything else. */
export function magicBehind(id: string): string | undefined {
  return id.startsWith(MAGIC) ? id.slice(MAGIC.length) : undefined;
}

/** Something a shop sells or takes, by what it goes by, or nothing for what has no price in the book. */
export function wareOf(id: string, edition: RulesEdition, spellOf: SpellOf): Ware | undefined {
  const weapon = weaponBehind(id);
  if (weapon) return weaponWareOf(id, weapon.of, weapon.isSilvered, edition);
  const ammo = ammoBehind(id);
  if (ammo) return ammoWareOf(id, ammo.kind, ammo.isSilvered, edition);
  const creature = animalBehind(id);
  if (creature) return { id, shelf: 'mount', cost: ANIMALS[creature].cost * COPPER, weight: 0, lot: 1, least: 1 };
  const material = materialBehind(id);
  if (material) return materialWareOf(id, material.stuff, material.gp, edition);
  const magic = magicBehind(id);
  if (magic !== undefined) return magicWareOf(id, magic, edition, spellOf);
  const good = goodOf(id, edition);
  return good && good.sort !== 'junk' ? goodWareOf(good) : undefined;
}

function weaponWareOf(id: string, of: WeaponId, isSilvered: boolean, edition: RulesEdition): Ware | undefined {
  const sheet = weaponOf(edition, of);
  if (!sheet || (isSilvered && edition !== '5.1')) return undefined;
  const cost = Math.round(sheet.cost * COPPER) + (isSilvered ? SILVERING.cost : 0);
  return { id, shelf: 'weapon', cost, weight: sheet.weight, lot: 1, least: 1 };
}

function ammoWareOf(id: string, kind: AmmoKind, isSilvered: boolean, edition: RulesEdition): Ware | undefined {
  const isShot = WEAPONS[edition].some(({ shoots }) => shoots?.ammo === kind);
  if (!isShot || (isSilvered && edition !== '5.1')) return undefined;
  const [lot, cost, weight] = QUIVERS[kind];
  const silver = isSilvered ? (SILVERING.cost * lot) / SILVERING.shots : 0;
  return { id, shelf: 'ammo', cost: cost + silver, weight, lot, least: 1 };
}

/** What a pound of precious metal is worth, in pieces of gold, as fifty coins of it come to. */
const A_POUND: Partial<Record<LooseStuff | WholeStuff, number>> = {
  'gold-dust': 50,
  'silver-dust': 5,
  'silver-bar': 5,
  'silver-rod': 5,
};

/** Every material of a book's spells with a price told of it, each as it is asked for. */
function materialsAsked(edition: RulesEdition): MaterialHad[] {
  return spellsWithMaterials(edition)
    .flatMap((spell) => materialsOf(edition, spell))
    .flatMap(({ stuff, gp }) => (isLooseStuff(stuff) || isWholeStuff(stuff) ? [{ stuff, gp }] : []));
}

/** How much of what is counted by the piece of gold is sold at once: as much as goes into all that spells ask of it. */
function lotOf(stuff: LooseStuff, edition: RulesEdition): number {
  const common = (a: number, b: number): number => (b === 0 ? a : common(b, a % b));
  return materialsAsked(edition)
    .filter((one) => one.stuff === stuff)
    .reduce((lot, { gp }) => common(lot, gp), 0);
}

function materialWareOf(id: string, stuff: LooseStuff | WholeStuff, gp: number, edition: RulesEdition): Ware {
  const lot = isLooseStuff(stuff) ? Math.max(1, lotOf(stuff, edition)) : 1;
  const worth = gp * lot;
  const pound = A_POUND[stuff];
  return {
    id,
    shelf: 'spell',
    cost: worth * COPPER,
    weight: pound === undefined ? 0 : worth / pound,
    lot,
    least: 1,
    whole: true,
  };
}

/** What a scroll is worth by the newer book, by the level of its spell: twice what it costs to write one. */
const SCROLL_WORTH = [30, 50, 200, 300, 2000, 3000, 20_000, 25_000, 30_000, 100_000] as const;
/** What anything magic is worth by the newer book, by how hard it is to come by, in pieces of gold. */
const WORTH: Readonly<Record<Rarity, number>> = {
  common: 100,
  uncommon: 400,
  rare: 4000,
  veryRare: 40_000,
  legendary: 200_000,
};
/** What of the pouch is kept once it has been used, though it stands with what is used up. */
const LASTING: readonly string[] = ['necklace-of-fireballs'];
/** The one magic thing the older book has a price for. */
const HEALING = HEALING_POTIONS[0];

function magicWareOf(id: string, name: string, edition: RulesEdition, spellOf: SpellOf): Ware | undefined {
  const taken = magicItemOf(name);
  const item = taken?.takenFor === undefined ? taken : magicItemOf(taken.takenFor);
  if (!item) return undefined;
  const { sort } = item;
  const shelf = sort === 'potion' ? 'potion' : 'magic';
  const lot = lotOfMagic(item);
  const cost = worthOf(item, edition, spellOf);
  return cost === undefined
    ? undefined
    : { id, shelf, cost: cost * COPPER, weight: weightOfMagic(item, edition) * lot, lot, least: 1 };
}

/** How many beads there are to a necklace of fireballs, for one that is bought or made whole. */
const BEADS = 6;

/** How many of something magic there are at once. */
function lotOfMagic({ arms, base }: MagicItem): number {
  if (base === 'necklace-of-fireballs') return BEADS;
  return arms === 'shot' && base === 'ammunition' ? SILVERING.shots : 1;
}

/** What kind of ammunition something magic is that is ammunition. */
export function kindOfShot({ of }: MagicItem): AmmoKind {
  return AMMO_KINDS.find((kind) => kind === of) ?? 'arrow';
}

/** What something magic is worth in a book, in pieces of gold; nothing for what that has no price for. */
function worthOf(item: MagicItem, edition: RulesEdition, spellOf: SpellOf): number | undefined {
  if (item.id === HEALING) return WORTH.common / 2;
  if (edition === '5.1') return undefined;
  if (item.sort === 'scroll') {
    const spell = spellOf(item.of);
    return spell && SCROLL_WORTH[spell.level];
  }
  const rarity = rarityOf(item, edition);
  if (!rarity) return undefined;
  return isUsedUp(item) ? WORTH[rarity] / 2 : WORTH[rarity] + costBeneath(item, edition);
}

/** Whether something magic is gone once it has been used, for which it is worth half as much. */
export function isUsedUp({ sort, base }: MagicItem): boolean {
  return sort === 'potion' && !LASTING.includes(base);
}

/** The suits of armour whose names tell which kind they are of though they do not say so (see `MagicItem.suit`). */
const SUITS: Partial<Readonly<Record<string, string>>> = {
  'elven-chain': 'chain-shirt',
  'dragon-scale-mail': 'scale-mail',
};

/**
 * What the plain thing costs that something magic is made of, or so many pieces of ammunition as there are of it at
 * once, in pieces of gold, as far as what it goes by tells which that is.
 */
export function costBeneath(item: MagicItem, edition: RulesEdition): number {
  if (item.arms === 'shot') {
    const [lot, price] = QUIVERS[kindOfShot(item)];
    return (price * lotOfMagic(item)) / lot / COPPER;
  }
  const cost = item.toldBy === 'blow' ? weaponNamed(edition, heldAs(item.of))?.cost : undefined;
  const good = item.suit ?? (placeOf(item) === 'shield' ? 'shield' : SUITS[item.base]);
  return cost ?? (good ? (goodOf(good, edition)?.cost ?? 0) / COPPER : 0);
}

/** What the plain kinds of what is magic weigh: what is held to cast with, as the books have it, and a vial. */
const HELD_WEIGHT: readonly (readonly [RegExp, number])[] = [
  [/\bstaff\b/, 4],
  [/\brod\b/, 2],
  [/\bwand\b/, 1],
];
const VIAL_WEIGHT = 0.5;

function weightOfMagic(item: MagicItem, edition: RulesEdition): number {
  const { sort, base, of, arms, thrown } = item;
  if (arms === 'shot') {
    const [lot, , weight] = QUIVERS[kindOfShot(item)];
    return weight / lot;
  }
  if (sort === 'potion') return thrown || arms ? 0 : VIAL_WEIGHT;
  if (item.toldBy === 'blow') return weaponNamed(edition, heldAs(of))?.weight ?? 0;
  if (placeOf(item) === 'shield') return goodOf('shield', edition)?.weight ?? 0;
  if (item.suit) return goodOf(item.suit, edition)?.weight ?? 0;
  return HELD_WEIGHT.find(([named]) => named.test(base))?.[1] ?? 0;
}

const SHELF_OF: Readonly<Record<Exclude<GoodSort, 'junk'>, WareShelf>> = {
  gear: 'gear',
  light: 'gear',
  pack: 'pack',
  tool: 'tool',
  focus: 'spell',
  armour: 'armour',
  tack: 'mount',
  poison: 'poison',
};

function goodWareOf({ id, sort, cost, weight, uses, bundle }: Good): Ware | undefined {
  if (sort === 'junk') return undefined;
  return { id, shelf: SHELF_OF[sort], cost, weight, lot: uses ?? bundle ?? 1, least: uses ?? 1 };
}

/** What a shop goes by as it sets its wares out. */
export interface ShopAsked {
  readonly edition: RulesEdition;
  /** Those who come to buy: what nobody of them can use of what is magic is not shown them. */
  readonly party: readonly Creature[];
  readonly market: Market;
  /** The spells of the book, of which there are scrolls. */
  readonly spells: readonly Spell[];
  /**
   * Whether whoever runs the adventure hands things over for nothing, which is of whatever there is: what no shop
   * sells, and all that is magic, whether the book has a price for it or not.
   */
  readonly isHanded?: boolean;
}

/** Everything a shop has to sell, in the order of its shelves and of the tables of the book. */
export function waresOf(asked: ShopAsked): Ware[] {
  const { edition, spells, isHanded } = asked;
  const byId = new Map(spells.map((spell) => [spell.id, spell]));
  const ids = [
    ...WEAPONS[edition].map(({ id }) => weaponWare(id)),
    ...AMMO_KINDS.map((kind) => ammoWare(kind)),
    ...Object.keys(ANIMALS).filter(isAnimalId).map(animalWare),
    ...goodsOf(edition).map(({ id }) => id),
    ...(isHanded ? FOUND_ONLY : []),
    ...materialsAsked(edition).map(({ stuff, gp }) => materialId(stuff, gp)),
    ...magicOf(asked).map(magicWare),
  ];
  const spellOf: SpellOf = (id) => byId.get(id);
  const all = [...new Set(ids)].flatMap((id) => {
    const ware = wareOf(id, edition, spellOf) ?? (isHanded ? unpriced(id, edition) : undefined);
    return ware ? [isHanded ? { ...ware, cost: 0 } : ware] : [];
  });
  return WARE_SHELVES.flatMap((shelf) => all.filter((ware) => ware.shelf === shelf));
}

/** What no book has a price for, as it is handed over for nothing: something found, or something magic. */
function unpriced(id: string, edition: RulesEdition): Ware | undefined {
  const free = { id, cost: 0, lot: 1, least: 1 };
  const item = magicItemOf(magicBehind(id) ?? '');
  if (item)
    return { ...free, shelf: item.sort === 'potion' ? 'potion' : 'magic', weight: weightOfMagic(item, edition) };
  const good = goodOf(id, edition);
  return good && { ...free, shelf: 'gear', weight: good.weight };
}

/** How hard the magic is to come by, at most, that is sold in a place. */
const SOLD_IN: Readonly<Record<Market, readonly Rarity[]>> = {
  none: [],
  town: RARITIES.slice(0, 1),
  city: RARITIES.slice(0, 3),
  wondrous: RARITIES,
};
/**
 * The scrolls that stand among the gear of the newer book, for anybody to buy anywhere: of cantrips and of the first
 * level.
 */
const COMMON_SCROLL = 1;

function magicOf({ edition, party, market, spells, isHanded }: ShopAsked): string[] {
  if (edition === '5.1' && !isHanded) return [HEALING];
  const sold = isHanded ? RARITIES : SOLD_IN[market];
  const read = spells.filter((spell) => party.some((one) => mayRead(one, spell)));
  const scrolls = read
    .filter((spell) => spell.level <= COMMON_SCROLL || sold.includes(rarityOfScroll(spell)))
    .sort((a, b) => a.level - b.level);
  return [
    HEALING,
    ...sold.flatMap((rarity) => potionsOf(rarity, edition, party)),
    ...sold.flatMap((rarity) => gearOf(rarity, edition, party, isHanded)),
    ...scrolls.map(scrollOf),
  ];
}

/**
 * What a shop gives for so many of something, in copper pieces: half of what they cost, or all of it for gems and art.
 */
export function soldFor({ cost, lot, whole }: Ware, count: number): number {
  return Math.floor((cost * count) / lot / (whole ? 1 : 2));
}

/** What so many of something weigh, one that is used up by the use as much as it does whole till the last of them. */
export function weightFor({ weight, lot, least }: Ware, count: number): number {
  return least > 1 ? weight * Math.ceil(count / lot) : (weight * count) / lot;
}
