import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { knowsDevices, mostAttunedOf } from '@axe/domain/rules5e/device-lore';
import {
  type CurseBook,
  type GearBook,
  type GearPlace,
  type ItemBook,
  ownBlowsOf,
  RARITIES,
  type Rarity,
  type ToldBy,
  WARDED_KINDS,
} from '@axe/domain/rules5e/gear-kit';
import { isHooved } from '@axe/domain/rules5e/hooves';
import { asMistaken, asUnknown, isMistaken, isUnknown, trueName } from '@axe/domain/rules5e/item-names';
import { isOnlyWeapon, type ItemStore, partOf, stamped, storesIn, wholeOfPart } from '@axe/domain/rules5e/item-stores';
import { takenUp } from '@axe/domain/rules5e/magic-arms';
import { CALLING_GEMS } from '@axe/domain/rules5e/magic-called';
import { GEAR } from '@axe/domain/rules5e/magic-gear';
import {
  ABILITIES,
  type BoonGiven,
  type Creature,
  type CreatureAction,
  DAMAGE_KINDS,
  type DamageKind,
  DEFAULT_RULES_EDITION,
  modifierOf,
  type RulesEdition,
  type SaveAction,
  type Spell,
  type SpellKnown,
  type SpellsAction,
} from '@axe/domain/rules5e/rules-data';
import { blowOfItem, itemOfBlow } from '@axe/domain/rules5e/weapons';

/** What a potion does to whoever drinks it. */
interface PotionBook extends ItemBook {
  readonly heals?: string;
  readonly gives?: (of: string, edition: RulesEdition) => BoonGiven;
  /** How many rounds it lasts. */
  readonly lasts?: number;
  /** What throwing it does, for a thing that is thrown in a fight and never drunk. */
  readonly thrown?: (id: string) => SaveAction | SpellsAction;
  /** Whether it is ammunition, which is shot with a weapon, or an oil weapons and ammunition are coated with. */
  readonly arms?: 'shot' | 'coats';
}

const HOUR = 600;
const MINUTE = 10;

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
    gives: () => ({ climbs: true }),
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
  },
  'bead-of-force': {
    name: 'Bead of Force',
    rarity: ['rare'],
    found: '1d4+4',
    thrown: (name) => ({
      kind: 'save',
      name,
      text: '',
      save: 'dex',
      dc: 15,
      area: { shape: 'sphere', size: 10, range: 60 },
      fail: { damage: [{ dice: '5d4', type: 'force' }] },
      byMagic: true,
    }),
  },
  'necklace-of-fireballs': {
    name: 'Necklace of Fireballs',
    rarity: ['rare'],
    thrown: (name) => ({ kind: 'spells', name, text: '', dc: 15, bonus: 7, spells: [{ spell: 'fireball' }] }),
  },
  ...CALLING_GEMS,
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
 * Something magic an adventure may turn up. It goes by a name that says all there is to it, as `armour-1`,
 * `weapon-2/Longsword`, `potion-of-resistance/fire` or `spell-scroll/fireball`, so that a list of such
 * names is all that has to be kept of a pouch.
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
  /** The kind of harm, the blow or the spell that tells it from others of the name, or nothing. */
  readonly of: string;
  readonly toldBy?: ToldBy;
  /** Whether it is thrown in a fight, and of no use out of one. */
  readonly thrown?: boolean;
  /** Whether it is ammunition, or an oil for weapons and ammunition, neither of which is drunk. */
  readonly arms?: 'shot' | 'coats';
  /** The part of what it does that is meant, where only that is (see `partOf`). */
  readonly part?: string;
  /** What it is taken for by those who have it, by what that goes by: itself, where only its curse is not known. */
  readonly takenFor?: string;
}

const ID = /^~?([a-z]+(?:-[a-z]+)*)(?:-([1-3]))?(?:\/([^:]+))?(?::([a-z]+(?:-[a-z]+)*))?$/;

/**
 * Reads the name of something magic, or null for one nothing here goes by, and for one of those who have it nobody knows
 * what it is (see `asUnknown`), of whom {@link itemBehind} tells.
 */
