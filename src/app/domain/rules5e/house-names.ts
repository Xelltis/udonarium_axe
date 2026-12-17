/** What a shrine may answer a prayer with: blessings first, then curses. */
export const OMEN_NAMES = [
  'omen-might',
  'omen-ward',
  'omen-stride',
  'omen-mend',
  'omen-doubt',
  'omen-frailty',
  'omen-weariness',
  'omen-toll',
] as const;
export type OmenName = (typeof OMEN_NAMES)[number];

/** What the party does or comes under by a name of the app's own, as no book has one for it. */
export const HOUSE_NAMES = ['light-keg', 'holy-spring', 'old-shrine', ...OMEN_NAMES] as const;
export type HouseName = (typeof HOUSE_NAMES)[number];

/** Whether something goes by a name of the app's own. */
export function isHouseName(name: string): name is HouseName {
  return (HOUSE_NAMES as readonly string[]).includes(name);
}
