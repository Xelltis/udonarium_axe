import type { Beat, Fighter } from '@axe/domain/rules5e/battle';

/**
 * Has one who lies with no hit points left die of it no more, whatever sees to that: a check of medicine, a spell, a
 * third death save made, or a blow that was held back. Both counts of its death saves are at nought again with it, for
 * whatever harms it after that to begin them anew.
 */
export function settleDying(fighter: Fighter): Beat[] {
  fighter.saved = undefined;
  fighter.failed = undefined;
  if (fighter.steady) return [];
  fighter.steady = true;
  return [{ is: 'steady', who: fighter.id }];
}
