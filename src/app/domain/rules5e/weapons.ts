import { trueName } from '@axe/domain/rules5e/item-names';
import type { AttackAction, Creature, DamageKind, Mastery, RulesEdition } from '@axe/domain/rules5e/rules-data';

/** The weapons of the tables of both books, by ids of their own, the net of the older and the firearms of the newer. */
export const WEAPON_IDS = [
  'club',
  'dagger',
  'greatclub',
  'handaxe',
  'javelin',
  'light-hammer',
  'mace',
  'quarterstaff',
  'sickle',
  'spear',
  'dart',
  'light-crossbow',
  'shortbow',
  'sling',
  'battleaxe',
  'flail',
  'glaive',
  'greataxe',
  'greatsword',
  'halberd',
  'lance',
  'longsword',
  'maul',
  'morningstar',
  'pike',
  'rapier',
  'scimitar',
  'shortsword',
  'trident',
  'warhammer',
  'war-pick',
  'whip',
  'blowgun',
  'hand-crossbow',
  'heavy-crossbow',
  'longbow',
  'musket',
  'pistol',
  'net',
] as const;
export type WeaponId = (typeof WEAPON_IDS)[number];

/** What is shot out of a weapon: the bullets of a sling are none of a firearm’s. */
export const AMMO_KINDS = ['arrow', 'bolt', 'stone', 'needle', 'bullet'] as const;
export type AmmoKind = (typeof AMMO_KINDS)[number];

/** How far something flies without trouble, and the furthest it goes at all, in feet. */
export type Flight = readonly [near: number, far: number];

/** A weapon as the table of a book has it. */
export interface WeaponSheet {
  readonly id: WeaponId;
  /** What the attacks made with it go by. */
  readonly name: string;
  readonly group: 'simple' | 'martial';
  readonly kind: 'melee' | 'ranged';
  /** What one costs, in gold pieces. */
  readonly cost: number;
  /** What one weighs, in pounds. */
  readonly weight: number;
  /** The dice of its damage and the kind of it; none for what harms nobody. */
  readonly damage?: readonly [dice: string, type: DamageKind];
  /** Struck with the better of strength and dexterity. */
  readonly finesse?: true;
  /** Too large for some to strike well with (see `isTooHeavy`). */
  readonly heavy?: true;
  /** One of which may strike in each hand (see `off-hand.ts`). */
  readonly light?: true;
  /** Shot no more than once by each action, bonus action or reaction (see `isStillLoading`). */
  readonly loading?: true;
  /** Reaching 5 feet further than an arm. */
  readonly reach?: true;
  /** Struck with both hands, or but by one that goes `afoot`. */
  readonly twoHanded?: true | 'afoot';
  /** The dice of its damage as it is struck from near with both hands. */
  readonly versatile?: string;
  /** How far it is thrown. */
  readonly thrown?: Flight;
  /** How far it shoots, and what. */
  readonly shoots?: { readonly range: Flight; readonly ammo: AmmoKind };
  /** The weapons with rules of their own: a lance is unwieldy from near by the older rules, and a net holds. */
  readonly special?: 'lance' | 'net';
  /** What it does for one who has mastered it, by the newer rules. */
  readonly mastery?: Mastery;
}

type Written = Omit<WeaponSheet, 'id' | 'mastery'>;

const SIMPLE = { group: 'simple', kind: 'melee' } as const;
const MARTIAL = { group: 'martial', kind: 'melee' } as const;
const SIMPLE_SHOT = { group: 'simple', kind: 'ranged' } as const;
const MARTIAL_SHOT = { group: 'martial', kind: 'ranged' } as const;
const NEAR_FLIGHT: Flight = [20, 60];
const FAR_FLIGHT: Flight = [30, 120];

