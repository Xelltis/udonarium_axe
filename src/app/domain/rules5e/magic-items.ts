import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { isTrainedWithShield, isWillingToWear, lessWorn } from '@axe/domain/rules5e/clothing';
import { knowsDevices, mostAttunedOf } from '@axe/domain/rules5e/device-lore';
import { acIn, type Clothes } from '@axe/domain/rules5e/gear-armour';
import {
  type CurseBook,
  DRAGONS_TOLD,
  dragonTold,
  type GearBook,
  type GearPlace,
  isKnownAs,
  isOwn,
  type ItemBook,
  ownBlowsOf,
  RARITIES,
  type Rarity,
  sharpened,
  type ToldBy,
  WARDED_KINDS,
  withArm,
} from '@axe/domain/rules5e/gear-kit';
import { isHooved } from '@axe/domain/rules5e/hooves';
import { asMistaken, asUnknown, isMistaken, isUnknown, trueName } from '@axe/domain/rules5e/item-names';
import { BEAD_OF_FORCE } from '@axe/domain/rules5e/item-spells';
import { isOnlyWeapon, type ItemStore, partOf, stamped, storesIn, wholeOfPart } from '@axe/domain/rules5e/item-stores';
import { takenUp } from '@axe/domain/rules5e/magic-arms';
import { CALLING_GEMS } from '@axe/domain/rules5e/magic-called';
import { DRINKS } from '@axe/domain/rules5e/magic-drinks';
import { GEAR } from '@axe/domain/rules5e/magic-gear';
import { POWDERS } from '@axe/domain/rules5e/magic-powders';
import { bestSuitFor, suitIn } from '@axe/domain/rules5e/magic-suits';
import { PLAIN_BEADS } from '@axe/domain/rules5e/magic-wonders';
import type { PotionBook } from '@axe/domain/rules5e/potion-kit';
import {
  ABILITIES,
  type ArmourName,
  type Creature,
  type CreatureAction,
  DAMAGE_KINDS,
  type DamageKind,
  DEFAULT_RULES_EDITION,
  modifierOf,
  type RulesEdition,
  type Spell,
  type SpellBent,
  type SpellKnown,
  type SpellsAction,
} from '@axe/domain/rules5e/rules-data';
import { blowOfItem, blowOfStaff, blowOfThing, itemOfBlow } from '@axe/domain/rules5e/weapons';
import { shieldOf } from '@axe/domain/rules5e/wearing';

const HOUR = 600;
const MINUTE = 10;

/** The most dice of fire the beads of a necklace hurled together deal by the newer rules. */
const MOST_DICE_OF_BEADS = 12;

/** A fireball that deals so many dice, and is a spell of the level it is written at all the same. */
function dealingFire(dice: number): SpellBent {
  return { range: 60, fail: { damage: [{ dice: `${dice}d6`, type: 'fire' }] } };
}

