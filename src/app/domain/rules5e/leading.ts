import { type Battle, boonsOf, type Fighter, isUp } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { canSee } from '@axe/domain/rules5e/conditions';
import { hears } from '@axe/domain/rules5e/hushed';
import { sharesTongue } from '@axe/domain/rules5e/tongues';

/**
 * The dice somebody adds to an attack roll or a save for a word of one who leads others (see `BoonGiven.leads`): one of
 * its own side besides itself, up and near enough, who sees it, and whom it hears and understands. However many lead it
 * so, it has the good of one alone.
 */
export function ledBy(battle: Battle, fighter: Fighter): string | undefined {
  for (const one of battle.fighters) {
    if (one === fighter || one.side !== fighter.side || !isUp(one)) continue;
    const leads = boonsOf(one).find((boon) => boon.leads)?.leads;
    if (!leads || feetBetween(battle.ground.grid, one, fighter) > leads.feet) continue;
    if (canSee(battle, one, fighter) && hears(battle, fighter, one) && sharesTongue(fighter, one)) return leads.dice;
  }
  return undefined;
}
