import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { isUp } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { canSee, dropEffects } from '@axe/domain/rules5e/conditions';
import { inflict } from '@axe/domain/rules5e/harm';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/**
 * Has whoever drank a philter of love be charmed for an hour by the next creature they see, the nearest of several (see
 * `BoonGiven.smitten`): nothing they see is a creature they did not see before for those they had in sight as they drank,
 * who are the next they see all the same.
 */
export function settleSmitten(battle: Battle, draw: Draw): Beat[] {
  return battle.fighters.flatMap((one) => {
    const on = one.effects.find(({ boon }) => boon?.smitten);
    const loved = on && nearestSeen(battle, one);
    if (!on || !loved) return [];
    const taken = { conditions: [{ is: 'charmed' as const, until: 'hour' as const }] };
    const from = { name: on.name, by: loved.id };
    return [
      ...dropEffects(one, (each) => each === on),
      ...inflict(battle, loved, one, taken, from, { magical: true }, draw),
    ];
  });
}

function nearestSeen(battle: Battle, fighter: Fighter): Fighter | undefined {
  const { grid } = battle.ground;
  const seen = battle.fighters.filter((one) => one !== fighter && isUp(one) && canSee(battle, fighter, one));
  return seen.sort((a, b) => feetBetween(grid, fighter, a) - feetBetween(grid, fighter, b))[0];
}
