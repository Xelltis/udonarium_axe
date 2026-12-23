import type { Ability, Creature } from '@axe/domain/rules5e/rules-data';
import { proficiencyOf } from '@axe/domain/rules5e/rules-data';

/**
 * What a creature adds to a check of an ability by no proficiency of its own (see `CreatureTrait.halfSkill`): half its
 * proficiency bonus, as the best of what it has gives it, and nothing where it is proficient in the skill of the check.
 */
export function halfSkillOf(
  { traits, skills, cr }: Pick<Creature, 'traits' | 'skills' | 'cr'>,
  ability: Ability,
  skill?: string
): number {
  if (skill !== undefined && skills?.[skill] !== undefined) return 0;
  const half = proficiencyOf(cr) / 2;
  const given = (traits ?? []).map(({ halfSkill }) => {
    if (!halfSkill || (halfSkill.onlySkills && skill === undefined)) return 0;
    if (halfSkill.abilities && !halfSkill.abilities.includes(ability)) return 0;
    return halfSkill.round === 'up' ? Math.ceil(half) : Math.floor(half);
  });
  return Math.max(0, ...given);
}
