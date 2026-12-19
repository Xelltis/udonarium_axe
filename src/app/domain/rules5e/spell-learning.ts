import { seedOf } from '@axe/core/util/seeded-random';
import type { RulesEdition, Spell } from '@axe/domain/rules5e/rules-data';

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
  /** Whether it is cast ahead, before anybody goes down. */
  isAhead?: boolean;
  /** Whether it may be cast at its lowest level without a slot, as often as it likes. */
  isAtWill?: boolean;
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
  const isHalf = role === 'paladin' || role === 'ranger';
  if (isHalf && edition === '5.1' && level < 2) return {};
  const row = (isHalf ? HALF : FULL)[level - 1];
  return Object.fromEntries(row.map((count, at) => [`${at + 1}`, count]));
}

/** The highest level of spell a caster of a level has a slot for. */
export function highestSlotOf(role: CasterRole, level: number, edition: RulesEdition): number {
  return Math.max(0, ...Object.keys(slotsOf(role, level, edition)).map(Number));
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
  return (id) => seedOf(`${seed}#${id}`);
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

/** What has to be known of a caster to choose its spells for it. */
export interface LearningAsked {
  role: CasterRole;
  level: number;
  edition: RulesEdition;
  /** The modifier of the ability it casts with, at each of its levels from the first. */
  mods: readonly number[];
  /** All the spells of the edition. */
  spells: readonly Spell[];
  /** What the choices are drawn from: the same seed draws the same spells. */
  seed: string;
  /** The spells it has without choosing them, for its calling, its people or its past. */
  given: readonly SpellReady[];
  /** The lists of the callings it may choose spells of at a level, beyond its own. */
  listsAt?: (level: number) => readonly string[];
  /** The spells of other lists it may choose as well as those of its own, as some patrons allow. */
  wider?: readonly string[];
  /** The levels at which so many of the spells it comes to know may be of any list. */
  secretsAt?: Readonly<Record<number, number>>;
  /**
   * The levels at which it learns so many spells more than its number, always ready: of the lists named,
   * or of any list where none are.
   */
  extraAt?: Readonly<Record<number, { count: number; lists?: readonly string[] }>>;
}

/**
 * The spells an adventurer chooses by its calling, drawn one by one as it goes up from the first level so
 * that it keeps what it chose before: cantrips up to the number it knows, then spells of the first level
 * and up, of any level it has a slot for, up to the number it has ready. A wizard of the older edition
 * writes spells into its book and prepares some of them. A warlock learns one spell of each level from
 * the sixth to the ninth at the eleventh, thirteenth, fifteenth and seventeenth levels, cast once between
 * two long rests. The spells it has without choosing them are not chosen again.
 */
export function learntSpells(asked: LearningAsked): SpellReady[] {
  const { role, level, edition, spells, seed, given } = asked;
  const rank = rankingOf(`${seed}/${role}/${edition}`);
  const taken = new Set(given.map(({ spell }) => spell));
  const listed = (lv: number, any = false): ((spell: Spell) => boolean) => {
    const lists = [role, ...(asked.listsAt?.(lv) ?? [])];
    return (spell) =>
      any || asked.wider?.includes(spell.id) === true || (spell.classes ?? []).some((one) => lists.includes(one));
  };
  const pick = (from: readonly Spell[]): Spell | undefined => {
    const one = firstRanked(
      from.filter(({ id }) => !taken.has(id)),
      rank,
      ({ id }) => id
    );
    if (one) taken.add(one.id);
    return one;
  };
  const cantrips: SpellReady[] = [];
  const known: SpellReady[] = [];
  const beyond: SpellReady[] = [];
  const book: Spell[] = [];
  const isBook = role === 'wizard' && edition === '5.1';
  for (let lv = 1; lv <= level; lv++) {
    const of = listed(lv);
    while (cantrips.length < cantripsOf(role, lv)) {
      const one = pick(spells.filter((spell) => spell.level === 0 && of(spell)));
      if (!one) break;
      cantrips.push({ spell: one.id, level: 0 });
    }
    const top = highestSlotOf(role, lv, edition);
    const fits = (spell: Spell): boolean => spell.level >= 1 && spell.level <= top;
    const secrets = asked.secretsAt?.[lv] ?? 0;
    const want = isBook ? bookCountOf(lv) : readyCountOf(role, lv, edition, asked.mods[lv - 1] ?? 0);
    const into = isBook ? book : known;
    const before = into.length;
    while (into.length < want) {
      const any = into.length - before < secrets;
      const one = pick(spells.filter((spell) => fits(spell) && listed(lv, any)(spell)));
      if (!one) break;
      if (isBook) book.push(one);
      else known.push({ spell: one.id, level: one.level });
    }
    const extra = asked.extraAt?.[lv];
    for (let at = 0; at < (extra?.count ?? 0); at++) {
      const of = (spell: Spell): boolean =>
        !extra?.lists || (spell.classes ?? []).some((one) => extra.lists?.includes(one) === true);
      const one = pick(spells.filter((spell) => fits(spell) && of(spell)));
      if (one) beyond.push({ spell: one.id, level: one.level, isExtra: true });
    }
    if (role === 'warlock' && ARCANUM[lv]) {
      const one = pick(spells.filter((spell) => spell.level === ARCANUM[lv] && of(spell)));
      if (one) beyond.push({ spell: one.id, level: one.level, isFree: true, isOnlyFree: true });
    }
  }
  if (isBook) {
    const prepares = rankingOf(`${seed}/${role}/${edition}/prepared`);
    const prepared = readyCountOf(role, level, edition, asked.mods[level - 1] ?? 0);
    const chosen = [...book].sort((one, other) => prepares(one.id) - prepares(other.id)).slice(0, prepared);
    known.push(...chosen.map((spell) => ({ spell: spell.id, level: spell.level })));
  }
  return [...cantrips, ...known, ...beyond];
}

/** The level of the spell a warlock learns at each level it learns one of the highest. */
const ARCANUM: Readonly<Record<number, number>> = { 11: 6, 13: 7, 15: 8, 17: 9 };
