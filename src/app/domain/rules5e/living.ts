import type { RulesEdition } from '@axe/domain/rules5e/rules-data';

/** How well somebody lives between adventures, by both books: a roof, food and drink, and the like, from none of it on. */
export const LIVINGS = ['wretched', 'squalid', 'poor', 'modest', 'comfortable', 'wealthy', 'aristocratic'] as const;
export type Living = (typeof LIVINGS)[number];

/** What each costs one of them a day, in copper pieces. */
export const LIVING_COST: Readonly<Record<Living, number>> = {
  wretched: 0,
  squalid: 10,
  poor: 20,
  modest: 100,
  comfortable: 200,
  wealthy: 400,
  aristocratic: 1000,
};

/** What keeps somebody by the older rules while it does it: making things, a trade, or one played before others. */
export type KeptBy = 'crafting' | 'trade' | 'stage';

/**
 * What a day of living so costs somebody, in copper pieces. By the older rules whoever makes things or plies a trade has
 * a modest living of it for nothing, and one who makes things a comfortable one for half as much; whoever entertains
 * others has a wealthy one.
 */
export function livingCost(edition: RulesEdition, living: Living, by?: KeptBy): number {
  const cost = LIVING_COST[living];
  if (edition !== '5.1' || !by) return cost;
  if (cost <= LIVING_COST[by === 'stage' ? 'wealthy' : 'modest']) return 0;
  return by === 'crafting' && living === 'comfortable' ? cost / 2 : cost;
}
