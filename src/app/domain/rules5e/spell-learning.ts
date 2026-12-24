import { seedOf } from '@axe/core/util/seeded-random';
import type { Ability, Readying, RulesEdition, Spell, SpellBent } from '@axe/domain/rules5e/rules-data';

/** The spells of each book, by the ids of them. */
const BY_ID = new WeakMap<readonly Spell[], ReadonlyMap<string, Spell>>();

/** The spells of a book by the ids of them. */
export function spellsById(spells: readonly Spell[]): ReadonlyMap<string, Spell> {
  const known = BY_ID.get(spells) ?? new Map(spells.map((one) => [one.id, one]));
  BY_ID.set(spells, known);
  return known;
}

/** The adventurers who cast spells by their calling. */
export const CASTER_ROLES = ['bard', 'cleric', 'druid', 'paladin', 'ranger', 'sorcerer', 'warlock', 'wizard'] as const;
export type CasterRole = (typeof CASTER_ROLES)[number];

/** A spell an adventurer has at hand. */
export interface SpellReady {
  spell: string;
  /** The level it is written at, nought for a cantrip. */
  level: number;
  /** Whether it is there without taking the place of another, for its calling, its people or its past. */
  isExtra?: boolean;
  /** Whether it may be cast once between two long rests without a slot. */
  isFree?: boolean;
  /** How many times it may be cast so, where that is more than once. */
  freeTimes?: number;
  /** Whether it may only be cast that once, with no slot at all. */
  isOnlyFree?: boolean;
  /** The level it is cast at without a slot, where that is not its own. */
  freeLevel?: number;
  /** Whether it may be cast at its lowest level without a slot, as often as it likes. */
  isAtWill?: boolean;
  /** Whether a short rest as well gives back what may be cast without a slot. */
  isShort?: boolean;
  /** Whether no damage breaks concentration on it. */
  isSteady?: boolean;
  /** Whether the save casting it so without a slot asks of its caster is made without a roll (see `Spell.strains`). */
  isSure?: boolean;
  /** What of it is otherwise than its book has it. */
  as?: SpellBent;
  /** The calling a cantrip is one of, where it is there by that: not by its people, nor out of the list of another. */
  of?: CasterRole;
  /** The ability it is cast with, for one that was learnt by a feat or a people and not by the calling. */
  by?: Ability;
}

/** The slots of each level of spell one who casts with all its might has, by its level. */
const FULL: readonly (readonly number[])[] = [
  [2],
  [3],
  [4, 2],
  [4, 3],
  [4, 3, 2],
  [4, 3, 3],
  [4, 3, 3, 1],
  [4, 3, 3, 2],
  [4, 3, 3, 3, 1],
  [4, 3, 3, 3, 2],
  [4, 3, 3, 3, 2, 1],
  [4, 3, 3, 3, 2, 1],
  [4, 3, 3, 3, 2, 1, 1],
  [4, 3, 3, 3, 2, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 2, 1, 1],
];

/** The same of one who casts with half its might, the paladin and the ranger, from the first level. */
const HALF: readonly (readonly number[])[] = [
  [2],
  [2],
  [3],
  [3],
  [4, 2],
  [4, 2],
  [4, 3],
  [4, 3],
  [4, 3, 2],
  [4, 3, 2],
  [4, 3, 3],
  [4, 3, 3],
  [4, 3, 3, 1],
  [4, 3, 3, 1],
  [4, 3, 3, 2],
  [4, 3, 3, 2],
  [4, 3, 3, 3, 1],
  [4, 3, 3, 3, 1],
  [4, 3, 3, 3, 2],
  [4, 3, 3, 3, 2],
];

/** How many slots a warlock has, and of what level they all are, by its level. */
const PACT: readonly (readonly [count: number, level: number])[] = [
  [1, 1],
  [2, 1],
  [2, 2],
  [2, 2],
  [2, 3],
  [2, 3],
  [2, 4],
  [2, 4],
  [2, 5],
  [2, 5],
  ...Array.from({ length: 6 }, (): [number, number] => [3, 5]),
  ...Array.from({ length: 4 }, (): [number, number] => [4, 5]),
];

/** The spell slots of a caster of a level, by the level of slot. */
export function slotsOf(role: CasterRole, level: number, edition: RulesEdition): Record<string, number> {
  if (role === 'warlock') {
    const [count, at] = PACT[level - 1];
    return { [at]: count };
  }
  return Object.fromEntries(countsOf(role, level, edition).map((count, at) => [`${at + 1}`, count]));
}

