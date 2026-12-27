import type { BattleSide } from '@axe/domain/battle/battle-lineup';

/** The sides a list of pieces is gathered under, in the order they are listed: left, right, and neither. */
export const LISTED_SIDES = ['left', 'right', 'none'] as const;

/** A side a list of pieces is gathered under, `none` for the pieces on neither side of the fight. */
export type ListedSide = (typeof LISTED_SIDES)[number];

/** The items of a list that stand on one side, in the order the list had them. */
export interface SideSection<T> {
  readonly side: ListedSide;
  readonly items: readonly T[];
}

/**
 * Gathers a list under the side of the fight each of its items stands on: left, right, and then
 * those on neither, each keeping the order the list had, and none left empty. Every list that
 * gathers pieces by their side gathers them through here, so they read alike wherever they are.
 */
export function sectionsBySide<T>(items: readonly T[], sideOf: (item: T) => BattleSide | null): SideSection<T>[] {
  const bySide: Record<ListedSide, T[]> = { left: [], right: [], none: [] };
  for (const item of items) bySide[sideOf(item) ?? 'none'].push(item);
  return LISTED_SIDES.filter((side) => bySide[side].length > 0).map((side) => ({ side, items: bySide[side] }));
}

/** Whether the sections are worth telling apart by a heading: not where nothing listed stands on a side. */
export function tellsSides(sections: readonly Pick<SideSection<unknown>, 'side'>[]): boolean {
  return sections.some(({ side }) => side !== 'none');
}