const POTIONS: Readonly<Record<string, PotionBook>> = {
  'potion-of-healing': { name: 'Potion of Healing', rarity: ['common'], heals: '2d4+2' },
  'potion-of-greater-healing': { name: 'Potion of Greater Healing', rarity: ['uncommon'], heals: '4d4+4' },
  'potion-of-superior-healing': { name: 'Potion of Superior Healing', rarity: ['rare'], heals: '8d4+8' },
  'potion-of-supreme-healing': { name: 'Potion of Supreme Healing', rarity: ['veryRare'], heals: '10d4+20' },
  'potion-of-heroism': {
    name: 'Potion of Heroism',
    rarity: ['rare'],
    gives: () => ({ tempHp: '10', rolls: '+1d4' }),
    lasts: HOUR,
  },
  'potion-of-invisibility': {
    name: 'Potion of Invisibility',
    rarity: ['rare'],
    older: ['veryRare'],
    gives: (_, edition) => ({
      conditions: ['invisible'],
      endsOnAct: edition === '5.1' ? ['attacks', 'casts'] : ['attacks', 'harms', 'casts'],
    }),
    lasts: HOUR,
  },
  'potion-of-invulnerability': {
    name: 'Potion of Invulnerability',
    rarity: ['rare'],
    older: [],
    gives: () => ({ resists: [...DAMAGE_KINDS] }),
    lasts: MINUTE,
  },
  'potion-of-resistance': {
    name: 'Potion of Resistance',
    rarity: ['uncommon'],
    of: 'harm',
    gives: (of) => ({ resists: [of as DamageKind] }),
    lasts: HOUR,
  },
  'potion-of-climbing': {
    name: 'Potion of Climbing',
    rarity: ['common'],
    gives: () => ({ climbs: true, checksTo: { to: ['climb'], better: true } }),
    lasts: HOUR,
  },
  'potion-of-flying': {
    name: 'Potion of Flying',
    rarity: ['veryRare'],
    gives: () => ({ fly: 'speed', hovers: true }),
    lasts: HOUR,
  },
  ammunition: {
    name: 'Ammunition',
    rarity: ['uncommon', 'rare', 'veryRare'],
    of: 'ammo',
    found: '10',
    arms: 'shot',
  },
  'ammunition-of-slaying': { name: 'Ammunition of Slaying', rarity: ['veryRare'], of: 'ammo', arms: 'shot' },
  'oil-of-sharpness': { name: 'Oil of Sharpness', rarity: ['veryRare'], arms: 'coats' },
  'restorative-ointment': {
    name: 'Restorative Ointment',
    rarity: [],
    older: ['uncommon'],
    found: '1d4+1',
    heals: '2d8+2',
    cures: { conditions: ['poisoned'], lifts: ['disease'] },
  },
  'bead-of-force': {
    name: 'Bead of Force',
    rarity: ['rare'],
    found: '1d4+4',
    thrown: (name) => ({ kind: 'spells', name, text: '', dc: 15, bonus: 7, spells: [{ spell: BEAD_OF_FORCE }] }),
  },
  'necklace-of-fireballs': {
    name: 'Necklace of Fireballs',
    rarity: ['rare'],
    found: '1d6+3',
    thrown: (name, edition, count) => {
      const spells = Array.from({ length: count }, (_, more): SpellKnown => {
        const of =
          edition === '5.1' ? { level: 3 + more } : { as: dealingFire(Math.min(MOST_DICE_OF_BEADS, 8 + more)) };
        return { spell: 'fireball', ...of, ...(more > 0 ? { cost: 1 + more } : {}) };
      });
      return { kind: 'spells', name, text: '', dc: 15, bonus: 7, spells };
    },
  },
  ...CALLING_GEMS,
  ...DRINKS,
  ...POWDERS,
  'potion-of-speed': {
    name: 'Potion of Speed',
    rarity: ['veryRare'],
    gives: (_, edition) => ({
      ac: 2,
      speedTimes: 2,
      savesWell: ['dex'],
      extraAttack: true,
      ...(edition === '5.1' ? { leaves: 'still' } : {}),
    }),
    lasts: MINUTE,
  },
};

const SCROLL: ItemBook = { name: 'Spell Scroll', rarity: [], of: 'spell' };

/** How many things there is room for in the places that have room for more than one. */
const ROOM_IN: Partial<Record<GearPlace, number>> = { ring: 2, bag: Infinity };

/**
 * Something magic an adventure may turn up. It goes by a name that says all there is to it, as `armour-1/plate`,
 * `weapon-2/Longsword`, `armour-of-resistance/fire/hide` or `spell-scroll/fireball`, so that a list of such names is all
 * that has to be kept of a pouch.
 */
export interface MagicItem {
  readonly id: string;
  readonly sort: 'potion' | 'scroll' | 'gear';
  /** What it is, whatever its bonus and whatever tells it from others of the name. */
  readonly base: string;
  /** The English name of that. */
  readonly name: string;
  /** Its bonus, nothing for what has none. */
  readonly plus: number;
  /** The kind of harm or of dragon, the blow or the spell that tells it from others of the name, or nothing. */
  readonly of: string;
  readonly toldBy?: ToldBy;
  /** Whether it is thrown in a fight, and of no use out of one. */
  readonly thrown?: boolean;
  /** Whether it is ammunition, or an oil for weapons and ammunition, neither of which is drunk. */
  readonly arms?: 'shot' | 'coats';
  /** The part of what it does that is meant, where only that is (see `partOf`). */
  readonly part?: string;
  /** Which armour of the tables it is, for a magic suit that says so; one that does not is whatever its wearer wears. */
  readonly suit?: ArmourName;
  /** What it is taken for by those who have it, by what that goes by: itself, where only its curse is not known. */
  readonly takenFor?: string;
}

const ID = /^~?([a-z]+(?:-[a-z]+)*)(?:-([1-3]))?(?:\/([^:]+))?(?::([a-z]+(?:-[a-z]+)*))?$/;

/** What the names read so far came to, asked for again at every look at what somebody carries. */
const READ = new Map<string, MagicItem | null>();
/** How many of them are kept, past which they are read anew: names come with the sheets of others as well. */
const MOST_READ = 4096;

/**
 * Reads the name of something magic, or null for one nothing here goes by, and for one of those who have it nobody knows
 * what it is (see `asUnknown`), of whom {@link itemBehind} tells.
 */
export function magicItemOf(id: string): MagicItem | null {
  const known = READ.get(id);
  if (known !== undefined) return known;
  const item = readItem(id);
  if (READ.size >= MOST_READ) READ.clear();
  READ.set(id, item);
  return item;
}

