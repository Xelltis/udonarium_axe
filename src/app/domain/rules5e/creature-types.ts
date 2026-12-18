/**
 * The kinds a creature of the rules is of. Kept apart from the rest of the rules, which a room reads only
 * once it goes on an adventure, as the media library files a coin of each kind on every room.
 */
export const CREATURE_TYPES = [
  'aberration',
  'beast',
  'celestial',
  'construct',
  'dragon',
  'elemental',
  'fey',
  'fiend',
  'giant',
  'humanoid',
  'monstrosity',
  'ooze',
  'plant',
  'undead',
] as const;
export type CreatureType = (typeof CREATURE_TYPES)[number];