/** The slots of one who casts with all their might at a level, by the level of slot. */
export function fullSlotsAt(level: number): Record<string, number> {
  return Object.fromEntries((FULL[level - 1] ?? []).map((count, at) => [`${at + 1}`, count]));
}

/** How many slots of each level of spell from the first a caster of a level has, for any but a warlock. */
function countsOf(role: CasterRole, level: number, edition: RulesEdition): readonly number[] {
  const isHalf = role === 'paladin' || role === 'ranger';
  if (isHalf && edition === '5.1' && level < 2) return [];
  return (isHalf ? HALF : FULL)[level - 1];
}

/** The highest level of spell a caster of a level has a slot for. */
export function highestSlotOf(role: CasterRole, level: number, edition: RulesEdition): number {
  return role === 'warlock' ? PACT[level - 1][1] : countsOf(role, level, edition).length;
}

/** A count that grows at the fourth and the tenth level. */
const grows = (first: number): readonly number[] =>
  Array.from({ length: 20 }, (_, at) => first + (at >= 3 ? 1 : 0) + (at >= 9 ? 1 : 0));

/** How many cantrips each knows, by its level; the paladin and the ranger know none. */
const CANTRIPS: Readonly<Partial<Record<CasterRole, readonly number[]>>> = {
  bard: grows(2),
  cleric: grows(3),
  druid: grows(2),
  sorcerer: grows(4),
  warlock: grows(2),
  wizard: grows(3),
};

/** How many spells of the first level and up each has ready, by its level, where the edition fixes the number. */
const READY: Readonly<Record<RulesEdition, Partial<Record<CasterRole, readonly number[]>>>> = {
  '5.2.1': {
    bard: [4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 17, 18, 18, 19, 20, 21, 22],
    cleric: [4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 17, 18, 18, 19, 20, 21, 22],
    druid: [4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 17, 18, 18, 19, 20, 21, 22],
    paladin: [2, 3, 4, 5, 6, 6, 7, 7, 9, 9, 10, 10, 11, 11, 12, 12, 14, 14, 15, 15],
    ranger: [2, 3, 4, 5, 6, 6, 7, 7, 9, 9, 10, 10, 11, 11, 12, 12, 14, 14, 15, 15],
    sorcerer: [2, 4, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 17, 18, 18, 19, 20, 21, 22],
    warlock: [2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 11, 11, 12, 12, 13, 13, 14, 14, 15, 15],
    wizard: [4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 18, 19, 21, 22, 23, 24, 25],
  },
  '5.1': {
    bard: [4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 15, 15, 16, 18, 19, 19, 20, 22, 22, 22],
    ranger: [0, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11],
    sorcerer: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 12, 13, 13, 14, 14, 15, 15, 15, 15],
    warlock: [2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 11, 11, 12, 12, 13, 13, 14, 14, 15, 15],
  },
};

/** How many cantrips a caster of a level knows. */
export function cantripsOf(role: CasterRole, level: number): number {
  return CANTRIPS[role]?.[level - 1] ?? 0;
}

/**
 * How many spells of the first level and up a caster of a level has ready: by the table of its edition, or,
 * for those of the older edition who prepare theirs out of the whole list or a book, by the modifier of
 * the ability they cast with and their level, half of it for a paladin, and never fewer than one.
 */
export function readyCountOf(role: CasterRole, level: number, edition: RulesEdition, mod: number): number {
  const fixed = READY[edition][role];
  if (fixed) return fixed[level - 1];
  if (role === 'paladin') return level < 2 ? 0 : Math.max(1, mod + Math.floor(level / 2));
  return Math.max(1, mod + level);
}

/** How many spells the book of a wizard of the older edition holds: six at first, two more with each level. */
export function bookCountOf(level: number): number {
  return 6 + 2 * (level - 1);
}

/**
 * Where each thing stands in the order a seed puts everything in, the same wherever it is chosen from: so
 * that one who chooses the first of what is open to it keeps what it chose, whatever else comes and goes.
 */
export type Ranking = (id: string) => number;

/** The order a seed puts everything in. */
export function rankingOf(seed: string): Ranking {
  const before = seedOf(`${seed}#`);
  return (id) => seedOf(id, before);
}

/** The first of some things in the order of a ranking, or undefined for none. */
export function firstRanked<T>(things: readonly T[], rank: Ranking, idOf: (thing: T) => string): T | undefined {
  let first: T | undefined;
  let at = Infinity;
  for (const thing of things) {
    const place = rank(idOf(thing));
    if (place < at) [first, at] = [thing, place];
  }
  return first;
}

