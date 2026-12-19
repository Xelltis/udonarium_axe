import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import {
  type GearPlace,
  type ItemBook,
  ownBlowsOf,
  RARITIES,
  type Rarity,
  type ToldBy,
  WARDED_KINDS,
} from '@axe/domain/rules5e/gear-kit';
import { CALLING_GEMS } from '@axe/domain/rules5e/magic-called';
import { GEAR } from '@axe/domain/rules5e/magic-gear';
import {
  type BoonGiven,
  type Creature,
  type CreatureAction,
  DAMAGE_KINDS,
  type DamageKind,
  DEFAULT_RULES_EDITION,
  type RulesEdition,
  type SaveAction,
  type Spell,
  type SpellsAction,
} from '@axe/domain/rules5e/rules-data';

/** What a potion does to whoever drinks it. */
interface PotionBook extends ItemBook {
  readonly heals?: string;
  readonly gives?: (of: string) => BoonGiven;
  /** How many rounds it lasts. */
  readonly lasts?: number;
  /** What throwing it does, for a thing that is thrown in a fight and never drunk. */
  readonly thrown?: (id: string) => SaveAction | SpellsAction;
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
    gives: () => ({ conditions: ['invisible'], endsOnAct: true }),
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
  'potion-of-flying': {
    name: 'Potion of Flying',
    rarity: ['veryRare'],
    gives: () => ({ fly: 30 }),
    lasts: HOUR,
  },
  'restorative-ointment': {
    name: 'Restorative Ointment',
    rarity: [],
    older: ['uncommon'],
    heals: '2d8+2',
  },
  'bead-of-force': {
    name: 'Bead of Force',
    rarity: ['rare'],
    thrown: (name) => ({
      kind: 'save',
      name,
      text: '',
      save: 'dex',
      dc: 15,
      area: { shape: 'sphere', size: 10, range: 60 },
      fail: { damage: [{ dice: '5d4', type: 'force' }] },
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
    gives: () => ({ ac: 2, speedTimes: 2, extraAttack: true }),
    lasts: MINUTE,
  },
};

const SCROLL: ItemBook = { name: 'Spell Scroll', rarity: [], of: 'spell' };

/** How many things there is room for in the places that have room for more than one. */
const ROOM_IN: Partial<Record<GearPlace, number>> = { ring: 2, bag: Infinity };

/** How many things somebody may be attuned to at once. */
export const MOST_ATTUNED = 3;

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
}

const ID = /^([a-z]+(?:-[a-z]+)*)(?:-([1-3]))?(?:\/(.+))?$/;

/** Reads the name of something magic, or null for one nothing here goes by. */
export function magicItemOf(id: string): MagicItem | null {
  const [, base = '', plus = '0', of = ''] = ID.exec(id) ?? [];
  const sort = Object.hasOwn(POTIONS, base) ? 'potion' : Object.hasOwn(GEAR, base) ? 'gear' : 'scroll';
  if (sort === 'scroll' && base !== SCROLL_ID) return null;
  const book = bookOf(sort, base);
  const isWhole = book.of === undefined ? of === '' : of !== '';
  const bonus = Number(plus);
  if (!isWhole || book.rarity.length > 1 !== bonus > 0) return null;
  if (book.of === 'harm' && !(book.kinds ?? WARDED_KINDS).includes(of as DamageKind)) return null;
  const thrown = sort === 'potion' && POTIONS[base].thrown !== undefined;
  return {
    id,
    sort,
    base,
    name: book.name,
    plus: bonus,
    of,
    ...(book.of ? { toldBy: book.of } : {}),
    ...(thrown ? { thrown } : {}),
  };
}

const SCROLL_ID = 'spell-scroll';

/** What a scroll of a spell goes by. */
export function scrollOf(spell: Pick<Spell, 'id'>): string {
  return `${SCROLL_ID}/${spell.id}`;
}

function bookOf(sort: MagicItem['sort'], base: string): ItemBook {
  return sort === 'potion' ? POTIONS[base] : sort === 'gear' ? GEAR[base] : SCROLL;
}

/** How hard a scroll is to come by, by the level of its spell. */
export function rarityOfScroll({ level }: Pick<Spell, 'level'>): Rarity {
  return RARITIES[level <= 1 ? 0 : level <= 3 ? 1 : level <= 5 ? 2 : level <= 8 ? 3 : 4];
}

/** Every potion of an edition that is so hard to come by, one that may be against any kind of harm once for each. */
export function potionsOf(rarity: Rarity, edition: RulesEdition): string[] {
  return Object.entries(POTIONS)
    .filter(([, book]) => raritiesOf(book, edition).includes(rarity))
    .flatMap(([base, { of }]) => (of === 'harm' ? WARDED_KINDS.map((kind) => `${base}/${kind}`) : [base]));
}

/** The potions of healing, one for each step there is of how hard they are to come by, the weakest first. */
export const HEALING_POTIONS: readonly string[] = Object.keys(POTIONS).filter((base) =>
  /^potion-of-.*healing$/.test(base)
);

/** Everything to wear of an edition that is so hard to come by and any good to somebody of a party. */
export function gearOf(rarity: Rarity, edition: RulesEdition, party: readonly Creature[]): string[] {
  return Object.entries(GEAR).flatMap(([base, book]) =>
    raritiesOf(book, edition).flatMap((one, at, all) => {
      if (one !== rarity) return [];
      const bare = all.length > 1 ? `${base}-${at + 1}` : base;
      const kinds =
        book.of === 'harm'
          ? (book.kinds ?? WARDED_KINDS)
          : book.of === 'blow'
            ? [...new Set(party.flatMap(ownBlowsOf))]
            : [''];
      const { blow, olderBlow } = book;
      const named = edition === '5.1' ? (olderBlow ?? blow) : blow;
      return kinds
        .filter((of) => !named || named.test(of))
        .filter((of) => party.some((creature) => book.suits(creature, of, edition)))
        .map((of) => (of === '' ? bare : `${bare}/${of}`));
    })
  );
}

function raritiesOf({ rarity, older }: ItemBook, edition: RulesEdition): readonly Rarity[] {
  return edition === '5.1' ? (older ?? rarity) : rarity;
}

/** Why somebody may not put something on: it is no good to them, they have it on, or they are attuned to all they may be. */
export type GearRefusal = 'unsuited' | 'worn' | 'attuned';

/** Why somebody may not put something on over what they have on, or null where they may. */
export function gearRefusal(
  creature: Creature,
  worn: readonly string[],
  id: string,
  edition: RulesEdition
): GearRefusal | null {
  const item = magicItemOf(id);
  if (item?.sort !== 'gear' || !GEAR[item.base].suits(creature, item.of, edition)) return 'unsuited';
  if (worn.includes(id)) return 'worn';
  if (!isAttuned(id, edition)) return null;
  const off = takenOffFor(worn, id);
  const attuned = worn.filter((one) => !off.includes(one) && isAttuned(one, edition)).length;
  return attuned >= MOST_ATTUNED ? 'attuned' : null;
}

/**
 * What somebody takes off as they put something on: the same thing where they have it on, and otherwise as
 * much of what they wear in the same place as makes room for it, the longest worn first. There is room for
 * two rings, and for any number of the things that are only carried.
 */
export function takenOffFor(worn: readonly string[], id: string): string[] {
  const item = magicItemOf(id);
  if (item?.sort !== 'gear') return [];
  const placeOf = ({ base, of }: MagicItem): string => {
    const { where } = GEAR[base];
    return where === 'weapon' ? `weapon/${of}` : where;
  };
  const there = worn.filter((one) => {
    const other = magicItemOf(one);
    return other?.sort === 'gear' && placeOf(other) === placeOf(item);
  });
  const same = there.filter((one) => magicItemOf(one)?.base === item.base);
  const room = ROOM_IN[GEAR[item.base].where] ?? 1;
  return same.length > 0 || there.length < room ? same : there.slice(0, there.length - room + 1);
}

/** Whether something has to be attuned to in an edition. */
export function isAttuned(id: string, edition: RulesEdition): boolean {
  const item = magicItemOf(id);
  return item?.sort === 'gear' && GEAR[item.base].attuned?.includes(edition) === true;
}

/** A creature with what it wears on it, whatever is no good to it left out. */
export function withGear(
  creature: Creature,
  worn: readonly string[] = [],
  edition: RulesEdition = DEFAULT_RULES_EDITION
): Creature {
  return worn.reduce((dressed, id) => {
    const item = magicItemOf(id);
    if (item?.sort !== 'gear' || !GEAR[item.base].suits(creature, item.of, edition)) return dressed;
    return GEAR[item.base].does(dressed, item.plus, item.of, edition);
  }, creature);
}

/**
 * What a fighter may do out of the pouch its side shares: drink a potion or pour it into somebody beside
 * it, which takes an action by the older edition and a bonus action by the newer, and read a scroll of a
 * spell its calling knows of.
 */
export function pouchUsesOf(
  { pouch = {}, edition, spellOf }: Battle,
  { side, creature }: Pick<Fighter, 'side' | 'creature'>,
  as: 'action' | 'bonus'
): { action: CreatureAction; scroll?: Spell }[] {
  if (side !== 'party') return [];
  return Object.entries(pouch).flatMap(([id, count]) => {
    const item = count > 0 ? magicItemOf(id) : null;
    if (item?.sort === 'potion') {
      const action = potionOf(item);
      const scroll = action.kind === 'spells' ? spellOf(action.spells[0].spell) : undefined;
      const takes = item.thrown || edition === '5.1' ? 'action' : 'bonus';
      return takes === as ? [{ action, ...(scroll ? { scroll } : {}) }] : [];
    }
    if (item?.sort !== 'scroll') return [];
    const spell = spellOf(item.of);
    if (!spell || spell.cast !== as || !mayRead(creature, spell)) return [];
    return [{ action: scrollAction(item, spell), scroll: spell }];
  });
}

/** Whether somebody can make a scroll of a spell out: it is of their calling, and something the rules here do. */
export function mayRead({ id }: Pick<Creature, 'id'>, { classes, kind, cast }: Spell): boolean {
  const isDone = kind !== 'text' && kind !== 'counter' && kind !== 'dispel';
  return isDone && (cast === 'action' || cast === 'bonus') && classes?.includes(id) === true;
}

/**
 * What drinking a potion does, for one who drinks it themselves or has it poured into them, or what
 * throwing does for a thing that is thrown.
 */
export function potionOf({ id, base, of }: MagicItem): CreatureAction {
  const { heals, gives, lasts, thrown } = POTIONS[base];
  if (thrown) return { ...thrown(id), pouch: true };
  const common = { name: id, text: '', range: 5, pouch: true } as const;
  return gives
    ? { kind: 'gives', ...common, gives: gives(of), lasts }
    : { kind: 'heal', ...common, dice: heals ?? '1' };
}

function scrollAction({ id, of }: MagicItem, { level }: Spell): SpellsAction {
  const strength = level <= 2 ? 0 : level <= 4 ? 1 : level <= 6 ? 2 : level <= 8 ? 3 : 4;
  return {
    kind: 'spells',
    name: id,
    text: '',
    pouch: true,
    dc: SCROLL_DCS[strength],
    bonus: SCROLL_DCS[strength] - 8,
    spells: [{ spell: of }],
  };
}

/** How hard the spell of a scroll is to resist, by how high its level is; what it adds to hit is eight less. */
const SCROLL_DCS = [13, 15, 17, 18, 19] as const;

/** Takes one of something out of the pouch a side shares, or answers that there is none in it. */
export function takeOutOfPouch(battle: Battle, id: string): boolean {
  const count = battle.pouch?.[id] ?? 0;
  if (!battle.pouch || count < 1) return false;
  if (count > 1) battle.pouch[id] = count - 1;
  else delete battle.pouch[id];
  return true;
}