/** The weapons both books have, as they have them alike. */
const OF_BOTH = {
  club: { ...SIMPLE, name: 'Club', cost: 0.1, weight: 2, damage: ['1d4', 'bludgeoning'], light: true },
  dagger: {
    ...SIMPLE,
    name: 'Dagger',
    cost: 2,
    weight: 1,
    damage: ['1d4', 'piercing'],
    finesse: true,
    light: true,
    thrown: NEAR_FLIGHT,
  },
  greatclub: {
    ...SIMPLE,
    name: 'Greatclub',
    cost: 0.2,
    weight: 10,
    damage: ['1d8', 'bludgeoning'],
    twoHanded: true,
  },
  handaxe: {
    ...SIMPLE,
    name: 'Handaxe',
    cost: 5,
    weight: 2,
    damage: ['1d6', 'slashing'],
    light: true,
    thrown: NEAR_FLIGHT,
  },
  javelin: { ...SIMPLE, name: 'Javelin', cost: 0.5, weight: 2, damage: ['1d6', 'piercing'], thrown: FAR_FLIGHT },
  'light-hammer': {
    ...SIMPLE,
    name: 'Light Hammer',
    cost: 2,
    weight: 2,
    damage: ['1d4', 'bludgeoning'],
    light: true,
    thrown: NEAR_FLIGHT,
  },
  mace: { ...SIMPLE, name: 'Mace', cost: 5, weight: 4, damage: ['1d6', 'bludgeoning'] },
  quarterstaff: {
    ...SIMPLE,
    name: 'Quarterstaff',
    cost: 0.2,
    weight: 4,
    damage: ['1d6', 'bludgeoning'],
    versatile: '1d8',
  },
  sickle: { ...SIMPLE, name: 'Sickle', cost: 1, weight: 2, damage: ['1d4', 'slashing'], light: true },
  spear: {
    ...SIMPLE,
    name: 'Spear',
    cost: 1,
    weight: 3,
    damage: ['1d6', 'piercing'],
    thrown: NEAR_FLIGHT,
    versatile: '1d8',
  },
  dart: {
    ...SIMPLE_SHOT,
    name: 'Dart',
    cost: 0.05,
    weight: 0.25,
    damage: ['1d4', 'piercing'],
    finesse: true,
    thrown: NEAR_FLIGHT,
  },
  'light-crossbow': {
    ...SIMPLE_SHOT,
    name: 'Light Crossbow',
    cost: 25,
    weight: 5,
    damage: ['1d8', 'piercing'],
    shoots: { range: [80, 320], ammo: 'bolt' },
    loading: true,
    twoHanded: true,
  },
  shortbow: {
    ...SIMPLE_SHOT,
    name: 'Shortbow',
    cost: 25,
    weight: 2,
    damage: ['1d6', 'piercing'],
    shoots: { range: [80, 320], ammo: 'arrow' },
    twoHanded: true,
  },
  sling: {
    ...SIMPLE_SHOT,
    name: 'Sling',
    cost: 0.1,
    weight: 0,
    damage: ['1d4', 'bludgeoning'],
    shoots: { range: [30, 120], ammo: 'stone' },
  },
  battleaxe: { ...MARTIAL, name: 'Battleaxe', cost: 10, weight: 4, damage: ['1d8', 'slashing'], versatile: '1d10' },
  flail: { ...MARTIAL, name: 'Flail', cost: 10, weight: 2, damage: ['1d8', 'bludgeoning'] },
  glaive: {
    ...MARTIAL,
    name: 'Glaive',
    cost: 20,
    weight: 6,
    damage: ['1d10', 'slashing'],
    heavy: true,
    reach: true,
    twoHanded: true,
  },
  greataxe: {
    ...MARTIAL,
    name: 'Greataxe',
    cost: 30,
    weight: 7,
    damage: ['1d12', 'slashing'],
    heavy: true,
    twoHanded: true,
  },
  greatsword: {
    ...MARTIAL,
    name: 'Greatsword',
    cost: 50,
    weight: 6,
    damage: ['2d6', 'slashing'],
    heavy: true,
    twoHanded: true,
  },
  halberd: {
    ...MARTIAL,
    name: 'Halberd',
    cost: 20,
    weight: 6,
    damage: ['1d10', 'slashing'],
    heavy: true,
    reach: true,
    twoHanded: true,
  },
  longsword: { ...MARTIAL, name: 'Longsword', cost: 15, weight: 3, damage: ['1d8', 'slashing'], versatile: '1d10' },
  maul: {
    ...MARTIAL,
    name: 'Maul',
    cost: 10,
    weight: 10,
    damage: ['2d6', 'bludgeoning'],
    heavy: true,
    twoHanded: true,
  },
  morningstar: { ...MARTIAL, name: 'Morningstar', cost: 15, weight: 4, damage: ['1d8', 'piercing'] },
  pike: {
    ...MARTIAL,
    name: 'Pike',
    cost: 5,
    weight: 18,
    damage: ['1d10', 'piercing'],
    heavy: true,
    reach: true,
    twoHanded: true,
  },
  rapier: { ...MARTIAL, name: 'Rapier', cost: 25, weight: 2, damage: ['1d8', 'piercing'], finesse: true },
  scimitar: {
    ...MARTIAL,
    name: 'Scimitar',
    cost: 25,
    weight: 3,
    damage: ['1d6', 'slashing'],
    finesse: true,
    light: true,
  },
  shortsword: {
    ...MARTIAL,
    name: 'Shortsword',
    cost: 10,
    weight: 2,
    damage: ['1d6', 'piercing'],
    finesse: true,
    light: true,
  },
  whip: { ...MARTIAL, name: 'Whip', cost: 2, weight: 3, damage: ['1d4', 'slashing'], finesse: true, reach: true },
  blowgun: {
    ...MARTIAL_SHOT,
    name: 'Blowgun',
    cost: 10,
    weight: 1,
    damage: ['1', 'piercing'],
    shoots: { range: [25, 100], ammo: 'needle' },
    loading: true,
  },
  'hand-crossbow': {
    ...MARTIAL_SHOT,
    name: 'Hand Crossbow',
    cost: 75,
    weight: 3,
    damage: ['1d6', 'piercing'],
    shoots: { range: [30, 120], ammo: 'bolt' },
    light: true,
    loading: true,
  },
  'heavy-crossbow': {
    ...MARTIAL_SHOT,
    name: 'Heavy Crossbow',
    cost: 50,
    weight: 18,
    damage: ['1d10', 'piercing'],
    shoots: { range: [100, 400], ammo: 'bolt' },
    heavy: true,
    loading: true,
    twoHanded: true,
  },
  longbow: {
    ...MARTIAL_SHOT,
    name: 'Longbow',
    cost: 50,
    weight: 2,
    damage: ['1d8', 'piercing'],
    shoots: { range: [150, 600], ammo: 'arrow' },
    heavy: true,
    twoHanded: true,
  },
} as const satisfies Partial<Record<WeaponId, Written>>;

