import type { Fighter } from '@axe/domain/rules5e/battle';
import type { Creature } from '@axe/domain/rules5e/rules-data';

/**
 * How many uses something counted by a name comes to in all: those of the action that has them, by its own name or by
 * the one it shares them under, or those of the trait of that name. Nothing where nothing is counted by it.
 */
export function mostUsesOf({ actions, bonus, reactions, traits }: Creature, key: string): number | undefined {
  const isIts = ({ pool, name, perDay }: { pool?: string; name: string; perDay?: number }): boolean =>
    (pool ?? name) === key && perDay !== undefined;
  const acts = [...(bonus ?? []), ...(actions ?? []), ...(reactions ?? [])].find((one) => isIts(one));
  return acts?.perDay ?? traits?.find((one) => isIts(one))?.perDay;
}

/** How many uses are left somebody of what is counted by a name, none where nothing of it is. */
export function usesLeftOf(fighter: Pick<Fighter, 'creature' | 'used'>, key: string): number {
  return Math.max(0, (mostUsesOf(fighter.creature, key) ?? 0) - (fighter.used[key] ?? 0));
}

/** Gives somebody back uses of what is counted by a name, `upTo` so many being left at most; answers how many. */
export function giveUsesBack(fighter: Fighter, key: string, upTo = Infinity): number {
  const most = mostUsesOf(fighter.creature, key) ?? 0;
  const back = Math.min(most, upTo) - usesLeftOf(fighter, key);
  if (back <= 0) return 0;
  const used = (fighter.used[key] ?? 0) - back;
  if (used > 0) fighter.used[key] = used;
  else delete fighter.used[key];
  return back;
}