function readItem(id: string): MagicItem | null {
  const [, base = '', plus = '0', said = '', part = ''] = ID.exec(id) ?? [];
  const sort = Object.hasOwn(POTIONS, base) ? 'potion' : Object.hasOwn(GEAR, base) ? 'gear' : 'scroll';
  if (sort === 'scroll' && base !== SCROLL_ID) return null;
  const book = bookOf(sort, base);
  const told = suitIn(sort === 'gear' ? GEAR[base].made : undefined, said);
  if (!told) return null;
  const of = book.of === 'dragon' ? (dragonTold(told.of) ?? '') : told.of;
  const { suit } = told;
  const isWhole = book.of === undefined ? of === '' : of !== '';
  const bonus = Number(plus);
  if (!isWhole || book.rarity.length > 1 !== bonus > 0) return null;
  if (book.of === 'harm' && !(book.kinds ?? WARDED_KINDS).includes(of as DamageKind)) return null;
  const thrown = sort === 'potion' && POTIONS[base].thrown !== undefined;
  const arms = sort === 'potion' ? POTIONS[base].arms : undefined;
  return {
    id,
    sort,
    base,
    name: book.name,
    plus: bonus,
    of,
    ...(book.of ? { toldBy: book.of } : {}),
    ...(thrown ? { thrown } : {}),
    ...(arms ? { arms } : {}),
    ...(part ? { part } : {}),
    ...(suit ? { suit } : {}),
    ...(isMistaken(id) ? { takenFor: book.guise ?? trueName(id) } : {}),
  };
}

/** What something is, however well those who have it know that, or null for a name nothing here goes by. */
export function itemBehind(name: string): MagicItem | null {
  return magicItemOf(trueName(name));
}

/**
 * What something nobody knew is written down by once they have learned what it is: as itself, or as what it is taken for
 * where it passes for something else, or is cursed and what told of it does not tell of that (see `CurseBook`).
 */
export function learnedName(name: string, by: 'study' | 'spell' | 'trial'): string {
  const id = trueName(name);
  const item = magicItemOf(id);
  if (!item) return id;
  const { guise, foolsSpells } = bookOf(item.sort, item.base);
  const curse = curseOn(id);
  if (!guise && !curse) return id;
  const isTold = by === 'spell' && !foolsSpells && (!curse || curse.tellsItself === true);
  return isTold ? id : asMistaken(id);
}

const SCROLL_ID = 'spell-scroll';

/** What a scroll of a spell goes by. */
export function scrollOf(spell: Pick<Spell, 'id'>): string {
  return `${SCROLL_ID}/${spell.id}`;
}

function bookOf(sort: MagicItem['sort'], base: string): ItemBook {
  return sort === 'potion' ? POTIONS[base] : sort === 'gear' ? GEAR[base] : SCROLL;
}

/** How many of something are found together, as dice, or nothing for what is found by itself. */
export function foundTogether(id: string): string | undefined {
  const item = itemBehind(id);
  return item ? bookOf(item.sort, item.base).found : undefined;
}

/** How hard a scroll is to come by, by the level of its spell. */
export function rarityOfScroll({ level }: Pick<Spell, 'level'>): Rarity {
  return RARITIES[level <= 1 ? 0 : level <= 3 ? 1 : level <= 5 ? 2 : level <= 8 ? 3 : 4];
}

/** How hard something is to come by in an edition, by its own bonus where it has one; nothing for a scroll. */
export function rarityOf({ sort, base, plus }: MagicItem, edition: RulesEdition): Rarity | undefined {
  if (sort === 'scroll') return undefined;
  const all = raritiesOf(bookOf(sort, base), edition);
  return plus > 0 && all.length > 1 ? all[plus - 1] : all[0];
}

/**
 * Every potion of an edition that is so hard to come by, one that may be against any kind of harm once for each, and
 * the ammunition as hard to come by that somebody of a party has a weapon for.
 */
export function potionsOf(rarity: Rarity, edition: RulesEdition, party: readonly Creature[] = []): string[] {
  const kinds = new Set(party.flatMap(({ arms }) => Object.keys(arms?.pack.ammo ?? {})));
  return Object.entries(POTIONS).flatMap(([base, book]) => {
    const { of } = book;
    return raritiesOf(book, edition).flatMap((one, at, all) => {
      if (one !== rarity) return [];
      if (of === 'harm') return WARDED_KINDS.map((kind) => `${base}/${kind}`);
      const bare = all.length > 1 ? `${base}-${at + 1}` : base;
      return of === 'ammo' ? [...kinds].map((kind) => `${bare}/${kind}`) : [bare];
    });
  });
}

/** The potions of healing, one for each step there is of how hard they are to come by, the weakest first. */
export const HEALING_POTIONS: readonly string[] = Object.keys(POTIONS).filter((base) =>
  /^potion-of-.*healing$/.test(base)
);