const WAR_PICK = { ...MARTIAL, name: 'War Pick', cost: 5, weight: 2, damage: ['1d8', 'piercing'] } as const;
const TRIDENT = { ...MARTIAL, name: 'Trident', cost: 5, weight: 4, thrown: NEAR_FLIGHT } as const;
const WARHAMMER = {
  ...MARTIAL,
  name: 'Warhammer',
  cost: 15,
  damage: ['1d8', 'bludgeoning'],
  versatile: '1d10',
} as const;
const LANCE = { ...MARTIAL, name: 'Lance', cost: 10, weight: 6, reach: true, twoHanded: 'afoot' } as const;

const OLDER: Partial<Record<WeaponId, Written>> = {
  ...OF_BOTH,
  lance: { ...LANCE, damage: ['1d12', 'piercing'], special: 'lance' },
  trident: { ...TRIDENT, damage: ['1d6', 'piercing'], versatile: '1d8' },
  'war-pick': WAR_PICK,
  warhammer: { ...WARHAMMER, weight: 2 },
  net: { ...MARTIAL_SHOT, name: 'Net', cost: 1, weight: 3, thrown: [5, 15], special: 'net' },
};

const NEWER: Partial<Record<WeaponId, Written>> = {
  ...OF_BOTH,
  lance: { ...LANCE, damage: ['1d10', 'piercing'], heavy: true },
  trident: { ...TRIDENT, damage: ['1d8', 'piercing'], versatile: '1d10' },
  'war-pick': { ...WAR_PICK, versatile: '1d10' },
  warhammer: { ...WARHAMMER, weight: 5 },
  musket: {
    ...MARTIAL_SHOT,
    name: 'Musket',
    cost: 500,
    weight: 10,
    damage: ['1d12', 'piercing'],
    shoots: { range: [40, 120], ammo: 'bullet' },
    loading: true,
    twoHanded: true,
  },
  pistol: {
    ...MARTIAL_SHOT,
    name: 'Pistol',
    cost: 250,
    weight: 3,
    damage: ['1d10', 'piercing'],
    shoots: { range: [30, 90], ammo: 'bullet' },
    loading: true,
  },
};

