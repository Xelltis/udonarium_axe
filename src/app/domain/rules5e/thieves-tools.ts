import type { CheckAsked } from '@axe/domain/rules5e/ability-checks';
import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { checkBonusOf, traitOf } from '@axe/domain/rules5e/conditions';
import { goodsLeft, hasGoodsAtHand } from '@axe/domain/rules5e/gear-held';
import { isLentAHand, isVersedIn, THIEVES_TOOLS } from '@axe/domain/rules5e/helping';
import { proficiencyOf } from '@axe/domain/rules5e/rules-data';

/** The skill the newer rules have a trap seen to and a lock picked with. */
const DEFT = 'sleight-of-hand';

/** Whether somebody carries thieves’ tools and is proficient with them. */
export function hasThievesTools(fighter: Fighter): boolean {
  return traitOf(fighter, 'thievesTools') !== undefined;
}

/** Whether somebody has thieves’ tools to use, whether it knows how or not: its own, or a set its party has. */
export function hasToolsAtHand(battle: Battle, fighter: Fighter): boolean {
  if (hasThievesTools(fighter)) return true;
  return hasGoodsAtHand(battle, fighter) && goodsLeft(battle, 'thieves-tools') > 0;
}

/**
 * The check somebody makes to see to a trap or to pick a lock. By the older rules it is one of dexterity with thieves’
 * tools, to which one adds its proficiency with those, twice over where it is an expert, and which is harder with
 * anything else to hand. By the newer it is one of sleight of hand, which one that is proficient with the tools adds
 * that to where it is not in the skill, and has advantage on where it is in both. With
 * no fight on, whoever stands by it and knows how lends it a hand (see `isLentAHand`).
 */
export function checkWithTools(battle: Battle, who: Fighter): CheckAsked {
  const isAtHand = hasToolsAtHand(battle, who);
  const isVersed = isAtHand && isVersedIn(who, THIEVES_TOOLS);
  const helped = isLentAHand(battle, who) ? { better: 1 } : {};
  const tool = isAtHand ? { tool: THIEVES_TOOLS } : {};
  const { skills, tools, cr } = who.creature;
  const withThem = checkBonusOf(who, 'dex') + (tools?.[THIEVES_TOOLS] ?? proficiencyOf(cr));
  if (battle.edition !== '5.1') {
    if (skills?.[DEFT] !== undefined)
      return { ability: 'dex', skill: DEFT, ...tool, ...(isVersed ? { better: 1 } : helped) };
    return {
      ability: 'dex',
      skill: DEFT,
      ...(isVersed ? { plus: withThem, isTrained: true } : {}),
      ...tool,
      ...helped,
    };
  }
  if (!isVersed) return { ability: 'dex', ...(isAtHand ? tool : { worse: 1 }), ...helped };
  return { ability: 'dex', plus: withThem, isTrained: true, ...tool, ...helped };
}
