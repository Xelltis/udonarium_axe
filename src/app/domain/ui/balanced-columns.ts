/**
 * How many columns a row of equal cells is laid out in, so that no cell is narrower than `cell` and
 * the cells stand in as few rows as that allows, each row as full as the others can make it.
 *
 * The count is the fewest columns those rows need, so nine cells that cannot stand in one row stand
 * five and four rather than eight and one, and in three rows of three before four, four and one. Where
 * not even one cell fits, they stand one under another.
 *
 * @param count how many cells there are
 * @param width the width the row has, in px
 * @param cell the narrowest a cell may be, in px: as wide as the widest cell's content
 * @param gap the space between two columns, in px
 */
export function balancedColumns(count: number, width: number, cell: number, gap: number): number {
  for (let rows = 1; rows < count; rows++) {
    const columns = Math.ceil(count / rows);
    if (columns * cell + (columns - 1) * gap <= width) return columns;
  }
  return 1;
}