/** What every place in the order of a ranking is short of. */
const PAST_ALL = 2 ** 32;

/** The same order with some of what is in it put after all the rest. */
export function withLast(rank: Ranking, last: ReadonlySet<string>): Ranking {
  return last.size < 1 ? rank : (id) => (last.has(id) ? PAST_ALL + rank(id) : rank(id));
}

/**
 * The first so many of some things in the order of a ranking, by what they go by, those that stand in one place by their
 * names; all of them where there are no more.
 */
export function firstInOrder(ids: readonly string[], rank: Ranking, many: number): string[] {
  const first: string[] = [];
  const places: number[] = [];
  for (const id of ids) {
    const place = rank(id);
    let at = first.length;
    while (at > 0 && (place < places[at - 1] || (place === places[at - 1] && id < first[at - 1]))) at -= 1;
    if (at >= many) continue;
    first.splice(at, 0, id);
    places.splice(at, 0, place);
    if (first.length <= many) continue;
    first.pop();
    places.pop();
  }
  return first;
}

/**
 * How many of the spells it has ready one of a calling may change as it finishes a long rest; none for the rest of
 * them.
 */
const CHANGES: Readonly<Record<RulesEdition, Partial<Record<CasterRole, number>>>> = {
  '5.1': { cleric: Infinity, druid: Infinity, paladin: Infinity, wizard: Infinity },
  '5.2.1': { cleric: Infinity, druid: Infinity, paladin: 1, ranger: 1, wizard: Infinity },
};

/** How many of the spells it has ready one of a calling may change as it finishes a long rest, where it may at all. */
export function changedAtRest(role: CasterRole, edition: RulesEdition): number | undefined {
  return CHANGES[edition][role];
}

/**
 * The spells of the first level and up somebody has prepared, or knows, by its own choice out of those of its calling.
 */
export function chosenOf(ready: readonly SpellReady[]): SpellReady[] {
  return ready.filter((one) => one.level >= 1 && !one.isExtra && !one.isFree && !one.isOnlyFree && !one.isAtWill);
}

/** Whether a spell cures whoever it is cast on of something, rather than giving hit points back alone. */
function isCure({ kind, conditions, lifts, ways }: Spell): boolean {
  return kind === 'cure' || (kind === 'heal' && (conditions ?? lifts ?? ways) !== undefined);
}

/** What of a book of spells mends somebody: those that cure, and by their ids those that do or give hit points back. */
interface Mending {
  readonly cures: readonly Spell[];
  readonly mends: ReadonlySet<string>;
}

const MENDING = new WeakMap<readonly Spell[], Mending>();

function mendingOf(spells: readonly Spell[]): Mending {
  const known = MENDING.get(spells) ?? {
    cures: spells.filter(isCure),
    mends: new Set(spells.filter(({ kind }) => kind === 'cure' || kind === 'heal').map(({ id }) => id)),
  };
  MENDING.set(spells, known);
  return known;
}

/** What has to be known of a caster to tell how it may change what it has ready. */
export interface ReadyingAsked {
  readonly role: CasterRole;
  readonly level: number;
  readonly edition: RulesEdition;
  /** All the spells of the edition. */
  readonly spells: readonly Spell[];
}

/**
 * How an adventurer may change the spells it has ready as it finishes a long rest: to any of its list it has a slot
 * for, or, for a wizard, any in its book. Those it gives up are of those it chose by its calling alone, what heals and
 * cures last of them. Nothing for one whose spells are learnt for good, or where none it may have ready cures.
 */
export function readyingOf(
  { role, level, edition, spells }: ReadyingAsked,
  ready: readonly SpellReady[],
  book?: readonly string[]
): Readying | undefined {
  const most = changedAtRest(role, edition);
  if (most === undefined) return undefined;
  const top = highestSlotOf(role, level, edition);
  const mayHave = ({ id, level: of, classes = [] }: Spell): boolean =>
    of >= 1 && of <= top && classes.includes(role) && book?.includes(id) !== false;
  const has = new Set(ready.map(({ spell }) => spell));
  const { cures: all, mends } = mendingOf(spells);
  const cures = all.filter((one) => mayHave(one) && !has.has(one.id)).map(({ id }) => id);
  const spares = chosenOf(ready)
    .map(({ spell }) => spell)
    .reverse()
    .sort((a, b) => Number(mends.has(a)) - Number(mends.has(b)));
  if (cures.length < 1 || spares.length < 1) return undefined;
  return { cures, spares, ...(most === Infinity ? {} : { most }) };
}
