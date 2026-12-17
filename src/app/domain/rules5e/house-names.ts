/** What the party does by a name of the app's own, as no book has one for it. */
export const HOUSE_NAMES = ['light-keg'] as const;
export type HouseName = (typeof HOUSE_NAMES)[number];

/** Whether something goes by a name of the app's own. */
export function isHouseName(name: string): name is HouseName {
  return (HOUSE_NAMES as readonly string[]).includes(name);
}