/**
 * Whether something to wear is any good to a creature, as an edition has it: one that goes on hooves wears what is made
 * for those and nothing else, and nobody else wears that.
 */
function isGoodTo({ where, suits }: GearBook, creature: Creature, of: string, edition: RulesEdition): boolean {
  return (where === 'hooves') === isHooved(creature) && suits(creature, of, edition);
}

/**
 * Whether something is any good to somebody who may come by it: a shield to one who knows how to use it, and a suit of
 * armour to one who may go in some armour it is made as.
 */
function isOfUse(book: GearBook, creature: Creature, of: string, edition: RulesEdition): boolean {
  if (book.where === 'shield' && !isOwn(creature) && !isTrainedWithShield(creature)) return false;
  return isGoodTo(book, creature, of, edition) && suitFor(book, creature, edition) !== undefined;
}

/**
 * Which suit a magic one is for somebody: the best of those it is made as that they may use, where they are not better
 * off with nothing on; blank for one that is no armour, and for one whose sheet is their own, of whom nobody knows.
 */
function suitFor(book: GearBook, creature: Creature, edition: RulesEdition): string | undefined {
  const { made, untrained } = book;
  if (!made || isOwn(creature)) return '';
  const suit = bestSuitFor(creature, made[edition], book);
  if (!suit || !untrained) return suit;
  const bare = lessWorn(creature.bare ?? creature, ['armour', 'shield'], edition);
  return acIn(suit, modifierOf(creature.scores[1])) >= bare.ac ? suit : undefined;
}

/** What {@link gearOf} came to for each party, by what was asked: a party that opens one thing opens the next. */
const GEAR_FOR = new WeakMap<readonly Creature[], Map<string, readonly string[]>>();

/**
 * Everything to wear of an edition that is so hard to come by and any good to somebody of a party, attuned to it too. A
 * suit of armour is there as each kind that one of them would have it be, but for one that is told from others of its
 * name by something else, which is there once for each of those, the kinds taken in turn, unless `every` one is asked
 * for.
 */
export function gearOf(
  rarity: Rarity,
  edition: RulesEdition,
  party: readonly Creature[],
  every = false
): readonly string[] {
  const known = GEAR_FOR.get(party) ?? new Map<string, readonly string[]>();
  GEAR_FOR.set(party, known);
  const which = `${rarity} ${edition} ${every}`;
  const gear = known.get(which) ?? gearFor(rarity, edition, party, every);
  known.set(which, gear);
  return gear;
}

function gearFor(rarity: Rarity, edition: RulesEdition, party: readonly Creature[], every: boolean): string[] {
  return Object.entries(GEAR).flatMap(([base, book]) =>
    raritiesOf(book, edition).flatMap((one, at, all) => {
      if (one !== rarity) return [];
      const bare = all.length > 1 ? `${base}-${at + 1}` : base;
      const kinds =
        book.of === 'harm'
          ? (book.kinds ?? WARDED_KINDS)
          : book.of === 'dragon'
            ? DRAGONS_TOLD
            : book.of === 'beads'
              ? [PLAIN_BEADS]
              : book.of === 'blow'
                ? [...new Set(party.flatMap(ownBlowsOf))].filter((name) => itemOfBlow(name) === undefined)
                : [''];
      const { blow, olderBlow } = book;
      const named = edition === '5.1' ? (olderBlow ?? blow) : blow;
      return kinds
        .filter((of) => !named || named.test(of))
        .flatMap((of, nth) => {
          const takers = party.filter(
            (creature) => isOfUse(book, creature, of, edition) && mayAttuneBy(book, creature, of, edition)
          );
          const suits = [...new Set(takers.map((creature) => suitFor(book, creature, edition) ?? ''))];
          const told = every || kinds.length < 2 || suits.length < 2 ? suits : [suits[nth % suits.length]];
          return told.map((suit) => [bare, of, suit].filter((word) => word !== '').join('/'));
        });
    })
  );
}

function raritiesOf({ rarity, older }: ItemBook, edition: RulesEdition): readonly Rarity[] {
  return edition === '5.1' ? (older ?? rarity) : rarity;
}

/**
 * Why somebody may not put something on: it is no good to them, they have it on, or they are attuned to all they may
 * be.
 */
export type GearRefusal = 'unsuited' | 'worn' | 'attuned';

/**
 * Why somebody may not have something on and be attuned to it, where it asks for that, besides what they have on, or null
 * where they may: `apart` is how many things they are attuned to that they do not have on.
 */
