import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { canAct } from '@axe/domain/rules5e/battle';
import { speedOf, traitOf } from '@axe/domain/rules5e/conditions';

/**
 * Whether one that took the Dodge action has any good of it: not while it is incapacitated, nor while nothing lets it
 * move from where it is.
 */
export function isDodging(battle: Battle, fighter: Fighter): boolean {
  return fighter.dodging === true && canAct(fighter) && speedOf(battle, fighter) > 0;
}

/**
 * Has one that dodges have no more good of it once its speed drops to 0 or it is incapacitated, even if that is over
 * before its next turn.
 */
export function endDodging(battle: Battle, fighter: Fighter): void {
  if (fighter.dodging && !isDodging(battle, fighter)) fighter.dodging = undefined;
}

/**
 * Whether what makes somebody seem to stand beside where it does fools those that strike at it (see `'displaced'`): not
 * from when it takes damage till its next turn starts, nor while its speed is 0, nor, by the older rules, while it is
 * incapacitated.
 */
export function isDisplaced(battle: Battle, fighter: Fighter): boolean {
  if (traitOf(fighter, 'displaced') === undefined || fighter.spent.struck) return false;
  return speedOf(battle, fighter) > 0 && (battle.edition !== '5.1' || canAct(fighter));
}