export function magicItemOf(id: string): MagicItem | null {
  const [, base = '', plus = '0', of = '', part = ''] = ID.exec(id) ?? [];
  const sort = Object.hasOwn(POTIONS, base) ? 'potion' : Object.hasOwn(GEAR, base) ? 'gear' : 'scroll';
  if (sort === 'scroll' && base !== SCROLL_ID) return null;
  const book = bookOf(sort, base);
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

/** Everything to wear of an edition that is so hard to come by and any good to somebody of a party, attuned to it too. */
export function gearOf(rarity: Rarity, edition: RulesEdition, party: readonly Creature[]): string[] {
  return Object.entries(GEAR).flatMap(([base, book]) =>
    raritiesOf(book, edition).flatMap((one, at, all) => {
      if (one !== rarity) return [];
      const bare = all.length > 1 ? `${base}-${at + 1}` : base;
      const kinds =
        book.of === 'harm'
          ? (book.kinds ?? WARDED_KINDS)
          : book.of === 'blow'
            ? [...new Set(party.flatMap(ownBlowsOf))].filter((name) => itemOfBlow(name) === undefined)
            : [''];
      const { blow, olderBlow } = book;
      const named = edition === '5.1' ? (olderBlow ?? blow) : blow;
      return kinds
        .filter((of) => !named || named.test(of))
        .filter((of) =>
          party.some((creature) => isGoodTo(book, creature, of, edition) && mayAttuneBy(book, creature, of, edition))
        )
        .map((of) => (of === '' ? bare : `${bare}/${of}`));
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
  if (item?.sort !== 'gear' || !isGoodTo(GEAR[item.base], creature, item.of, edition)) return 'unsuited';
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

/** Whether something to wear or to hold is any good to somebody, whatever else they have on. */
export function suitsWearer(creature: Creature, id: string, edition: RulesEdition): boolean {
  const item = itemBehind(id);
  return item?.sort === 'gear' && isGoodTo(GEAR[item.base], creature, item.of, edition);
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
  return item?.sort === 'gear' ? storesIn(GEAR[item.base].holds, whole, edition) : new Map();
}

/** The store that is counted under a name, or nothing where no thing has one of it. */
export function storeNamed(name: string, edition: RulesEdition): ItemStore | undefined {
  return storesOf(name, edition).get(name);
}

/**
 * A creature with what it wears on it, whatever is no good to it left out, and as it is without (see `Creature.bare`).
 */
export function withGear(
  creature: Creature,
  worn: readonly string[] = [],
  edition: RulesEdition = DEFAULT_RULES_EDITION
): Creature {
  const places = new Set<string>();
  const gear: string[] = [];
  let acMore = 0;
  const armed = armedBy(creature, worn, edition);
  const geared = [...new Set(worn)].reduce((dressed, id) => {
    const item = isOnlyWeapon(id) ? null : magicItemOf(id);
    if (item?.sort !== 'gear') return dressed;
    if (item.part === CURSE) {
      gear.push(id);
      return GEAR[item.base].curse?.does?.(dressed, item.plus, item.of, edition) ?? { ...dressed };
    }
    if (!isGoodTo(GEAR[item.base], creature, item.of, edition)) return dressed;
    places.add(GEAR[item.base].where);
    gear.push(id);
    const does = GEAR[item.base].does(dressed, item.plus, item.of, edition, blowOfItem(id));
    const made = stamped(does, storesOf(id, edition));
    if (!BASES.includes(GEAR[item.base].where)) acMore += acAdded(dressed, made);
    return made;
  }, armed);
  if (geared === creature) return creature;
  return {
    ...geared,
    bare: creature,
    unenchanted: armed,
    magicOn: [...places],
    gear,
    ...(acMore > 0 ? { acMore } : {}),
  };
}

/** A creature with every weapon it has that is something magic, as plain as those of its own (see `takenUp`). */
function armedBy(creature: Creature, worn: readonly string[], edition: RulesEdition): Creature {
  return [...new Set(worn)].reduce((armed, name) => {
    const { id } = isOnlyWeapon(name) ? wholeOfPart(name) : { id: name };
    const item = itemBehind(id);
    if (item?.sort !== 'gear' || item.part || GEAR[item.base].where !== 'weapon') return armed;
    return takenUp(
      armed,
      { name: blowOfItem(id), of: item.of, count: worn.filter((one) => one === name).length },
      edition
    );
  }, creature);
}

/** The places what is worn on them is what the armour class of its wearer goes by (see `Creature.acMore`). */
const BASES: readonly string[] = ['armour', 'body'];

/** What something worn adds to the armour class of a creature, but for what comes of making it any quicker. */
function acAdded(before: Creature, after: Creature): number {
  const dex = ABILITIES.indexOf('dex');
  return after.ac - before.ac - (modifierOf(after.scores[dex]) - modifierOf(before.scores[dex]));
}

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
): { action: CreatureAction; spell?: Spell }[] {
  if (side !== 'party') return [];
  const isFast = edition !== '5.1' && creature.traits?.some(({ does }) => does === 'fastHands');
  const isQuick = as === 'bonus' && !leisure && isFast;
  return Object.entries(pouch).flatMap(([id, count]) => {
    const unknown = isUnknown(id);
    const item = count > 0 ? (unknown ? itemBehind(id) : magicItemOf(id)) : null;
    if (item?.arms) return [];
    if (unknown && (item?.sort !== 'potion' || item.thrown)) return [];
    if (item?.sort === 'potion') {
      const action: CreatureAction = { ...potionOf(item, edition), ...(unknown ? { unknown: true as const } : {}) };
      const spell = action.kind === 'spells' ? spellOf(action.spells[0].spell) : undefined;
      const takes = item.thrown || edition === '5.1' ? 'action' : 'bonus';
      return takes === as || isQuick ? [{ action, ...(spell ? { spell } : {}) }] : [];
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
 * or what throwing does for a thing that is thrown.
 */
export function potionOf({ id, base, of }: MagicItem, edition: RulesEdition = '5.2.1'): CreatureAction {
  const { heals, gives, lasts, thrown } = POTIONS[base];
  if (thrown) return { ...thrown(id), pouch: true };
  const common = { name: id, text: '', range: 5, pouch: true } as const;
  return gives
    ? { kind: 'gives', ...common, gives: gives(of, edition), lasts }
    : { kind: 'heal', ...common, dice: heals ?? '1' };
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

/** Takes one of something out of the pouch a side shares, or answers that there is none in it. */
export function takeOutOfPouch(battle: Battle, id: string): boolean {
  const count = battle.pouch?.[id] ?? 0;
  if (!battle.pouch || count < 1) return false;
  if (count > 1) battle.pouch[id] = count - 1;
  else delete battle.pouch[id];
  return true;
}
