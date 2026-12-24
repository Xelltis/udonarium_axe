import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { followsAny } from '@axe/domain/rules5e/callings';
import { boonsAbout } from '@axe/domain/rules5e/conditions';
import { isAtHand } from '@axe/domain/rules5e/grips';
import { breakItem } from '@axe/domain/rules5e/item-charges';
import { partOf } from '@axe/domain/rules5e/item-stores';
import type { SpellsAction } from '@axe/domain/rules5e/rules-data';

/** What the slots somebody casts out of at no cost by the light of a candle are lent by (see `BoonGiven.freeSlots`). */
export const FREELY = 'candle-of-invocation';

/** How many levels of spells such a rod takes in in all. */
const IN_ALL = 50;

/** What the energy cast out of a rod is counted under. */
function spentIn(rod: string): string {
  return partOf(rod, 'spent');
}

/** How many levels of energy a rod somebody holds has in it: what it has taken in, less what was cast out of it. */
export function energyIn({ used }: Pick<Fighter, 'used'>, rod: string): number {
  return Math.max(0, (used[rod] ?? 0) - (used[spentIn(rod)] ?? 0));
}

/**
 * The levels of slot whoever holds a rod with energy in it may make of that for a spell they have, by the rod (see
 * `CreatureTrait.lendsSlots`): none higher than the highest they have of their own, nor than the rod makes.
 */
export function slotsLent(
  battle: Battle,
  fighter: Fighter,
  { slots, ability }: SpellsAction,
  least: number
): readonly { readonly slot: number; readonly rod: string }[] {
  const own = Math.max(0, ...Object.keys(slots ?? {}).map(Number));
  if (ability === undefined || own < 1) return [];
  const free = boonsAbout(battle, fighter).flatMap(({ freeSlots }) =>
    freeSlots && followsAny(fighter.creature, freeSlots.of) && least <= freeSlots.level
      ? [{ slot: freeSlots.level, rod: FREELY }]
      : []
  );
  const lent = (fighter.creature.traits ?? []).flatMap((trait) => {
    if (trait.lendsSlots === undefined || !isAtHand(fighter, trait)) return [];
    const most = Math.min(own, trait.lendsSlots, energyIn(fighter, trait.name));
    return Array.from({ length: Math.max(0, most - least + 1) }, (_, more) => ({
      slot: least + more,
      rod: trait.name,
    }));
  });
  return [...free.slice(0, 1), ...lent];
}

/** Takes the energy of a slot out of a rod. */
export function spendLent(fighter: Fighter, rod: string, slot: number): void {
  if (rod === FREELY) return;
  fighter.used[spentIn(rod)] = (fighter.used[spentIn(rod)] ?? 0) + slot;
}

/** Has a rod that can take in no more, with nothing left in it, be nothing magic any more. */
export function wearOutRod(battle: Battle, fighter: Fighter, rod: string): Beat[] {
  const isDone = (fighter.used[rod] ?? 0) >= IN_ALL && energyIn(fighter, rod) < 1;
  return isDone ? breakItem(battle, fighter, rod, 'plain') : [];
}
