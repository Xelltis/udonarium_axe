import type { Creature, RulesEdition, SpellsAction } from '@axe/domain/rules5e/rules-data';

/** How many things somebody may be attuned to at once, and one that knows how magic items work by the newer rules. */
const MOST_ATTUNED = 3;
const MOST_BY_KNOWING = 4;

/**
 * Whether somebody knows how magic items work well enough to use those not meant for it. This and what follows from it
 * stand apart from what is done with the items (see `spendOn`), as the books of the items themselves are made with it.
 */
export function knowsDevices({ traits }: Pick<Creature, 'traits'>): boolean {
  return traits?.some(({ does }) => does === 'usesDevices') === true;
}

/** How many things somebody may be attuned to at once. */
export function mostAttunedOf(creature: Pick<Creature, 'traits'>, edition: RulesEdition): number {
  return edition !== '5.1' && knowsDevices(creature) ? MOST_BY_KNOWING : MOST_ATTUNED;
}

/**
 * Whether somebody puts on what is meant for the callings of others: by the older rules, where it knows how it works.
 */
export function wearsAnyones(creature: Pick<Creature, 'traits'>, edition: RulesEdition): boolean {
  return edition === '5.1' && knowsDevices(creature);
}

/**
 * What one that knows how magic items work casts the spell of a scroll by, where that is not what it casts its own by:
 * intelligence by the newer rules, and by the older no ability at all, for one that casts nothing.
 */
export function scrollCastBy(
  creature: Pick<Creature, 'traits' | 'actions'>,
  edition: RulesEdition
): Pick<SpellsAction, 'ability' | 'plus'> {
  if (!knowsDevices(creature)) return {};
  if (edition !== '5.1') return { ability: 'int' };
  return creature.actions?.some((action) => action.kind === 'spells' && action.ability) ? {} : { plus: 0 };
}
