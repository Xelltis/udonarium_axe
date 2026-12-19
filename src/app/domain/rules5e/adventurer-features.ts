import type { RoleSheet } from '@axe/domain/rules5e/adventurer-kit';
import { CLERIC } from '@axe/domain/rules5e/roles/cleric';
import { FIGHTER } from '@axe/domain/rules5e/roles/fighter';
import { ROGUE } from '@axe/domain/rules5e/roles/rogue';
import { WIZARD } from '@axe/domain/rules5e/roles/wizard';
import type { CreatureTrait, RulesEdition } from '@axe/domain/rules5e/rules-data';

/** Those who go down into a dungeon when nobody brings a character of their own. */
export const ADVENTURER_ROLES = ['fighter', 'cleric', 'rogue', 'wizard'] as const;
export type AdventurerRole = (typeof ADVENTURER_ROLES)[number];

/** All the rules tell of each calling. */
export const ROLE_SHEETS: Readonly<Record<AdventurerRole, RoleSheet>> = {
  fighter: FIGHTER,
  cleric: CLERIC,
  rogue: ROGUE,
  wizard: WIZARD,
};

/** What an adventurer of a level has about it for its people, its past and its calling. */
export function featuresOf(role: AdventurerRole, level: number, edition: RulesEdition): CreatureTrait[] {
  const features = ROLE_SHEETS[role].features[edition]
    .filter(({ from, to }) => level >= from && level <= (to ?? Infinity))
    .map(({ trait, scale }) => (scale ? { ...trait, ...scale(level) } : trait));
  if (role !== 'rogue') return features;
  const sneak: CreatureTrait = {
    name: 'Sneak Attack',
    text: 'Once per turn, more damage on a hit with advantage, or on one without disadvantage while an ally is within 5 feet of the target.',
    does: 'sneakAttack',
    dice: `${Math.ceil(level / 2)}d6`,
  };
  return [sneak, ...features];
}
