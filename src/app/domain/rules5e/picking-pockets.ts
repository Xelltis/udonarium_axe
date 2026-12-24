import { rollCheck } from '@axe/domain/rules5e/ability-checks';
import { type Battle, type Beat, type Fighter, isUp } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween } from '@axe/domain/rules5e/battle-ground';
import { passivePerceptionOf } from '@axe/domain/rules5e/conditions';
import { weaponsOn } from '@axe/domain/rules5e/dropped-weapons';
import { hasHands } from '@axe/domain/rules5e/grappling';
import { isVersedIn } from '@axe/domain/rules5e/helping';
import type { HouseName } from '@axe/domain/rules5e/house-names';
import type { SmallAction } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { isFastOfHand } from '@axe/domain/rules5e/thieving';

const PICKING: HouseName = 'pick-a-pocket';
const SKILL = 'sleight-of-hand';

/** Whether somebody may go through the pockets of another: one beside them that goes about with anything. */
export function mayPickPocketOf(battle: Battle, who: Fighter, whom: Fighter): boolean {
  if (whom.side === who.side || !isUp(whom) || feetBetween(battle.ground.grid, who, whom) > FEET_A_CELL) return false;
  return whom.creature.type === 'humanoid' || weaponsOn(battle, whom).length > 0;
}

/**
 * Picking the pocket of somebody beside one, for whoever is practised with their hands: with an action, and with a bonus
 * action as well for one fast of hand.
 */
export function pocketDeeds(battle: Battle, who: Fighter, as: 'action' | 'bonus'): SmallAction[] {
  if (!isVersedIn(who, SKILL) || !hasHands(battle, who) || (as === 'bonus' && !isFastOfHand(who))) return [];
  if (!battle.fighters.some((one) => mayPickPocketOf(battle, who, one))) return [];
  return [{ kind: 'steals', name: PICKING, text: '', range: FEET_A_CELL, on: 'others' }];
}

/**
 * Has somebody try to take something out of the pocket of another, by their sleight of hand against how much that one
 * notices. What there is to be taken is for whoever runs the adventure to say.
 */
export function pickPocket(battle: Battle, who: Fighter, whom: Fighter, draw: Draw): Beat[] {
  const dc = passivePerceptionOf(battle, whom);
  const roll = rollCheck(battle, who, { ability: 'dex', skill: SKILL, dc, name: PICKING, at: whom.id }, draw);
  return [{ is: 'picksPocket', who: who.id, whom: whom.id, dc, roll, made: roll.total >= dc }];
}
