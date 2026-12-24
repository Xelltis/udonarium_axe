import { type Feature, has } from '@axe/domain/rules5e/adventurer-kit';
import type { BoonGiven, RulesEdition } from '@axe/domain/rules5e/rules-data';

/** What more than one calling, people or past has about it, worded once. */

export const HEROIC = has(
  'Heroic Inspiration',
  'Once between two long rests, right after it rolls a d20 for a test that fails, it can roll the die again and use the new roll.',
  'inspired'
);

export const SAVAGE = has(
  'Savage Attacker',
  'Once per turn, when it hits with a weapon, it rolls the damage dice twice and uses the better roll.',
  'savageAttacker'
);

export const ACTS_EARLY = has(
  'Alert',
  'Adds its proficiency bonus to initiative, already counted in. Right after initiative is rolled it can swap its place with a willing ally, neither of them being incapacitated.',
  'swapsInitiative'
);

export const FIGHTS_GUARDED = has('Defense', '+1 to armor class while it wears armor. Already counted in.');

/** What one has who is an expert in some of the skills it is proficient in, from a level on. */
export const expertFrom = (level: number): Feature =>
  has('Expertise', 'Twice its proficiency bonus for some skills it chose. Already counted in.', undefined, level);

/** What one of those turned by the older book's channel divinity is under: turned for a minute, or until it is hurt. */
export const TURNED: BoonGiven = { flees: 'turned', until: 'hurt' };

/** What the older book's turning does to those of the kinds named. */
export function turnedText(kinds: string): string {
  return `${kinds} within 30 feet that can see or hear it and fail their saving throw are turned for a minute, or until they are hurt: they move as far from it as they can with the Dash action, never coming nearer within 30 feet of it, break loose first of what holds them, or dodge where they cannot move, and take no reactions.`;
}

export const TOUGH = has('Dwarven Toughness', 'Its hit point maximum is 1 higher for each level. Already counted in.');

export const BRAVE = has('Brave', 'Advantage on saving throws against being frightened.', 'brave');

export const LUCK =
  'Rolls again when the d20 of an attack, a check or a saving throw comes up 1, and uses the new roll.';

export const DODGES = has(
  'Uncanny Dodge',
  'When an attacker it can see hits it, it can use its reaction to halve the damage.',
  'uncannyDodge',
  5
);

export const EVADES = has(
  'Evasion',
  'When something lets it make a dexterity saving throw to take half damage, it takes none on a success and half on a failure.',
  'evasion',
  7
);

export const RECOVERS: Readonly<Record<RulesEdition, Feature>> = {
  '5.2.1': has(
    'Arcane Recovery',
    'Once between two long rests, as it finishes a short rest, it gets back spell slots whose levels come to no more than half its own level, rounded up, none of them of level 6 or higher.'
  ),
  '5.1': has(
    'Arcane Recovery',
    'Once a day, as it finishes a short rest, it gets back spell slots whose levels come to no more than half its own level, rounded up, none of them of level 6 or higher.'
  ),
};

export const EXTRA_ATTACK_TEXT = 'It attacks twice with one action.';

export const FEY = has('Fey Ancestry', 'Advantage on saving throws against being charmed.', 'feyAncestry');

export const KEEN = has('Keen Senses', 'Proficient in perception. Already counted in.');

export const TRANCE_NEWER = has(
  'Trance',
  'Does not sleep, and no magic puts it to sleep. 4 hours of a long rest are the whole of one to it.',
  undefined,
  1,
  { restsIn: 4 }
);

/** What those of the newer rules who have mastered kinds of weapon have about it, by what their blows do. */
export const MASTERS_WEAPONS = has(
  'Weapon Mastery',
  'It uses the mastery of so many kinds of weapon it is trained with, those of what it carries unless it chose others. As it finishes a long rest it can put another kind in place of one of them.'
);
