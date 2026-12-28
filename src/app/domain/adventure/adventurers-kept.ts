import type { HeroKey } from '@axe/domain/adventure/rules-key';
import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import type { ClothesOver } from '@axe/domain/rules5e/gear-armour';
import type { Creature, Spell } from '@axe/domain/rules5e/rules-data';

/** How many of them are kept: a party with all it changed into of late, and those it is weighing up. */
const MOST_KEPT = 64;

/**
 * The adventurers of a book of spells, each put together the first time it is asked for by its key and what it has on,
 * and the same one handed out as long as it is kept, those asked for longest ago let go of first. A board asks for the
 * whole party each time it is read, which is at every step taken on it, and putting one together goes through all it
 * chose at every level. No creature is ever written on, one of these no more than a monster of the books.
 */
export function adventurersFrom(spells: readonly Spell[]): (key: HeroKey, clothes?: ClothesOver) => Creature {
  const kept = new Map<string, Creature>();
  return (key, clothes) => {
    const { role, level, edition, seed, picks, pack } = key;
    const written = JSON.stringify([role, level, edition, seed, picks, pack, clothes]);
    const one = kept.get(written) ?? adventurerOf(role, level, edition, { spells, seed, picks, pack, clothes });
    kept.delete(written);
    kept.set(written, one);
    if (kept.size > MOST_KEPT) kept.delete(kept.keys().next().value!);
    return one;
  };
}
