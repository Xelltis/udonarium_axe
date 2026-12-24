import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { hasBoon } from '@axe/domain/rules5e/battle';
import { coverBetween, type Footing } from '@axe/domain/rules5e/battle-ground';
import { boonsAbout } from '@axe/domain/rules5e/conditions';
import { isBehindCreatures } from '@axe/domain/rules5e/creature-cover';
import { coverOfHands } from '@axe/domain/rules5e/made-hands';
import { isSworn } from '@axe/domain/rules5e/oaths';
import type { AttackAction } from '@axe/domain/rules5e/rules-data';

/**
 * What cover adds to the armour class of anything, and to the dexterity saves of a creature, for what stands between it
 * and what comes at it from a place: walls, bars and whatever else is on the ground, or other creatures, which are half
 * cover (see `isBehindCreatures`); the most of them, as degrees of cover do not add up.
 */
export function coverAt(battle: Battle, from: Footing, target: Footing): 0 | 2 | 5 {
  return coverBetween(battle.ground, from, target) || (isBehindCreatures(battle, from, target) ? 2 : 0);
}

/**
 * What cover adds to somebody's armour class, and to its dexterity saves, against what comes at it from a place, or
 * from nowhere that tells: the most of what stands between them (see {@link coverAt}), a hand its own spell made among
 * that (see `coverOfHands`), and what it is given (see `BoonGiven.cover`), as degrees of cover do not add up.
 */
export function coverFrom(battle: Battle, from: Footing | undefined, target: Fighter): 0 | 2 | 5 {
  let most = from ? coverAt(battle, from, target) : 0;
  if (from) most = Math.max(most, coverOfHands(battle, from, target)) as 0 | 2 | 5;
  for (const { cover = 0 } of boonsAbout(battle, target)) if (cover > most) most = cover;
  return most;
}

/**
 * What of the cover before somebody or something an attack of somebody's goes by: half cover is nothing to a spell of
 * one who sees past it (see `BoonGiven.spellsPastCover`), and none but total cover is anything to a shot at whom the one
 * who shoots has sworn to bring down.
 */
export function coverAgainst(
  attacker: Fighter,
  action: Pick<AttackAction, 'name' | 'spell'>,
  cover: 0 | 2 | 5,
  target?: Pick<Fighter, 'id'>
): 0 | 2 | 5 {
  const { spell } = action;
  if (isSworn(attacker, target, action)) return 0;
  return cover === 2 && spell === true && hasBoon(attacker, 'spellsPastCover') ? 0 : cover;
}
