import type { Fighter } from '@axe/domain/rules5e/battle';
import { turningsOf } from '@axe/domain/rules5e/cloud-forms';
import type { HouseName } from '@axe/domain/rules5e/house-names';
import type { CreatureAction, LentSave, SmallAction } from '@axe/domain/rules5e/rules-data';
import { mayGoAgainst } from '@axe/domain/rules5e/talked-into';

const CRUSHING: HouseName = 'crush-the-sapphire';
const SAYING: HouseName = 'say-it-came';
const STRAYING: HouseName = 'go-against-it';

/** What a fighter may do as it moves by what lies on it, at no action of any kind (see `BoonGiven.lets`). */
export function lentFreely(fighter: Fighter): CreatureAction[] {
  const strays = mayGoAgainst(fighter)
    ? [{ kind: 'strays' as const, name: STRAYING, text: '', free: true as const }]
    : [];
  const lent = fighter.effects.flatMap(({ name, boon, keeps }): CreatureAction[] => [
    ...(keeps?.when === 'said' ? [{ kind: 'looses' as const, name: SAYING, text: '', free: true as const }] : []),
    ...(boon?.lets?.free ? [asLent(boon.lets)] : []),
    ...(boon?.shed && boon.shedAs === 'step'
      ? [{ kind: 'ends' as const, name: boon.shed, text: '', ends: [name], magic: true as const, free: true as const }]
      : []),
  ]);
  return [...lent, ...strays];
}

/**
 * What a fighter may do with its action by what lies on it: what that lets it do (see `BoonGiven.lets`), putting an end
 * to it (see `BoonGiven.shed`), and turning into a wisp of cloud or out of one (see `BoonGiven.cloud`).
 */
export function lentDeeds(fighter: Fighter): CreatureAction[] {
  const lent = fighter.effects.flatMap(({ boon }): CreatureAction[] =>
    boon?.lets && !boon.lets.free ? [asLent(boon.lets)] : []
  );
  const calls = fighter.effects.flatMap(({ boon }): CreatureAction[] =>
    boon?.recalls ? [{ kind: 'recalls', name: CRUSHING, text: '', of: boon.recalls }] : []
  );
  return [...lent, ...calls, ...sheddings(fighter), ...turningsOf(fighter)];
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
