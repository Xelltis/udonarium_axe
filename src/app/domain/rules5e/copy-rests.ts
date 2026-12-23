import type { Fighter } from '@axe/domain/rules5e/battle';

/** Whether a fighter is a copy of somebody that a spell made (see `SummonAsked.copies`). */
export function isCopy({ called }: Pick<Fighter, 'called'>): boolean {
  return called?.copy !== undefined;
}

/** Has somebody rest, a copy of somebody having back none of the spell slots it has spent. */
export function restingAsCopy<T>(fighter: Fighter, rest: () => T): T {
  const spent = isCopy(fighter) ? Object.entries(fighter.used).filter(([key]) => key.startsWith('slot:')) : [];
  const had = rest();
  for (const [key, count] of spent) fighter.used[key] = count;
  return had;
}
