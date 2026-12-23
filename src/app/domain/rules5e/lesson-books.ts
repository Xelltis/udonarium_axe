import type { Ability } from '@axe/domain/rules5e/rules-data';

/** The six books that whoever reads one for six days is the better for, by the ability each is about. */
const BOOKS: Readonly<Record<string, readonly [name: string, ability: Ability]>> = {
  'manual-of-bodily-health': ['Manual of Bodily Health', 'con'],
  'manual-of-gainful-exercise': ['Manual of Gainful Exercise', 'str'],
  'manual-of-quickness-of-action': ['Manual of Quickness of Action', 'dex'],
  'tome-of-clear-thought': ['Tome of Clear Thought', 'int'],
  'tome-of-leadership-and-influence': ['Tome of Leadership and Influence', 'cha'],
  'tome-of-understanding': ['Tome of Understanding', 'wis'],
};

/** The ability each of those books is about; nothing for any other thing. */
export function lessonOf(id: string): Ability | undefined {
  return Object.hasOwn(BOOKS, id) ? BOOKS[id][1] : undefined;
}

export const LESSON_BOOKS: readonly (readonly [id: string, name: string])[] = Object.entries(BOOKS).map(
  ([id, [name]]) => [id, name] as const
);
