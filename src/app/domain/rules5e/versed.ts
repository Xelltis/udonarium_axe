import { skillsOf } from '@axe/domain/rules5e/gear-kit';
import {
  ABILITIES,
  type Ability,
  type Creature,
  modifierOf,
  proficiencyOf,
  type VersedAbout,
} from '@axe/domain/rules5e/rules-data';

/** An ability check on what somebody is versed in, as it makes it: with a skill or without one. */
export interface VersedCheck {
  about: VersedAbout;
  ability: Ability;
  skill?: string;
  bonus: number;
  /** Whether it is rolled at an advantage. */
  better: boolean;
}

/**
 * What somebody adds to a check for what it is versed in about whom the check is made at, or what, beside what it adds
 * to any such check; and whether it is rolled at an advantage for that.
 */
export function versedAt(
  creature: Creature,
  about: readonly VersedAbout[],
  { ability, skill }: Pick<VersedCheck, 'ability' | 'skill'>
): { more: number; better: boolean } {
  const all = versedChecksOf(creature).filter(
    (one) => about.includes(one.about) && one.ability === ability && one.skill === skill
  );
  const usual =
    (skill ? creature.skills?.[skill] : undefined) ?? modifierOf(creature.scores[ABILITIES.indexOf(ability)]);
  return { more: Math.max(0, ...all.map(({ bonus }) => bonus - usual)), better: all.some(({ better }) => better) };
}

/**
 * The checks somebody makes otherwise than its others for what they are about, by what it is versed in (see
 * `CreatureTrait.versed`): each with the bonus it has then. Those that come to the same as any check are left out.
 */
export function versedChecksOf(creature: Creature): VersedCheck[] {
  const checks: VersedCheck[] = [];
  const proficiency = proficiencyOf(creature.cr);
  for (const { versed = [] } of creature.traits ?? []) {
    for (const { about, abilities = [], skills = [], doubled, better = false } of versed) {
      for (const ability of ABILITIES) {
        const plain = modifierOf(creature.scores[ABILITIES.indexOf(ability)]);
        const ofIt = skillsOf(ability);
        const trained = ofIt.filter((skill) => creature.skills?.[skill] !== undefined);
        const own = ofIt.filter((skill) => skills.includes(skill));
        for (const skill of abilities.includes(ability) ? trained : own) {
          const usual = creature.skills?.[skill];
          const bonus = Math.max(usual ?? plain, doubled ? plain + 2 * proficiency : plain);
          if (better || bonus !== usual) checks.push({ about, ability, skill, bonus, better });
        }
        if (better && abilities.includes(ability)) checks.push({ about, ability, bonus: plain, better });
      }
    }
  }
  return checks;
}
