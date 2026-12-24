import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween, isLidded, RUN_UP } from '@axe/domain/rules5e/battle-ground';
import { rangeOfBlow } from '@axe/domain/rules5e/battle-rolls';
import { headroomOf } from '@axe/domain/rules5e/ceilings';
import { feetLeft, hasCondition, speedOf } from '@axe/domain/rules5e/conditions';
import { highJumpOf } from '@axe/domain/rules5e/gait';
import { isPaired } from '@axe/domain/rules5e/mounted';
import type { AttackAction } from '@axe/domain/rules5e/rules-data';
import { depthUnder } from '@axe/domain/rules5e/snares';

/**
 * How many feet straight up a fighter may leap now, by steps of five feet: as high as it jumps (see `highJumpOf`), with
 * a run up where it has just gone ten feet on foot, each foot of it a foot of the moving it has left. It leaps in a turn
 * of its own alone, off the ground or the floor of a pit, and not lying down, nor on a mount or with a rider on it.
 */
export function highestLeap(battle: Battle, fighter: Fighter): number {
  if (battle.turn !== fighter.id || hasCondition(fighter, 'prone') || speedOf(battle, fighter) === 0) return 0;
  if (isPaired(battle, fighter)) return 0;
  if (fighter.climbing || fighter.overhead || (fighter.up ?? 0) !== -depthUnder(battle, fighter)) return 0;
  const off = fighter.thoughtOff ?? 0;
  const { running, standing } = highJumpOf(fighter);
  const high = Math.max(fighter.spent.onFoot ?? 0, off) >= RUN_UP ? running : standing;
  const most = Math.min(high, feetLeft(battle, fighter) - off);
  return Math.max(0, Math.floor(most / FEET_A_CELL) * FEET_A_CELL);
}

/**
 * How many feet a fighter leaps up for a blow from near to reach somebody held up over its reach (see
 * {@link highestLeap}): none where it reaches them as it stands, or not even so.
 */
export function leapToStrike(battle: Battle, attacker: Fighter, action: AttackAction, target: Fighter): number {
  const { grid } = battle.ground;
  if ((target.up ?? 0) <= 0 || action.to === 'ranged') return 0;
  if (rangeOfBlow(action, feetBetween(grid, attacker, target))) return 0;
  const most = Math.min(highestLeap(battle, attacker), headroomOf(battle.ground, attacker));
  for (let up = FEET_A_CELL; up <= most; up += FEET_A_CELL) {
    if (rangeOfBlow(action, feetBetween(grid, { at: attacker.at, span: attacker.span, up }, target))) return up;
  }
  return 0;
}

/** Has a fighter do something at the top of a leap straight up of so many feet, and come down on its feet after it. */
export function atopLeap(fighter: Fighter, up: number, work: () => Beat[]): Beat[] {
  fighter.up = up;
  fighter.spent.feet += up;
  fighter.spent.onFoot = undefined;
  const beats = work();
  if (fighter.up === up) fighter.up = undefined;
  return [{ is: 'leapsUp', who: fighter.id, feet: up }, ...beats];
}

/**
 * The feet of moving a leap straight up out of the pit a fighter is on the floor of takes it, as many as that is deep:
 * no end of them where it leaps no such way up, or a floor lies over the pit.
 */
export function leapOut(battle: Battle, fighter: Fighter): number {
  const deep = -(fighter.up ?? 0);
  if (deep <= 0 || isLidded(battle.ground, fighter)) return Infinity;
  return highestLeap(battle, fighter) >= deep ? deep : Infinity;
}
