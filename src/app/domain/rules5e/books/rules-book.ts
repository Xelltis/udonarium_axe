import type { Creature, Spell } from '@axe/domain/rules5e/rules-data';

/** An edition of the rules as its book has it: every creature and every spell of it, each in the order of their ids. */
export interface RulesBook {
  readonly monsters: readonly Creature[];
  readonly spells: readonly Spell[];
}

/** Puts a book together out of its creatures, kind by kind, and its spells, level by level. */
export function bookOf(kinds: readonly (readonly Creature[])[], levels: readonly (readonly Spell[])[]): RulesBook {
  return { monsters: byId(kinds.flat()), spells: byId(levels.flat()) };
}

function byId<T extends { readonly id: string }>(all: readonly T[]): readonly T[] {
  return [...all].sort((one, other) => (one.id < other.id ? -1 : 1));
}
