import { has } from '@axe/domain/rules5e/adventurer-kit';

/** What more than one calling, people or past has about it, worded once. */

export const HEROIC = has(
  'Heroic Inspiration',
  'Once between two long rests it can roll a d20 again and use the new roll. It is spent on its own on an attack that missed, a death save or a saving throw with much at stake, where the next roll is likely enough to do.',
  'inspired'
);

export const SAVAGE = has(
  'Savage Attacker',
  'Once per turn, when it hits with a weapon, it rolls the damage dice twice and uses the better roll.',
  'savageAttacker'
);

export const ACTS_EARLY = has(
  'Alert',
  'Adds its proficiency bonus to initiative, already counted in. Right after initiative is rolled it can swap its place with a willing ally, which is ruled by hand.'
);

export const FIGHTS_GUARDED = has('Defense', '+1 to armor class while it wears armor. Already counted in.');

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

export const RECOVERS = has(
  'Arcane Recovery',
  'Once a day, at the end of a short rest, it gets back spell slots whose levels come to no more than half its own level, rounded up.'
);

export const EXTRA_ATTACK_TEXT = 'It attacks twice with one action.';

export const FEY = has('Fey Ancestry', 'Advantage on saving throws against being charmed.', 'feyAncestry');

export const TRANCE_NEWER = has(
  'Trance',
  'Does not sleep, and no magic puts it to sleep. 4 hours are a long rest to it, which is ruled by hand.'
);
