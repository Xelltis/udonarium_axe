import { type CheckAsked, checkOddsOf } from '@axe/domain/rules5e/ability-checks';
import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { boonsOf } from '@axe/domain/rules5e/battle';
import { checkBonusOf, scoreOf } from '@axe/domain/rules5e/conditions';
import { modifierOf } from '@axe/domain/rules5e/rules-data';
import type { RollMode } from '@axe/domain/rules5e/rules-dice';

/** How much rolling a check the better, or the worse, is reckoned to add to it. */
const WORTH_OF_MODE: Readonly<Record<RollMode, number>> = { advantage: 5, plain: 0, disadvantage: -5 };

/**
 * A check as whoever makes it does, with a skill some feature of its lets it make by another ability (see
 * `CreatureTrait.bySkill`): by that one where it is likelier to come off so, all that bears on checks of that ability
 * bearing on it then, and as it was asked otherwise. What it is practised at it adds all the same.
 */
export function asAble(battle: Battle, fighter: Fighter, asked: CheckAsked): CheckAsked {
  const { skill, plus, ability } = asked;
  if (skill === undefined || plus !== undefined) return asked;
  const isRaging = boonsOf(fighter).some(({ rage }) => rage !== undefined);
  const isOpen = (fighter.creature.traits ?? []).flatMap(({ bySkill }) =>
    bySkill?.skills.includes(skill) && (isRaging || !bySkill.raging) ? [bySkill.ability] : []
  );
  const practised = checkBonusOf(fighter, ability, skill) - modifierOf(scoreOf(fighter, ability));
  const worthOf = (one: CheckAsked): number => {
    const { mode, bonus } = checkOddsOf(battle, fighter, one);
    return bonus + WORTH_OF_MODE[mode];
  };
  return isOpen
    .map((by): CheckAsked => ({ ...asked, ability: by, plus: modifierOf(scoreOf(fighter, by)) + practised }))
    .reduce((best, one) => (worthOf(one) > worthOf(best) ? one : best), asked);
}
