import type { Ability } from '@axe/domain/rules5e/rules-data';

/** The skills of the rules, by the ability a check of each is made with. */
export const SKILLS = {
  acrobatics: 'dex',
  'animal-handling': 'wis',
  arcana: 'int',
  athletics: 'str',
  deception: 'cha',
  history: 'int',
  insight: 'wis',
  intimidation: 'cha',
  investigation: 'int',
  medicine: 'wis',
  nature: 'int',
  perception: 'wis',
  performance: 'cha',
  persuasion: 'cha',
  religion: 'int',
  'sleight-of-hand': 'dex',
  stealth: 'dex',
  survival: 'wis',
} as const satisfies Readonly<Record<string, Ability>>;

/** Whether something is the name of a skill. */
export function isSkill(name: string): name is keyof typeof SKILLS {
  return Object.hasOwn(SKILLS, name);
}