export function gearRefusal(
  creature: Creature,
  worn: readonly string[],
  id: string,
  edition: RulesEdition,
  apart = 0
): GearRefusal | null {
  const item = magicItemOf(id);
  if (item?.sort !== 'gear' || !isOfUse(GEAR[item.base], creature, item.of, edition)) return 'unsuited';
  if (item.suit && item.suit !== suitFor(GEAR[item.base], creature, edition)) return 'unsuited';
  if (worn.includes(id) && !mayHaveSeveral(id, edition)) return 'worn';
  if (!isAttuned(id, edition)) return null;
  const off = takenOffFor(worn, id);
  const attuned = worn.filter((one) => !off.includes(one) && isAttuned(one, edition)).length;
  return attuned + apart >= mostAttunedOf(creature, edition) ? 'attuned' : null;
}

/**
 * Whether somebody may have several of something on them at once: of a magic weapon that is neither to be attuned to nor
 * has anything to be counted, one for each hand and more to throw.
 */
export function mayHaveSeveral(id: string, edition: RulesEdition): boolean {
  return isMagicArm(id) && !isAttuned(id, edition) && storesOf(id, edition).size < 1;
}

/**
 * What somebody takes off as they put something on: the same thing where they have it on, and otherwise as
 * much of what they wear in the same place as makes room for it, the longest worn first. There is room for
 * two rings, for any number of the things that are only carried, and for every weapon there is.
 */
export function takenOffFor(worn: readonly string[], id: string): string[] {
  const item = itemBehind(id);
  if (item?.sort !== 'gear' || isMagicArm(id)) return [];
  const { where } = GEAR[item.base];
  const there = worn.filter((one) => {
    const other = itemBehind(one);
    return other?.sort === 'gear' && GEAR[other.base].where === where;
  });
  const same = there.filter((one) => itemBehind(one)?.base === item.base);
  const room = ROOM_IN[where] ?? 1;
  return same.length > 0 || there.length < room ? same : there.slice(0, there.length - room + 1);
}

/** Whether something has to be attuned to in an edition. */
export function isAttuned(id: string, edition: RulesEdition): boolean {
  const item = magicItemOf(id);
  return item?.sort === 'gear' && GEAR[item.base].attuned?.includes(edition) === true;
}

/** The places whose things are what somebody is clad in: armour, and a shield. */
const CLOTHES: readonly GearPlace[] = ['armour', 'shield'];

/**
 * Whether something to wear or to hold is any good to somebody, whatever else they have on: anybody may put armour on
 * and take up a shield, trained in that or not, but for what goes on hooves; the magic of armour that does not say which
 * it is asks for some it may be to be in.
 */
export function suitsWearer(creature: Creature, id: string, edition: RulesEdition): boolean {
  const item = itemBehind(id);
  if (item?.sort !== 'gear') return false;
  const book = GEAR[item.base];
  if (!CLOTHES.includes(book.where)) return isGoodTo(book, creature, item.of, edition);
  if (item.suit) return !isHooved(creature) && isWillingToWear(creature, item.suit);
  return book.made ? isWorn(book, creature, undefined, edition) : !isHooved(creature);
}

/**
 * Whether somebody is what the books ask whoever would be attuned to something to be, with what they are attuned to
 * already (see `GearBook.attunes`).
 */
export function mayAttune(
  creature: Creature,
  id: string,
  edition: RulesEdition,
  attuned: readonly string[] = []
): boolean {
  const item = magicItemOf(id);
  if (item?.sort !== 'gear') return false;
  return mayAttuneBy(GEAR[item.base], creature, item.of, edition, attuned);
}

/** Whether somebody is what the book of something asks of whoever would be attuned to it (see {@link mayAttune}). */
function mayAttuneBy(
  { attunes }: GearBook,
  creature: Creature,
  of: string,
  edition: RulesEdition,
  attuned: readonly string[] = []
): boolean {
  return attunes?.(creature, of, edition, attuned) ?? true;
}

/** The curse on something, or nothing where there is none. */
export function curseOn(id: string): CurseBook | undefined {
  const item = itemBehind(id);
  return item?.sort === 'gear' ? GEAR[item.base].curse : undefined;
}

/** The part of something cursed that has hold of somebody, which goes on with the thing itself off them. */
const CURSE = 'curse';

/** Whether a name is of the curse of something and not of the thing (see {@link curseOf}). */
export function isCurse(id: string): boolean {
  return wholeOfPart(id).part === CURSE;
}

/** Where something is worn or held; in the bag for whatever is not. */
export function placeOf({ sort, base }: Pick<MagicItem, 'sort' | 'base'>): GearPlace {
  return sort === 'gear' ? GEAR[base].where : 'bag';
}

/** Whether something is a magic weapon, which whoever has it strikes with whatever else it does for them. */
export function isMagicArm(id: string): boolean {
  const item = itemBehind(id);
  return item !== null && placeOf(item) === 'weapon';
}

/** What the curse of something goes by among what somebody has on them. */
export function curseOf(id: string): string {
  return partOf(id, CURSE);
}

