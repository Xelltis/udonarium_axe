import type { StandingWall } from '@axe/domain/rules5e/battle';
import type { WallForm } from '@axe/domain/rules5e/rules-data';
import { type CellGrid } from '@axe/domain/tabletop/fog/cell-grid';

/** Whether a wall of a form goes round a middle, rather than from one end of it to the other. */
export function goesRound(form: WallForm | undefined): boolean {
  return form === 'ring' || closesOver(form);
}

/** Whether a wall of a form closes over what it goes round, for nothing to come in or out over the top of it. */
export function closesOver(form: WallForm | undefined): boolean {
  return form === 'dome' || form === 'globe';
}

/**
 * The cells inside of a wall that goes round a middle, by whether each is: those nearer to its middle than the wall
 * runs.
 */
export function insideOfRound({ cols }: CellGrid, { cells }: Pick<StandingWall, 'cells'>): (cell: number) => boolean {
  const mean = (of: (cell: number) => number): number =>
    Math.round(cells.reduce((sum, cell) => sum + of(cell), 0) / Math.max(1, cells.length));
  const [col, row] = [mean((cell) => cell % cols), mean((cell) => Math.floor(cell / cols))];
  const off = (cell: number): number => Math.round(Math.hypot((cell % cols) - col, Math.floor(cell / cols) - row));
  const radius = cells.length > 0 ? off(cells[0]) : 0;
  return (cell) => off(cell) < radius;
}
