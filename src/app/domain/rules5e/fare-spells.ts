import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import type { SpellCast } from '@axe/domain/rules5e/blows';
import { drinkOf, makeFare, PINTS_A_GALLON } from '@axe/domain/rules5e/fare';
import { ROUNDS_A_DAY } from '@axe/domain/rules5e/rounds';
import type { Spell } from '@axe/domain/rules5e/rules-data';

/**
 * What a spell has to do with what a party eats and drinks: it makes food and water, or water alone in a vessel, or
 * takes whatever is bad in either out of what is about a place.
 */
export type FareWork = 'feeds' | 'pours' | 'purifies';

export const FARE_WORKS: readonly FareWork[] = ['feeds', 'pours', 'purifies'];

/** What a spell that feeds makes: so many pounds of food, and so many gallons of water. */
const MADE = { food: 45, gallons: 30 };
/** How many gallons a spell makes in a vessel out of a slot of the first level, and more out of one of each above. */
const GALLONS_A_LEVEL = 10;

/** How much a thing makes that says so itself. */
function madeBy(works: Spell['works']): { readonly food: number; readonly gallons: number } | undefined {
  return works && 'made' in works ? works.made : undefined;
}

/** Has such a spell do what it does; what it makes pure at a cell is seen to by whoever keeps what lies about there. */
export function workOnFare(
  battle: Battle,
  caster: Fighter,
  { spell: { id, works }, level }: SpellCast,
  does: FareWork,
  at?: number
): Beat[] {
  const told = { is: 'works', who: caster.id, name: id } as const;
  switch (does) {
    case 'feeds': {
      const { food, gallons } = madeBy(works) ?? MADE;
      makeFare(battle, { food, pints: gallons * PINTS_A_GALLON, rounds: ROUNDS_A_DAY });
      return [{ ...told, wrought: { is: 'fed', food, gallons } }];
    }
    case 'pours': {
      const gallons = madeBy(works)?.gallons ?? GALLONS_A_LEVEL * Math.max(1, level);
      drinkOf(battle, gallons * PINTS_A_GALLON);
      return [{ ...told, wrought: { is: 'poured', gallons } }];
    }
    case 'purifies':
      return at === undefined ? [] : [{ ...told, wrought: { is: 'purified', at } }];
  }
}
