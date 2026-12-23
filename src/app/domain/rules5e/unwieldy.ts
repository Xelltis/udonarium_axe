import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { feetBetween, type Footing } from '@axe/domain/rules5e/battle-ground';
import { scoreOf } from '@axe/domain/rules5e/conditions';
import { sheetIn } from '@axe/domain/rules5e/grips';
import type { AttackAction } from '@axe/domain/rules5e/rules-data';
import type { WeaponSheet } from '@axe/domain/rules5e/weapons';

/** The least strength a heavy weapon takes to strike with from near, or dexterity to shoot with, by the newer rules. */
const LEAST_FOR_HEAVY = 13;

/** The feet within which a lance is no weapon to strike somebody with, by the older rules. */
const TOO_NEAR_FT = 5;

/**
 * Whether a heavy weapon is too much for somebody: by the older rules for anybody small, and by the newer for one with
 * less strength than it takes to strike with, or less dexterity than it takes to shoot with.
 */
export function isTooHeavy(
  { edition }: Pick<Battle, 'edition'>,
  fighter: Fighter,
  { heavy, kind }: WeaponSheet
): boolean {
  if (!heavy) return false;
  if (edition === '5.1') return fighter.creature.size === 'small' || fighter.creature.size === 'tiny';
  return scoreOf(fighter, kind === 'ranged' ? 'dex' : 'str') < LEAST_FOR_HEAVY;
}

/**
 * How many reasons there are in the weapon of a blow itself for it to be struck the worse, at something where it stands:
 * that it is too heavy for whoever strikes with it (see {@link isTooHeavy}), and that it is a lance and too near.
 */
export function unwieldinessOf(battle: Battle, attacker: Fighter, action: AttackAction, at: Footing): number {
  const sheet = sheetIn(battle, action);
  if (!sheet) return 0;
  const isTooNear = sheet.special === 'lance' && battle.edition === '5.1';
  return (
    (isTooHeavy(battle, attacker, sheet) ? 1 : 0) +
    (isTooNear && feetBetween(battle.ground.grid, attacker, at) <= TOO_NEAR_FT ? 1 : 0)
  );
}
