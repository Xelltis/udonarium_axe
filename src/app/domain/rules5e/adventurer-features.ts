import type { RoleSheet } from '@axe/domain/rules5e/adventurer-kit';
import type { ClassPicks } from '@axe/domain/rules5e/class-choices';
import { BARBARIAN } from '@axe/domain/rules5e/roles/barbarian';
import { BARD } from '@axe/domain/rules5e/roles/bard';
import { CLERIC } from '@axe/domain/rules5e/roles/cleric';
import { DRUID } from '@axe/domain/rules5e/roles/druid';
import { FIGHTER } from '@axe/domain/rules5e/roles/fighter';
import { MONK } from '@axe/domain/rules5e/roles/monk';
import { PALADIN } from '@axe/domain/rules5e/roles/paladin';
import { RANGER } from '@axe/domain/rules5e/roles/ranger';
import { ROGUE } from '@axe/domain/rules5e/roles/rogue';
import { SORCERER } from '@axe/domain/rules5e/roles/sorcerer';
import { WARLOCK } from '@axe/domain/rules5e/roles/warlock';
import { WIZARD } from '@axe/domain/rules5e/roles/wizard';
import { type CreatureTrait, proficiencyOf, type RulesEdition } from '@axe/domain/rules5e/rules-data';

/** Those who go down into a dungeon when nobody brings a character of their own: the four of a first party, then the rest by name. */
export const ADVENTURER_ROLES = [
  'fighter',
  'cleric',
  'rogue',
  'wizard',
  'barbarian',
  'bard',
  'druid',
  'monk',
  'paladin',
  'ranger',
  'sorcerer',
  'warlock',
] as const;
export type AdventurerRole = (typeof ADVENTURER_ROLES)[number];

/** All the rules tell of each calling. */
export const ROLE_SHEETS: Readonly<Record<AdventurerRole, RoleSheet>> = {
  fighter: FIGHTER,
  cleric: CLERIC,
  rogue: ROGUE,
  wizard: WIZARD,
  barbarian: BARBARIAN,
  bard: BARD,
  druid: DRUID,
  monk: MONK,
  paladin: PALADIN,
  ranger: RANGER,
  sorcerer: SORCERER,
  warlock: WARLOCK,
};

/**
 * What an adventurer of a level, with its ability modifiers, has about it for its people, its past and its calling, with
 * something on against blows or nothing (`isClad`). The level is that it has in the calling, and the proficiency bonus
 * that of all its levels.
 */
export function featuresOf(
  role: AdventurerRole,
  level: number,
  edition: RulesEdition,
  mod: readonly number[],
  picks: ClassPicks = {},
  { isClad = false, skill = proficiencyOf(level) }: { readonly isClad?: boolean; readonly skill?: number } = {}
): CreatureTrait[] {
  const features = ROLE_SHEETS[role].features[edition]
    .filter(({ from, to }) => level >= from && level <= (to ?? Infinity))
    .filter(({ picked }) => !picked || picks[picked[0]] === picked[1])
    .map(({ trait, scale, chosen, unclad }) =>
      scale || chosen || unclad
        ? { ...trait, ...scale?.(level, mod, skill), ...chosen?.(picks), ...(isClad ? {} : unclad) }
        : trait
    );
  if (role !== 'rogue') return features;
  const sneak: CreatureTrait = {
    name: 'Sneak Attack',
    text: 'Once per turn, more damage on a hit with advantage, or on one without disadvantage while an ally is within 5 feet of the target.',
    does: 'sneakAttack',
    dice: `${Math.ceil(level / 2)}d6`,
  };
  return [sneak, ...features];
}