/** Every store something has in an edition, by what is counted under it. */
export function storesOf(id: string, edition: RulesEdition): ReadonlyMap<string, ItemStore> {
  const { id: whole } = wholeOfPart(trueName(id));
  const item = magicItemOf(whole);
  if (item?.sort !== 'gear') return new Map();
  const { holds, holdsBy } = GEAR[item.base];
  return storesIn(holdsBy?.(item.of) ?? holds, whole, edition);
}

/** The store that is counted under a name, or nothing where no thing has one of it. */
export function storeNamed(name: string, edition: RulesEdition): ItemStore | undefined {
  return storesOf(name, edition).get(name);
}

/**
 * Whether something magic is what any of its kind is to one it does nothing for: a weapon to strike with, a staff that is
 * one as well, armour or a shield to be guarded by.
 */
export function isPlainlyOfUse(id: string, edition: RulesEdition): boolean {
  const item = itemBehind(id);
  if (item === null) return false;
  const isStruckWithToo = strikingOf(item, edition) !== undefined || GEAR[item.base]?.strikesAs !== undefined;
  return placeOf(item) === 'weapon' || CLOTHES.includes(placeOf(item)) || isStruckWithToo;
}

/** How something is struck with that is a staff (see `GearBook.strikes`). */
function strikingOf({ sort, base }: MagicItem, edition: RulesEdition): number | 'plain' | undefined {
  return sort === 'gear' ? GEAR[base].strikes?.[edition] : undefined;
}

/** Whether something is made as more than one kind of armour by an edition, so that which it is has to be told. */
export function isOfSeveral({ sort, base }: Pick<MagicItem, 'sort' | 'base'>, edition: RulesEdition): boolean {
  return sort === 'gear' && (GEAR[base].made?.[edition].length ?? 0) > 1;
}

/** What a name among what somebody has on them is of, whatever of that does anything for them (see `isOnlyWeapon`). */
function wornBehind(name: string): MagicItem | null {
  return itemBehind(isOnlyWeapon(name) ? wholeOfPart(name).id : name);
}

/** What somebody wears of the armour of the tables that is magic, whatever its magic does for them. */
export function clothesAmong(gear: readonly string[]): Clothes {
  const worn = gear.flatMap((name) => wornBehind(name) ?? []).filter(({ sort, part }) => sort === 'gear' && !part);
  const suit = worn.find((item) => item.suit)?.suit;
  const isShielded = worn.some((item) => placeOf(item) === 'shield');
  return { ...(suit ? { armour: suit } : {}), ...(isShielded ? { shield: true } : {}) };
}

/**
 * Whether magic armour or a shield is what somebody wears: the suit it is, or, of one that does not say, any that it may
 * be; a character of somebody's own is taken to.
 */
function isWorn({ where, made }: GearBook, creature: Creature, suit: ArmourName | undefined, edition: RulesEdition) {
  if (isOwn(creature)) return true;
  if (where === 'shield') return isKnownAs(creature, 'shield');
  const { wears } = creature;
  return wears !== undefined && (suit ? wears === suit : made?.[edition].includes(wears) === true);
}

/** Whether something somebody has on does anything for them: what they are clad in, or what is any good to them. */
function countsOn(book: GearBook, creature: Creature, { of, suit }: MagicItem, edition: RulesEdition): boolean {
  const isClothing = CLOTHES.includes(book.where) && isWorn(book, creature, suit, edition);
  return (isClothing || !CLOTHES.includes(book.where)) && isGoodTo(book, creature, of, edition);
}

/** What somebody wears, each thing once, in the order it is put on (see `GearBook.puts`). */
function inTurn(worn: readonly string[]): string[] {
  const turnOf = (name: string): number => {
    const item = wornBehind(name);
    const puts = item?.sort === 'gear' ? GEAR[item.base].puts : undefined;
    return puts === 'first' ? 0 : puts === 'last' ? 2 : 1;
  };
  const once = worn.filter((name, at) => isGift(name) || worn.indexOf(name) === at);
  return once.sort((a, b) => turnOf(a) - turnOf(b));
}

/** Whether a name is of something somebody has for good and not of a thing: each of several of one name counts. */
function isGift(name: string): boolean {
  return magicItemOf(name)?.toldBy === 'ability';
}

/** The place whose things are themselves what the armour class of their wearer goes by (see `Creature.acMore`). */
const BASES: readonly GearPlace[] = ['armour'];

/** A creature by the best base for one in no armour that anything it wears gives it, where that is better than its own. */
function onBase(creature: Creature, bases: readonly number[], acMore: number): Creature {
  if (bases.length < 1 || creature.wears) return creature;
  const ac = Math.max(...bases) + modifierOf(creature.scores[ABILITIES.indexOf('dex')]) + shieldOf(creature) + acMore;
  return ac > creature.ac ? { ...creature, ac } : creature;
}

