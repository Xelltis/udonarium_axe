import { castingAbilityOf, type CheckAsked } from '@axe/domain/rules5e/ability-checks';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { highestSlotOf, spend, type Use, usesTaken } from '@axe/domain/rules5e/blows';
import { knowsDevices } from '@axe/domain/rules5e/device-lore';
import { rollForLast, spareCharges } from '@axe/domain/rules5e/item-charges';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { wearOutRod } from '@axe/domain/rules5e/slots-lent';

/**
 * The check somebody makes to cast the spell of a level off a scroll, or null where it takes none: one of what it casts
 * by, for a spell of a higher level than it could cast itself; by the newer rules, for one that knows how magic items
 * work, one of arcana for any spell above the first level.
 */
export function checkToRead(
  { edition }: Pick<Battle, 'edition'>,
  fighter: Fighter,
  level: number,
  plus: number
): CheckAsked | null {
  if (edition !== '5.1' && knowsDevices(fighter.creature)) {
    return level <= 1 ? null : { ability: 'int', skill: 'arcana' };
  }
  return level <= highestSlotOf(fighter) ? null : { ability: castingAbilityOf(fighter), plus, isBare: true };
}

/**
 * Counts something done off all it takes: the charges of a thing stay in it where whoever does it has them stay, and the
 * last of them is rolled for where its book has that done (see `LastCharge`).
 */
export function spendOn(battle: Battle, fighter: Fighter, use: Use, draw: Draw): Beat[] {
  spend(fighter, use);
  const { name, pool = name } = use.action;
  const spared = spareCharges(battle, fighter, pool, usesTaken(use), draw);
  const rod = use.cast?.rod;
  const worn = rod === undefined ? [] : wearOutRod(battle, fighter, rod);
  return [...spared, ...rollForLast(battle, fighter, pool, draw), ...worn];
}
