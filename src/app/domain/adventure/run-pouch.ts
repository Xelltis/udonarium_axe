import { listOf, parsed, recordOf, strings, whole } from '@axe/domain/adventure/run-text';
import type { SpellStored } from '@axe/domain/rules5e/battle';
import type { Goods } from '@axe/domain/rules5e/gear-goods';
import type { ItemState, StoreState } from '@axe/domain/rules5e/item-charges';

/** What was found in something opened. */
export interface Loot {
  /** Pieces of gold. */
  readonly gold: number;
  /** What is magic, by what it goes by (see `magicItemOf`), one of a name for each there is. */
  readonly items: readonly string[];
}

/** What a short rest given to one thing alone is to bring: to be attuned to it, to be so no longer, or to learn what it is. */
export const FOCUS_ENDS = ['attune', 'part', 'learn'] as const;
export type FocusEnd = (typeof FOCUS_ENDS)[number];

/** The one thing somebody gives their next short rest to, and what for. */
export interface GearFocus {
  readonly id: string;
  readonly to: FocusEnd;
}

/**
 * What the party carries between them, and what each of them wears out of it. Everything is written down by what it goes
 * by, with how well it is known (see `item-names`).
 */
export interface RunPouch {
  readonly gold: number;
  /** The copper pieces besides, fewer than there are in a piece of gold (see {@link coinsIn}). */
  readonly change?: number;
  /** How many there are of each thing nobody wears, by what it goes by. */
  readonly items: Readonly<Record<string, number>>;
  /** What each of them wears, by the mark of their piece. */
  readonly worn: Readonly<Record<string, readonly string[]>>;
  /**
   * What each of them is attuned to, worn or not, the longest so first. Where none was ever written down, as before it
   * was, everybody is attuned to all they wear that has to be (see `attunedTo`).
   */
  readonly attuned?: Readonly<Record<string, readonly string[]>>;
  /** What each of them is under the curse of, worn or not. */
  readonly cursed?: Readonly<Record<string, readonly string[]>>;
  /** What each of them has for good by a book they read or a card they drew, by what that goes by. */
  readonly learnt?: Readonly<Record<string, readonly string[]>>;
  /** How those of what nobody wears stand that are not as good as new, one for each. */
  readonly kept?: Readonly<Record<string, readonly ItemState[]>>;
  /** What each of them gives their next short rest to. */
  readonly focus?: Readonly<Record<string, GearFocus>>;
  /** For how many seconds each of them has been far from what they are attuned to. */
  readonly apart?: Readonly<Record<string, Readonly<Record<string, number>>>>;
  /**
   * What the party has with no magic in it, by what each thing goes by (see `gear-goods`), counted by the use where it
   * is used up so. Where none was ever written down, as before it was, it is what they set out with.
   */
  readonly goods?: Goods;
  /** What of that those who go with the party have on, as an animal has a saddle, by the marks of their pieces. */
  readonly clad?: Readonly<Record<string, readonly string[]>>;
}

/** How many copper pieces there are in a piece of gold. */
export const COPPER_A_GOLD = 100;

/** What is written for a short rest that is given to nothing. */
const NO_FOCUS = '-';
const MOST_GOLD = 1e9;
const MOST_ALIKE = 999;
const MOST_GOODS = 99_999;
const MOST_SPENT = 9999;

/** Reads what the party carries, nothing for one that was never written down. */
export function readRunPouch(raw: unknown): RunPouch {
  const read = recordOf(parsed(raw));
  const change = whole(read['change'], 0, COPPER_A_GOLD - 1, 0);
  return {
    gold: whole(read['gold'], 0, MOST_GOLD, 0),
    items: readCounts(read['items'], MOST_ALIKE),
    worn: listsOf(read['worn']),
    ...(read['attuned'] ? { attuned: listsOf(read['attuned']) } : {}),
    ...filled('cursed', listsOf(read['cursed'])),
    ...filled('learnt', listsOf(read['learnt'])),
    ...filled('kept', readKept(read['kept'])),
    ...filled('focus', readFocus(read['focus'])),
    ...filled('apart', readApart(read['apart'])),
    ...(read['goods'] ? { goods: readCounts(read['goods'], MOST_GOODS) } : {}),
    ...filled('clad', listsOf(read['clad'])),
    ...(change > 0 ? { change } : {}),
  };
}

function readCounts(raw: unknown, most: number): Record<string, number> {
  return eachOf(raw, (count) => whole(count, 0, most, 0) || null);
}

/** Lists of names by the marks they are of, those with nothing in them left out. */
function listsOf(raw: unknown): Record<string, string[]> {
  return eachOf(raw, (list) => {
    const names = strings(listOf(list));
    return names.length > 0 ? names : null;
  });
}

function eachOf<T>(raw: unknown, read: (value: unknown) => T | null): Record<string, T> {
  return Object.fromEntries(
    Object.entries(recordOf(raw)).flatMap(([key, value]) => {
      const one = read(value);
      return one === null ? [] : [[key, one] as const];
    })
  );
}

function filled<K extends string, T extends object>(key: K, value: T): Partial<Record<K, T>> {
  return Object.keys(value).length > 0 ? ({ [key]: value } as Partial<Record<K, T>>) : {};
}