const MASTERY_OF: Partial<Record<WeaponId, Mastery>> = {
  club: 'slow',
  dagger: 'nick',
  greatclub: 'push',
  handaxe: 'vex',
  javelin: 'slow',
  'light-hammer': 'nick',
  mace: 'sap',
  quarterstaff: 'topple',
  sickle: 'nick',
  spear: 'sap',
  dart: 'vex',
  'light-crossbow': 'slow',
  shortbow: 'vex',
  sling: 'slow',
  battleaxe: 'topple',
  flail: 'sap',
  glaive: 'graze',
  greataxe: 'cleave',
  greatsword: 'graze',
  halberd: 'cleave',
  lance: 'topple',
  longsword: 'sap',
  maul: 'topple',
  morningstar: 'sap',
  pike: 'push',
  rapier: 'vex',
  scimitar: 'nick',
  shortsword: 'vex',
  trident: 'topple',
  warhammer: 'push',
  'war-pick': 'sap',
  whip: 'slow',
  blowgun: 'vex',
  'hand-crossbow': 'vex',
  'heavy-crossbow': 'push',
  longbow: 'slow',
  musket: 'slow',
  pistol: 'vex',
};

function tableOf(written: Partial<Record<WeaponId, Written>>, mastered: typeof MASTERY_OF): readonly WeaponSheet[] {
  return WEAPON_IDS.flatMap((id) => {
    const one = written[id];
    const mastery = mastered[id];
    return one ? [{ id, ...one, ...(mastery ? { mastery } : {}) }] : [];
  });
}

/** The table of weapons of each book, in the order of the books. */
export const WEAPONS: Readonly<Record<RulesEdition, readonly WeaponSheet[]>> = {
  '5.1': tableOf(OLDER, {}),
  '5.2.1': tableOf(NEWER, MASTERY_OF),
};

const BY_ID: Readonly<Record<RulesEdition, ReadonlyMap<WeaponId, WeaponSheet>>> = {
  '5.1': new Map(WEAPONS['5.1'].map((one) => [one.id, one])),
  '5.2.1': new Map(WEAPONS['5.2.1'].map((one) => [one.id, one])),
};

/** A weapon of the table of a book by its id, or nothing for one that book has not. */
export function weaponOf(edition: RulesEdition, id: WeaponId): WeaponSheet | undefined {
  return BY_ID[edition].get(id);
}

/** Whether something is the id of a weapon of either book. */
export function isWeaponId(id: string): id is WeaponId {
  return WEAPON_IDS.some((one) => one === id);
}

/** What a weapon is called by the books, by its id alone. */
export function weaponNameOf(id: WeaponId): string {
  return (weaponOf('5.2.1', id) ?? weaponOf('5.1', id))?.name ?? id;
}

/** The ids of the weapons of a book's table that are of some kind, in the order of the table. */
export function weaponsWith(edition: RulesEdition, isWanted: (one: WeaponSheet) => boolean): WeaponId[] {
  return WEAPONS[edition].filter(isWanted).map(({ id }) => id);
}

