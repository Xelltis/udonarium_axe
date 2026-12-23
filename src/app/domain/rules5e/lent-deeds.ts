import type { Fighter } from '@axe/domain/rules5e/battle';
import { turningsOf } from '@axe/domain/rules5e/cloud-forms';
import type { CreatureAction, LentSave, SmallAction } from '@axe/domain/rules5e/rules-data';

/** What a fighter may do as it moves by what lies on it, at no action of any kind (see `BoonGiven.lets`). */
export function lentFreely({ effects }: Fighter): CreatureAction[] {
  return effects.flatMap(({ boon }) => (boon?.lets?.free ? [asLent(boon.lets)] : []));
}

/**
 * What a fighter may do with its action by what lies on it: what that lets it do (see `BoonGiven.lets`), putting an end
 * to it (see `BoonGiven.shed`), and turning into a wisp of cloud or out of one (see `BoonGiven.cloud`).
 */
export function lentDeeds(fighter: Fighter): CreatureAction[] {
  const lent = fighter.effects.flatMap(({ boon }): CreatureAction[] =>
    boon?.lets && !boon.lets.free ? [asLent(boon.lets)] : []
  );
  return [...lent, ...sheddings(fighter), ...turningsOf(fighter)];
}

/** Putting an end to what lies on a fighter, for what says that is done so, with its action or with its bonus action. */
export function sheddings({ effects }: Fighter, as?: 'bonus'): CreatureAction[] {
  return effects.flatMap(({ name, boon }): CreatureAction[] =>
    boon?.shed && boon.shedAs === as ? [{ kind: 'ends', name: boon.shed, text: '', ends: [name], magic: true }] : []
  );
}

/** What one is lent to do, as it does it: what asks a save asks it at the difficulty it was given at. */
function asLent(lets: LentSave | SmallAction): CreatureAction {
  return lets.kind === 'save' ? { ...lets, dc: lets.dc ?? 0 } : lets;
}