function readKept(raw: unknown): Record<string, ItemState[]> {
  return eachOf(raw, (list) => {
    const states = listOf(list).flatMap((state) => {
      const one = eachOf(state, readStore);
      return Object.keys(one).length > 0 ? [one] : [];
    });
    return states.length > 0 ? states : null;
  });
}

function readStore(raw: unknown): StoreState | null {
  const { used, waits, unused, spells } = recordOf(raw);
  const count = whole(used, 0, MOST_SPENT, 0);
  const left = listOf(waits).filter((one): one is number => typeof one === 'number' && one > 0);
  if (count < 1) return null;
  return {
    used: count,
    ...(left.length > 0 ? { waits: left } : {}),
    ...(typeof unused === 'number' && unused > 0 ? { unused } : {}),
    ...readSpellsIn(spells),
  };
}

/** The spells cast into something, one that tells no spell or no level left out. */
function readSpellsIn(raw: unknown): Pick<StoreState, 'spells'> {
  const spells = listOf(raw).flatMap((one): SpellStored[] => {
    const { known, by, dc, bonus, plus } = recordOf(one);
    const { spell, level, way, cr } = recordOf(known);
    if (typeof spell !== 'string' || typeof level !== 'number') return [];
    const number = (value: unknown, none: number): number => (typeof value === 'number' ? value : none);
    const told = { ...(typeof way === 'string' ? { way } : {}), ...(typeof cr === 'number' ? { cr } : {}) };
    const numbers = { dc: number(dc, 13), bonus: number(bonus, 5), plus: number(plus, 3) };
    return [{ known: { spell, level, ...told }, by: typeof by === 'string' ? by : '', ...numbers }];
  });
  return spells.length > 0 ? { spells } : {};
}

function readFocus(raw: unknown): Record<string, GearFocus> {
  return eachOf(raw, (value) => {
    const { id, to } = recordOf(value);
    const end = FOCUS_ENDS.find((one) => one === to);
    return typeof id === 'string' && id !== '' && end ? { id, to: end } : null;
  });
}

/** How a seat writes down what somebody is to give their next short rest to: nothing, or for what and to what. */
export function writeFocus(focus: GearFocus | null): string {
  return focus ? `${focus.to} ${focus.id}` : NO_FOCUS;
}

/** Reads what {@link writeFocus} wrote: nothing for one that is to give it to nothing. */
export function readFocusAsked(what: string): GearFocus | null {
  const at = what.indexOf(' ');
  const to = FOCUS_ENDS.find((one) => one === what.slice(0, at));
  const id = what.slice(at + 1);
  return at > 0 && to && id !== '' ? { id, to } : null;
}

function readApart(raw: unknown): Record<string, Record<string, number>> {
  return eachOf(raw, (value) => {
    const times = eachOf(value, (seconds) => (typeof seconds === 'number' && seconds > 0 ? seconds : null));
    return Object.keys(times).length > 0 ? times : null;
  });
}

/** Writes what the party carries, nothing at all where it is nothing. */
export function writeRunPouch(pouch: RunPouch): string {
  const read = readRunPouch(JSON.stringify(pouch));
  const { gold, items, worn, ...others } = read;
  const isEmpty = gold === 0 && [items, worn, others].every((one) => Object.keys(one).length < 1);
  return isEmpty ? '' : JSON.stringify(read);
}

/** How much money there is in a pouch, in copper pieces. */
export function coinsIn({ gold, change = 0 }: Pick<RunPouch, 'gold' | 'change'>): number {
  return gold * COPPER_A_GOLD + change;
}

/** The pouch with so many copper pieces in it for money, as much of that as can be in gold. */
export function withCoins(pouch: RunPouch, copper: number): RunPouch {
  const { change: _, ...others } = pouch;
  const change = copper % COPPER_A_GOLD;
  return { ...others, gold: Math.floor(copper / COPPER_A_GOLD), ...(change > 0 ? { change } : {}) };
}

/** The pouch with what was found put in it. */
export function intoPouch(pouch: RunPouch, { gold, items }: Loot): RunPouch {
  const held = { ...pouch.items };
  for (const id of items) held[id] = (held[id] ?? 0) + 1;
  return { ...pouch, gold: pouch.gold + gold, items: held };
}

/** The pouch with one thing fewer of a name in it, or null where it holds none. */
export function outOfPouch(pouch: RunPouch, id: string): RunPouch | null {
  const count = Object.hasOwn(pouch.items, id) ? pouch.items[id] : 0;
  if (count < 1) return null;
  const { [id]: _, ...others } = pouch.items;
  return { ...pouch, items: count > 1 ? { ...others, [id]: count - 1 } : others };
}

/** What one of those who go with the party has on of its goods. */
export function cladBy({ clad = {} }: Pick<RunPouch, 'clad'>, mark: string): readonly string[] {
  return Object.hasOwn(clad, mark) ? clad[mark] : [];
}

/** What one of the party wears. */
export function wornBy({ worn }: RunPouch, mark: string): readonly string[] {
  return Object.hasOwn(worn, mark) ? worn[mark] : [];
}