/**
 * A creature with what it wears on it, in the clothes it has already (see {@link clothesAmong}), whatever is no good to
 * it left out, and as it is without (see `Creature.bare`).
 */
export function withGear(
  creature: Creature,
  worn: readonly string[] = [],
  edition: RulesEdition = DEFAULT_RULES_EDITION
): Creature {
  const places = new Set<string>();
  const gear: string[] = [];
  const bases: number[] = [];
  let acMore = 0;
  const armed = armedBy(creature, worn, edition);
  const geared = inTurn(worn).reduce((dressed, name) => {
    const isPlain = isOnlyWeapon(name);
    const item = isPlain ? wornBehind(name) : magicItemOf(name);
    if (item?.sort !== 'gear') return dressed;
    const book = GEAR[item.base];
    if (item.part === CURSE) {
      gear.push(name);
      return book.curse?.does?.(dressed, item.plus, item.of, edition) ?? { ...dressed };
    }
    if (isPlain) {
      if (CLOTHES.includes(book.where) && isWorn(book, creature, item.suit, edition)) places.add(book.where);
      return book.loosely?.(dressed, blowOfItem(wholeOfPart(name).id), edition) ?? dressed;
    }
    if (!countsOn(book, armed, item, edition)) return dressed;
    places.add(book.where);
    gear.push(name);
    if (book.base !== undefined) bases.push(book.base);
    const does = book.does(dressed, item.plus, item.of, edition, blowOfItem(name), trueName(name), worn);
    const made = stamped(asStaff(does, item, trueName(name), edition), storesOf(name, edition));
    if (!BASES.includes(book.where)) acMore += acAdded(dressed, made);
    return made;
  }, armed);
  if (geared === creature && places.size < 1) return creature;
  return {
    ...onBase(geared, bases, acMore),
    bare: creature,
    unenchanted: armed,
    magicOn: [...places],
    gear,
    ...(acMore > 0 ? { acMore } : {}),
  };
}

/** A creature whose blows with a staff are magic, and so much the better, where the magic of that has them be so. */
function asStaff(creature: Creature, item: MagicItem, id: string, edition: RulesEdition): Creature {
  const plus = strikingOf(item, edition);
  return typeof plus === 'number' ? withArm(creature, blowOfStaff(id), (blow) => sharpened(blow, plus)) : creature;
}

/** The plain weapon a staff is made as. */
const STAFF = 'Quarterstaff';

/** A creature with every weapon it has that is something magic, as plain as those of its own (see `takenUp`). */
function armedBy(creature: Creature, worn: readonly string[], edition: RulesEdition): Creature {
  return [...new Set(worn)].reduce((armed, name) => {
    const { id } = isOnlyWeapon(name) ? wholeOfPart(name) : { id: name };
    const item = itemBehind(id);
    if (item?.sort !== 'gear' || item.part) return armed;
    if (strikingOf(item, edition) !== undefined) {
      return takenUp(armed, { name: blowOfStaff(trueName(id)), of: STAFF, count: 1 }, edition);
    }
    const { where, strikesAs } = GEAR[item.base];
    if (strikesAs) {
      const made = isOnlyWeapon(name) ? strikesAs.slice(0, 1) : strikesAs;
      const thing = trueName(id);
      return made.reduce((all, of) => takenUp(all, { name: blowOfThing(thing, of), of, count: 1 }, edition), armed);
    }
    if (where !== 'weapon') return armed;
    return takenUp(
      armed,
      { name: blowOfItem(id), of: item.of, count: worn.filter((one) => one === name).length },
      edition
    );
  }, creature);
}

/** What something worn adds to the armour class of a creature, but for what comes of making it any quicker. */
function acAdded(before: Creature, after: Creature): number {
  const dex = ABILITIES.indexOf('dex');
  return after.ac - before.ac - (modifierOf(after.scores[dex]) - modifierOf(before.scores[dex]));
}

/** Something out of the pouch a side shares as one of it may use it, and the spell that casts, for what casts one. */
export interface PouchUse {
  readonly action: CreatureAction;
  readonly cast?: { readonly spell: Spell; readonly known: SpellKnown };
  /** How else than by drinking it, where it is used another way. */
  readonly way?: string;
}

/** The way an oil is used that is poured out on the ground. */
const POURED = 'pour';

/**
 * What a fighter may do out of the pouch its side shares, but for the scrolls in it (see `scrollsFor`): drink a potion
 * or pour it into somebody beside it, which takes an action by the older edition and a bonus action by the newer, or
 * throw what is thrown. By the newer, one with fast hands does with its bonus action what takes an action as well; by
 * the older, setting off something magic is none of what those are for.
 */
