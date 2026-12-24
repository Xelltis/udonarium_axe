import { type Feature, has } from '@axe/domain/rules5e/adventurer-kit';
import type { People } from '@axe/domain/rules5e/origins/origin-kit';
import type { SmallAction } from '@axe/domain/rules5e/rules-data';
import type { SpellReady } from '@axe/domain/rules5e/spell-learning';

/** What peoples of both editions have about them, or more than one people of either, worded once. */

export const TOUGH = has('Dwarven Toughness', 'Its hit point maximum is 1 higher for each level. Already counted in.');

export const BRAVE = has('Brave', 'Advantage on saving throws against being frightened.', 'brave');

export const NIMBLE = has(
  'Halfling Nimbleness',
  'Can move through the space of any creature that is larger than it, but not stop there.',
  'halflingNimbleness'
);

export const QUIET = has(
  'Naturally Stealthy',
  'Can hide behind nothing more than a creature larger than it.',
  'naturallyStealthy'
);

/** What a halfling has that rolls its ones again, which each edition calls its own. */
export const luckOf = (name: string): Feature =>
  has(
    name,
    'Rolls again when the d20 of an attack, a check or a saving throw comes up 1, and uses the new roll.',
    'luck'
  );

export const ENDURES = has(
  'Relentless Endurance',
  'Once between two long rests, when it is reduced to 0 hit points but not killed outright, it drops to 1 hit point instead.',
  undefined,
  1,
  { perDay: 1, endures: { leaves: 1 } }
);

/** What those descended from fiends have that takes half of the fire. */
export const HELLISH = has('Hellish Resistance', 'Resistance to fire damage. Already counted in.');

/** The spells a people has come by at the first, the third and the fifth level: cantrips first, then two cast for nothing. */
export function legacyOf(
  cantrips: readonly string[],
  third: Omit<SpellReady, 'level'>,
  fifth: Omit<SpellReady, 'level'>
): NonNullable<People['spells']> {
  return (level) => [
    ...cantrips.map((spell) => ({ spell })),
    ...(level >= 3 ? [{ isFree: true, ...third }] : []),
    ...(level >= 5 ? [{ isFree: true, ...fifth }] : []),
  ];
}

/** The bonus action by which a dwarf of the newer rules feels what moves on the stone it stands on. */
export function feelsStone(times: number): SmallAction {
  return {
    kind: 'gives',
    name: 'Stonecunning',
    text: 'On stone, it feels what moves on the ground within 60 feet for 10 minutes.',
    on: 'self',
    lasts: 100,
    onStone: true,
    gives: { senses: { tremorsense: 60 } },
    perDay: times,
  };
}
