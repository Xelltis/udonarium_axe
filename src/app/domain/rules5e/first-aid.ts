import { chanceOfCheck, rollCheck } from '@axe/domain/rules5e/ability-checks';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { isDown, isUndying } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween } from '@axe/domain/rules5e/battle-ground';
import { dropEffects, isOutOfBreath } from '@axe/domain/rules5e/conditions';
import { FIRST_AID } from '@axe/domain/rules5e/deed-names';
import { isKnockedOut, isOutCold } from '@axe/domain/rules5e/knocked-out';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { settleDying } from '@axe/domain/rules5e/stable';

/** The check that seeing to somebody hurt takes. */
const CHECK = { ability: 'wis', skill: 'medicine', dc: 10, name: FIRST_AID } as const;

/** Whether somebody lies dying, with no hit points left and nothing yet that keeps it from dying of that. */
export function isDying(fighter: Fighter): boolean {
  return isDown(fighter) && !fighter.steady && !isUndying(fighter);
}

/**
 * Whether one may see to another with its action: one beside it that lies dying, to keep it from that, or that was
 * knocked out and has a hit point left (see `isKnockedOut`), to bring it round. Nothing helps one that cannot breathe.
 */
export function mayAid(battle: Battle, by: Fighter, target: Fighter): boolean {
  if (target === by || isOutOfBreath(target) || (!isDying(target) && !isKnockedOut(target))) return false;
  return feetBetween(battle.ground.grid, by, target) <= FEET_A_CELL;
}

/** The check seeing to somebody takes, and how likely it is to be made. */
export function aidOddsOf(battle: Battle, by: Fighter): { check: typeof CHECK; chance: number } {
  return { check: CHECK, chance: chanceOfCheck(battle, by, CHECK, CHECK.dc) };
}

/**
 * Has one see to another (see {@link mayAid}) by a check of medicine; or, `isSure`, by something that takes none for one
 * that lies dying, as a healer’s kit does.
 */
export function giveAid(battle: Battle, by: Fighter, target: Fighter, draw: Draw, { isSure = false } = {}): Beat[] {
  if (!mayAid(battle, by, target)) return [];
  if (isSure) return isDying(target) ? settleDying(target) : [];
  const { ability, dc, name } = CHECK;
  const roll = rollCheck(battle, by, { ...CHECK, at: target.id }, draw);
  const made = roll.total >= dc;
  const told: Beat = { is: 'save', who: by.id, name, ability, dc, roll, made, check: true };
  if (!made) return [told];
  return [told, ...(isDying(target) ? settleDying(target) : dropEffects(target, isOutCold))];
}
