/**
 * How the table numbers its cells where people read them: the grid writes `column-row` on each cell,
 * counting both from one at the top left, while what is kept counts them from nought. Every field that
 * asks for a cell asks for the numbers the grid writes, so a cell is found by reading it off the table.
 */

/** As far across or down as a cell a field may name, counted from nought. */
export const MAX_CELL_INDEX = 999;

/** The number the grid writes for a column or a row counted from nought. */
export function cellNumberOf(index: number): number {
  return Math.round(index) + 1;
}

/**
 * A column or a row counted from nought, read from the number the grid writes for it: a whole number
 * from one up to one past the most, anything else, or nothing at all, read as the first.
 */
export function cellIndexOfNumber(value: unknown, most: number): number {
  const held = typeof value === 'number' ? value : typeof value === 'string' ? Number(value.trim() || NaN) : NaN;
  if (!Number.isFinite(held)) return 0;
  return Math.max(0, Math.min(most, Math.round(held) - 1));
}

/** What the grid writes on the cell at a column and a row counted from nought, as `5-2`. */
export function cellLabelOf(col: number, row: number): string {
  return `${cellNumberOf(col)}-${cellNumberOf(row)}`;
}
