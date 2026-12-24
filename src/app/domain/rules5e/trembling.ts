import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { hasLaid } from '@axe/domain/rules5e/had-things';
import type { CreatureAction, SaveAction, Spell } from '@axe/domain/rules5e/rules-data';
import { averageOf } from '@axe/domain/rules5e/rules-dice';

/** What of the good of bringing something laid on somebody to an end later is reckoned to it as it is laid. */
const TO_COME = 0.5;

/** Whether there is anybody under what something done puts an end to, where it does (see `SaveAsked.endsLaid`). */
export function hasOneToEnd(battle: Battle, fighter: Fighter, action: CreatureAction): boolean {
  return action.kind !== 'save' || action.endsLaid === undefined || hasLaid(battle, fighter, action.endsLaid);
}

/**
 * What laying on somebody what does nothing till it is brought to an end is worth: a share of what that then does; and
 * nothing on one with no more hit points left than its dice come to, whom blows bring down as soon, nor while anybody
 * is under it already.
 */
export function worthOfTremors(
  battle: Battle,
  fighter: Fighter,
  target: Fighter,
  { id, gives }: Spell,
  worthOf: (action: SaveAction) => number
): number {
  if (!gives?.onHit?.trembles || hasLaid(battle, fighter, id)) return 0;
  const ends = fighter.creature.actions?.find((one): one is SaveAction => one.kind === 'save' && one.endsLaid === id);
  const [harm] = ends?.fail?.damage ?? ends?.made?.damage ?? [];
  if (!ends || !harm || target.hp + target.tempHp <= averageOf(harm.dice)) return 0;
  return TO_COME * worthOf(ends);
}
