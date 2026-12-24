import type { SwitchMoment } from '@axe/domain/tabletop/board-switch/switch-definition';
import { cellColRow, CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import { cellHolding, fineGridOf } from '@axe/domain/tabletop/move/move-grid';

/**
 * The cells of a grid that some of the table's cells lie on: the cells themselves, or on a table
 * counting squares of several cells, every square holding one of them.
 */
export function gridCellsHolding(grid: CellGrid, tableCells: Iterable<number>): Set<number> {
  const fine = fineGridOf(grid);
  const cells = new Set<number>();
  for (const cell of tableCells) {
    const { col, row } = cellColRow(fine, cell);
    const index = cellHolding(grid, col, row);
    if (index >= 0) cells.add(index);
  }
  return cells;
}

/**
 * The moments a step a hand took a piece sets a switch off at, from how many steps the cell it came
 * from and the cell it arrived on lie from what the switch hangs over (nought on it, one beside it,
 * null farther off or not known): stepping onto it from off it, ending the walk on it, and ending the
 * walk beside it. A press is no step's.
 */
export function approachMomentsOf(from: number | null, to: number | null, ending: boolean): SwitchMoment[] {
  const moments: SwitchMoment[] = [];
  if (ending && to === 0) moments.push('stop');
  if (to === 0 && from !== 0) moments.push('enter');
  if (ending && to === 1) moments.push('adjacent');
  return moments;
}

/** Whether a switch that goes off at the moments it names goes off at any of those a step reached. */
export function goesOffAt(when: readonly SwitchMoment[], reached: readonly SwitchMoment[]): boolean {
  return when.some((moment) => reached.includes(moment));
}

/** Whether a switch goes off as a piece comes near, at any of the moments a step reaches. */
export function answersApproach(when: readonly SwitchMoment[]): boolean {
  return when.some((moment) => moment !== 'press' && moment !== 'heard');
}

/** Whether a switch goes off as a line it listens for is said. */
export function answersWords(when: readonly SwitchMoment[]): boolean {
  return when.includes('heard');
}

/**
 * Whether a hand may press a switch, as it may any but one that does nothing but listen: pressing that
 * one would give away what the master set it to wait for.
 */
export function answersHand(when: readonly SwitchMoment[]): boolean {
  return when.some((moment) => moment !== 'heard');
}