export function pouchUsesOf(
  { pouch = {}, edition, spellOf, leisure }: Battle,
  { side, creature }: Pick<Fighter, 'side' | 'creature'>,
  as: 'action' | 'bonus'
): PouchUse[] {
  if (side !== 'party') return [];
  const isFast = edition !== '5.1' && creature.traits?.some(({ does }) => does === 'fastHands');
  const isQuick = as === 'bonus' && !leisure && isFast;
  return Object.entries(pouch).flatMap(([id, count]): PouchUse[] => {
    const unknown = isUnknown(id);
    const item = count > 0 ? (unknown ? itemBehind(id) : magicItemOf(id)) : null;
    if (item?.arms) return [];
    if (unknown && (item?.sort !== 'potion' || item.thrown)) return [];
    if (item?.sort === 'potion') {
      const told = unknown ? { unknown: true as const } : {};
      const action: CreatureAction = { ...potionOf(item, edition, count), ...told };
      const castsOf = (one: SpellsAction, way?: string): PouchUse[] =>
        one.spells.flatMap((known) => {
          const spell = spellOf(known.spell);
          const cast = spell && { spell: { ...spell, ...known.as } as Spell, known };
          return cast ? [{ action: one, cast, ...(way ? { way } : {}) }] : [];
        });
      const poured = as === 'action' || isQuick ? pouringOf(item) : undefined;
      const pouring = poured ? castsOf(poured, POURED) : [];
      const takes = item.thrown || action.minutes || edition === '5.1' ? 'action' : 'bonus';
      if ((takes !== as && !isQuick) || (action.minutes && !leisure)) return pouring;
      return [...(action.kind === 'spells' ? castsOf(action) : [{ action }]), ...pouring];
    }
    return [];
  });
}

/**
 * Whether somebody can make a scroll of a spell out, whatever that does and however it is cast: it is of their calling,
 * or counts as one of it for them (see `SpellKnown.of`), or they know how magic items work.
 */
export function mayRead(
  { id, actions, traits }: Pick<Creature, 'id' | 'actions' | 'traits'>,
  { id: name, classes }: Pick<Spell, 'id' | 'classes'>
): boolean {
  const isIts = ({ spell, of }: SpellKnown): boolean => spell === name && of === id;
  return (
    classes?.includes(id) === true ||
    knowsDevices({ traits }) ||
    actions?.some((one) => one.kind === 'spells' && one.spells.some(isIts)) === true
  );
}

/**
 * What drinking a potion does by the rules of an edition, for one who drinks it themselves or has it poured into them,
 * or what throwing does for a thing that is thrown, of which there are so many to throw.
 */
export function potionOf({ id, base, of }: MagicItem, edition: RulesEdition = '5.2.1', count = 1): CreatureAction {
  const { heals, cures, gives, lasts, lastsTimes, harms, casts, minutes, thrown } = POTIONS[base];
  if (thrown) return { ...thrown(id, edition, count), pouch: true };
  const common = { name: id, text: '', range: 5, pouch: true, ...(minutes ? { minutes } : {}) } as const;
  const brewed = casts?.(edition);
  if (brewed) {
    const { spell, dc = 13 } = brewed;
    return { kind: 'spells', name: id, text: '', pouch: true, dc, bonus: dc - 8, spells: [spell] };
  }
  if (harms) return { kind: 'save', ...common, drunk: true, targets: 1, ...harms(edition) };
  if (!gives) return { kind: 'heal', ...common, dice: heals ?? '1', ...cures };
  const times = lastsTimes?.[edition];
  return {
    kind: 'gives',
    ...common,
    gives: gives(of, edition),
    lasts: typeof lasts === 'number' ? lasts : lasts?.[edition],
    ...(times ? { lastsTimes: times } : {}),
    ...cures,
  };
}

/** What pouring one out on the ground does instead of drinking it, for an oil that is any good so. */
function pouringOf({ id, base }: MagicItem): SpellsAction | undefined {
  const { poured } = POTIONS[base];
  return poured && { kind: 'spells', name: id, text: '', pouch: true, dc: 13, bonus: 5, spells: [poured] };
}

/**
 * Has everything of a name nobody knew what it is in the pouch a side shares be known for what it is, once one of them
 * has had it do that to somebody.
 */
export function knowFromUse(battle: Battle, { name, unknown }: Pick<CreatureAction, 'name' | 'unknown'>): void {
  const left = battle.pouch?.[asUnknown(name)] ?? 0;
  if (!unknown || !battle.pouch || left < 1) return;
  delete battle.pouch[asUnknown(name)];
  battle.pouch[name] = (battle.pouch[name] ?? 0) + left;
}

/** Takes something out of the pouch a side shares, one or several of it, or answers that there are not so many in it. */
export function takeOutOfPouch(battle: Battle, id: string, many = 1): boolean {
  const count = battle.pouch?.[id] ?? 0;
  if (!battle.pouch || count < many) return false;
  if (count > many) battle.pouch[id] = count - many;
  else delete battle.pouch[id];
  return true;
}
