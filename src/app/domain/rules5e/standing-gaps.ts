import type { StandingSpell } from '@axe/domain/rules5e/battle';
import { cellCenterOf, type CellGrid, cellIndexAt } from '@axe/domain/tabletop/fog/cell-grid';

/** Leaves some cells out of what a spell left for good, wherever it goes from then on (see `StandingSpell.gaps`). */
export function leaveOut(standing: StandingSpell, cells: ReadonlySet<number>): void {
  standing.gaps = [...new Set([...(standing.gaps ?? []), ...cells])];
  standing.cells = standing.cells?.filter((cell) => !cells.has(cell));
}

/**
 * The cells what a spell left lies on as its middle goes from one cell to another, of those it would lie on there: what
 * is gone of it goes along with it, and is gone still.
 */
export function withGaps(
  grid: CellGrid,
  standing: StandingSpell,
  from: number,
  to: number,
  cells: readonly number[]
): number[] {
  if (!standing.gaps) return [...cells];
  const [was, is] = [cellCenterOf(grid, from), cellCenterOf(grid, to)];
  standing.gaps = standing.gaps.flatMap((cell) => {
    const { x, y } = cellCenterOf(grid, cell);
    const at = cellIndexAt(grid, x + is.x - was.x, y + is.y - was.y);
    return at < 0 ? [] : [at];
  });
  const gaps = new Set(standing.gaps);
  return cells.filter((cell) => !gaps.has(cell));
}
