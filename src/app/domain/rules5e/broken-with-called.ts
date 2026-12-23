import { type Battle, type Beat, type Fighter, fighterOf } from '@axe/domain/rules5e/battle';
import { breakItem } from '@axe/domain/rules5e/item-charges';
import { brokenByDeath } from '@axe/domain/rules5e/magic-called';

/**
 * What becomes of the thing somebody was called up with as they die, while what binds them to it still lies on them: a
 * staff that turned into one is shattered with it, and a ring that calls one that may die is no more than a ring from
 * then on (see `brokenByDeath`). One that goes home by itself, or is sent there, breaks nothing.
 */
export function brokenWithCalled(battle: Battle, dying: Fighter): Beat[] {
  const caller = dying.calledBy === undefined ? undefined : fighterOf(battle, dying.calledBy);
  if (!caller) return [];
  return dying.effects.flatMap(({ name }) => {
    const as = brokenByDeath(name);
    return as ? breakItem(battle, caller, name, as) : [];
  });
}
