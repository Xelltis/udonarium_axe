import type { Fighter } from '@axe/domain/rules5e/battle';
import { healableTo } from '@axe/domain/rules5e/kept-wounds';

/** How many of the hit points something restores altogether go to each of those it is turned on, by id. */
export type HealingShared = ReadonlyMap<string, number>;

/**
 * The hit points somebody is short of that healing gives back, or of half of all they have for what brings nobody past
 * that.
 */
export function missingOf(one: Pick<Fighter, 'hp' | 'maxHp' | 'effects'>, toHalf = false): number {
  const most = healableTo(one);
  return Math.max(0, (toHalf ? Math.min(most, Math.floor(one.maxHp / 2)) : most) - one.hp);
}

/** The hit points named for those some healing is done to, in the order they are named, by whom they are for. */
export function sharesNamed(ids: readonly string[] = [], shares: readonly number[] = []): HealingShared {
  return new Map(shares.flatMap((share, nth) => (ids[nth] ? [[ids[nth], share] as const] : [])));
}

/**
 * So many hit points divided among those something is turned on, each of whom has one at least: to one some are named
 * for, those; to the others what they are short of (see {@link missingOf}), as far as what is left goes, those worst off
 * first.
 */
export function healingShared(
  most: number,
  ones: readonly Fighter[],
  named: ReadonlyMap<string, number> = new Map(),
  toHalf = false
): HealingShared {
  const shares = new Map(ones.map(({ id }) => [id, named.get(id) ?? 1]));
  let left = most - [...shares.values()].reduce((sum, share) => sum + share, 0);
  const unnamed = ones.filter(({ id }) => !named.has(id));
  for (const one of unnamed.sort((a, b) => ailingOf(a) - ailingOf(b))) {
    const more = Math.max(0, Math.min(left, missingOf(one, toHalf) - 1));
    shares.set(one.id, 1 + more);
    left -= more;
  }
  return shares;
}

/** Whether hit points named for so many come to no more than there are, each getting one at least. */
export function isDivided(most: number, count: number, shares: readonly number[]): boolean {
  return (
    shares.length === count &&
    shares.every((share) => Number.isInteger(share) && share > 0) &&
    shares.reduce((sum, share) => sum + share, 0) <= most
  );
}

/**
 * The most hit points one of those something is turned on may be named, with those named for others kept and one left for
 * each of the rest: no more than it is short of, and one for whoever is short of none.
 */
export function mostShareOf(
  most: number,
  one: Fighter,
  ones: readonly Fighter[],
  named: ReadonlyMap<string, number>,
  toHalf = false
): number {
  const others = ones.filter(({ id }) => id !== one.id).reduce((sum, { id }) => sum + (named.get(id) ?? 1), 0);
  return Math.max(1, Math.min(missingOf(one, toHalf), most - others));
}

/** How far somebody is from well: how much of the hit points they have at most is left. */
function ailingOf(one: Fighter): number {
  return one.hp / Math.max(1, one.maxHp);
}