/** What whatever is no weapon goes by that somebody strikes with all the same (see `improvisedOf`). */
export const IMPROVISED = 'Improvised Weapon';

/** What goes before the name of a weapon as it strikes with the other hand. */
export const OFF_HAND = 'Off-Hand ';

/** What goes before the name of what a weapon is struck with as its magic lets it do something else besides. */
export const BY_POWER = 'Power of ';

/** What anybody strikes with who strikes with nothing, by its name in the books. */
export const UNARMED = 'Unarmed Strike';

/** What the blows go by with something magic that is no weapon of the tables by its own name: its id, and one of those. */
const AS_THING = /^[~?]?([a-z]+(?:-[a-z]+)*), [A-Z][A-Za-z ]*$/;

/** What each thing that turns into weapons of several kinds is at first, by which it is one thing with all of them. */
const CHANGING: Readonly<Record<string, string>> = { 'rod-of-lordly-might': 'Mace' };

/** What the blows go by with something magic that is struck with as a weapon it is not called by. */
export function blowOfThing(id: string, as: string): string {
  return `${id}, ${as}`;
}

/** What the names of blows read so far are struck with, and how many of them are kept before they are read anew. */
const HELD = new Map<string, string>();
const MOST_HELD = 4096;

/** The name of the weapon a blow is struck with, whichever hand that is in and whatever its magic does with it. */
export function heldAs(name: string): string {
  const known = HELD.get(name);
  if (known !== undefined) return known;
  const held = readHeld(name);
  if (HELD.size >= MOST_HELD) HELD.clear();
  HELD.set(name, held);
  return held;
}

function readHeld(name: string): string {
  const before = [OFF_HAND, BY_POWER].find((one) => name.startsWith(one)) ?? '';
  const held = name.slice(before.length);
  const [, thing = ''] = AS_THING.exec(held) ?? [];
  return Object.hasOwn(CHANGING, thing) ? blowOfThing(thing, CHANGING[thing]) : held;
}

/**
 * What the blows with something magic go by, by the name of that: a weapon of its own, told from the plain ones of its
 * kind, as `weapon-1 Longsword` is by `weapon-1/Longsword`.
 */
export function blowOfItem(id: string): string {
  return id.replace('/', ' ');
}

/** What the blows with a magic staff go by that is no weapon of the tables by its own name, but is struck with as one. */
export function blowOfStaff(id: string): string {
  return blowOfThing(id, 'Quarterstaff');
}

/** What the name of a blow with something magic begins with, before that of the weapon it is made as. */
const OF_ITEM = /^[~?]?[a-z]+(?:-[a-z0-9]+)* (?=[^a-z\s])/;

/** The magic weapon a blow is struck with, by the name of the blow, or nothing for any other (see {@link blowOfItem}). */
export function itemOfBlow(name: string): string | undefined {
  const own = heldAs(name);
  const at = AS_THING.test(own) ? own.indexOf(',') : -1;
  if (at > 0) return own.slice(0, at);
  return OF_ITEM.test(own) ? own.replace(' ', '/') : undefined;
}

/** Whether a blow is struck with one of some weapons, each by its blows, or by what it is for something magic. */
export function isWithAny(name: string, weapons: readonly string[]): boolean {
  const [thing] = trueName(itemOfBlow(name) ?? '').split('/');
  return weapons.includes(name) || (thing !== '' && weapons.includes(thing));
}

/**
 * Whether a blow of a creature's is struck with the weapon that goes by a name: by that name itself, by what the magic
 * of it lets it do besides, or with its other hand where it goes about with but the one of it.
 */
