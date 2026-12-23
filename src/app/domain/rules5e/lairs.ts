import type { Fighter } from '@axe/domain/rules5e/battle';
import { footprintOf } from '@axe/domain/rules5e/battle-ground';
import type { Creature } from '@axe/domain/rules5e/rules-data';
import type { CellGrid } from '@axe/domain/tabletop/fog/cell-grid';

/**
 * Where a creature has its lair: the cells of it, as runs of them, each its first cell and how many go on from there; or
 * all of the floor it stands on.
 */
export type Lair = true | readonly (readonly [from: number, many: number])[];

/** Where something is on the floor, and where it has its lair. */
type Homed = Pick<Fighter, 'at' | 'span' | 'within' | 'lair'>;

/** The legendary actions a creature has where its book does not say how many. */
const USUAL_USES = 3;

/** Some cells as a lair is kept: in runs, so that a room of many takes few words. */
export function lairOf(cells: readonly number[]): Lair {
  const runs: [number, number][] = [];
  for (const cell of [...new Set(cells)].sort((one, other) => one - other)) {
    const last = runs[runs.length - 1];
    if (last && last[0] + last[1] === cell) last[1]++;
    else runs.push([cell, 1]);
  }
  return runs;
}

/** Whether a creature is in its lair, any of the space it takes up being in that. */
export function isInLair(grid: CellGrid, fighter: Homed): boolean {
  const { lair } = fighter;
  if (!lair) return false;
  return lair === true || footprintOf(grid, fighter).some((cell) => isWithin(lair, cell));
}

function isWithin(runs: Exclude<Lair, true>, cell: number): boolean {
  return runs.some(([from, many]) => cell >= from && cell < from + many);
}

/** How many legendary actions a creature takes between two turns of its own: more of them in its lair, by the newer rules. */
export function legendaryUsesOf(grid: CellGrid, fighter: Homed & Pick<Fighter, 'creature'>): number {
  const { legendaryUses = USUAL_USES, lair } = fighter.creature;
  return (isInLair(grid, fighter) ? lair?.uses : undefined) ?? legendaryUses;
}

/** How many failed saves a day a creature has come off anyway by being a legend, of the `usual` many: more in its lair. */
export function resistancesOf(
  grid: CellGrid,
  fighter: Homed & Pick<Fighter, 'creature'>,
  usual?: number
): number | undefined {
  return (isInLair(grid, fighter) ? fighter.creature.lair?.resists : undefined) ?? usual;
}

/** What beating a creature is worth: more in its lair, by the newer rules. */
export function worthOf({ xp, lair }: Pick<Creature, 'xp' | 'lair'>, inLair: boolean): number {
  return (inLair ? lair?.xp : undefined) ?? xp;
}
