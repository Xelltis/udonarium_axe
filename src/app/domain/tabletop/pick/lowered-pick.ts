import { type CellGrid, cellPolygonOf } from '@axe/domain/tabletop/fog/cell-grid';
import type { PickPrism } from '@axe/domain/tabletop/pick/pick-geometry';
import type { PickTarget } from '@axe/domain/tabletop/pick/pick-index';
import { LOW_WALL_CELLS } from '@axe/domain/tabletop/world/near-walls';

/**
 * A block some of whose cells are drawn low: the cells of the board it stands on, those of them drawn
 * low, and whether it is drawn away altogether there, as an arch is, rather than as a low wall.
 */
export interface LoweredBlock {
  readonly grid: CellGrid;
  readonly cells: readonly number[];
  readonly low: ReadonlySet<number>;
  readonly away: boolean;
}

/**
 * What a press lands on of a block some of whose cells are drawn low: each cell as high as it is drawn,
 * so that what is seen behind a wall drawn low is what is pressed there, and nothing at all of an arch
 * drawn away.
 */
export function loweredPickTarget(target: PickTarget, { grid, cells, low, away }: LoweredBlock): PickTarget {
  if (away) return { ...target, shapes: [] };
  const [whole] = target.shapes;
  if (whole?.kind !== 'prism') return target;
  const lowered = (outline: PickPrism['outline']): PickPrism => ({
    kind: 'prism',
    outline,
    base: whole.base,
    top: Math.min(whole.top, whole.base + LOW_WALL_CELLS * grid.sizePx),
  });
  if (cells.every((cell) => low.has(cell))) return { ...target, shapes: [lowered(whole.outline)] };
  return {
    ...target,
    shapes: cells.map((cell) => {
      const outline = cellPolygonOf(grid, cell);
      return low.has(cell) ? lowered(outline) : { ...whole, outline };
    }),
  };
}