export function isStruckWith({ arms }: Pick<Creature, 'arms'>, blow: AttackAction, name: string): boolean {
  if (blow.name === name || (!blow.name.startsWith(OFF_HAND) && heldAs(blow.name) === name)) return true;
  if (!blow.offHand || heldAs(blow.name) !== name) return false;
  const isIt = itemOfBlow(name) !== undefined || name === arms?.made?.as;
  const some = [...(arms?.made ? [arms.made] : []), ...(arms?.pack.weapons ?? [])].filter(({ of, metal, as }) =>
    isIt ? as === name : as === undefined && of === blow.arm && metal === blow.metal
  );
  return some.reduce((sum, { count }) => sum + count, 0) === 1;
}

/**
 * The weapons creatures of the newer book carry that go by names of their own, where the older gives them those of the
 * table; what is part of a body, as the bladed arm of a golem is, and what magic hurls are none of them.
 */
const CARRIED_IN_5_2_1 = [
  'flame sword',
  'hammer throw',
  'frost axe',
  'great bow',
  'storm sword',
  'radiant sword',
  'flying sword',
  'withering sword',
  'lightning blade',
  'pact blade',
  'storm blade',
  'heated blade',
  'burning hammer',
  'vine staff',
  'bone bow',
  'needle sword',
  'enchanting bow',
  'necrotic sword',
  'necrotic bow',
] as const;

/** What the blow of each edition is struck with, by its name in lower case, as it was looked up already. */
const FOUND: Readonly<Record<RulesEdition, Map<string, WeaponSheet | null>>> = { '5.1': new Map(), '5.2.1': new Map() };

/**
 * The weapon of a book's table an attack is made with, by its name: that of a weapon, or one that ends with it, as those
 * of a holy mace or of a dagger in the other hand do. Nothing for what is struck with no weapon of the table.
 */
export function weaponNamed(edition: RulesEdition, name: string): WeaponSheet | undefined {
  const lower = name.toLowerCase();
  const known = FOUND[edition].get(lower);
  if (known !== undefined) return known ?? undefined;
  const isNamed = (one: WeaponSheet): boolean => endsWithName(lower, one.name.toLowerCase());
  const [found] = WEAPONS[edition].filter(isNamed).sort((a, b) => b.name.length - a.name.length);
  FOUND[edition].set(lower, found ?? null);
  return found;
}

function endsWithName(lower: string, weapon: string): boolean {
  return lower === weapon || lower.endsWith(` ${weapon}`);
}

/** Whether what is named so is carried by a name of its own, by that in lower case, as it was looked up already. */
const CARRIED = new Map<string, boolean>();

function isCarriedByOwnName(lower: string): boolean {
  const known = CARRIED.get(lower);
  if (known !== undefined) return known;
  const isOne = CARRIED_IN_5_2_1.some((weapon) => endsWithName(lower, weapon));
  CARRIED.set(lower, isOne);
  return isOne;
}

/** What the weapon somebody has by a pact is called, whichever of the table it is like. */
const BY_PACT = 'pact blade';

/**
 * Whether an attack is made with a weapon, by its name: with one of the table of a book (see `weaponNamed`), with one
 * somebody has by a pact, or with one the creatures of the newer carry by a name of its own.
 */
export function isWeaponName(edition: RulesEdition, name: string): boolean {
  const lower = name.toLowerCase();
  if (weaponNamed(edition, name) || lower === BY_PACT) return true;
  return edition === '5.2.1' && isCarriedByOwnName(lower);
}

/** The words the names end with of what it takes two hands to shoot by a name no table has. */
const BOWS = ['bow'] as const;

/**
 * How many hands it takes to strike with a weapon by its name: both for those of the table held with both, but for what
 * a rider needs one alone for, and for what is held in one hand and loaded with the other.
 */
export function handsToStrike(edition: RulesEdition, name: string, isMounted = false): 1 | 2 {
  const sheet = weaponNamed(edition, name);
  if (!sheet) return BOWS.some((one) => name.toLowerCase().endsWith(one)) ? 2 : 1;
  if (sheet.shoots || sheet.twoHanded === true) return 2;
  return sheet.twoHanded === 'afoot' && !isMounted ? 2 : 1;
}
