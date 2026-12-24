import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import { fighterOf } from '@axe/domain/rules5e/battle';
import { dropEffects } from '@axe/domain/rules5e/conditions';
import { hears } from '@axe/domain/rules5e/hushed';

/** Ends what has creatures taken up with the words of another (see `BoonGiven.engrossed`), where they hear that one no more. */
export function settleEngrossed(battle: Battle): Beat[] {
  return battle.fighters.flatMap((one) =>
    dropEffects(one, ({ from, boon }) => {
      const by = boon?.engrossed ? fighterOf(battle, from) : undefined;
      return boon?.engrossed === true && (!by || by.gone === true || !hears(battle, one, by));
    })
  );
}
