import { hexSideStepsAt } from '@axe/domain/tabletop/cell-steps';
import { cellColRow, type CellGrid, cellIndexOf, cellPolygonOf } from '@axe/domain/tabletop/fog/cell-grid';
import { isFlatTopGrid, isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import type { WaterCell } from '@axe/domain/tabletop/water/water-cells';

/** One stretch of shore: a side of a cell of water where the land beside rises to the surface. */
export interface WaterShore {
  readonly key: string;
  /** The cell of water it belongs to. */
  readonly index: number;
  /** The cell of land across it. */
  readonly across: number;
  /**
   * Where it starts and ends, in table pixels, going round the cell clockwise, so that the water
   * lies to the right of the way it runs.
   */
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  readonly surfacePx: number;
  /**
   * How far over the cell of land the ground comes up through the surface, as a share of a cell, at points
   * evenly along the side from its start to its end, or null at a point where it stands under the surface
   * all the way over. Left out where how the land lies within the cell is not known.
   */
  readonly rises?: readonly (number | null)[];
}

/** How many points along a side of shore the land behind it is felt for at, and how many times over the cell. */
const FELT_ALONG = 4;
const FELT_OVER = 8;
/** How far short of the surface ground may stand and still have come up through it, in pixels. */
const RISEN_PX = 0.25;

/** How far below the surface land may stand and still be the shore the waves break on, in pixels. */
const SHORE_PX = 0.5;

const SQUARE_SIDE_STEPS: readonly (readonly [number, number])[] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

/**
 * Where the water meets land standing as high as its surface: the sides waves break against.
 *
 * Water beside lower ground or the edge of the board stands as a wall of water instead, and
 * water beside water is open water; neither has a shore. `groundOf` gives how high the ground
 * stands in a cell, and `groundAt` how high it stands at a point of one, for the shore to tell where
 * within the land it comes up.
 */
export function waterShoreOf(
  grid: CellGrid,
  cells: ReadonlyMap<number, WaterCell>,
  groundOf: (index: number) => number,
  groundAt?: (index: number, x: number, y: number) => number
): WaterShore[] {
  const hex = isHexGrid(grid.type);
  const flatTop = isFlatTopGrid(grid.type);
  const shores: WaterShore[] = [];
  const ordered = [...cells.values()].sort((a, b) => a.index - b.index);
  for (const cell of ordered) {
    const { col, row } = cellColRow(grid, cell.index);
    const corners = cellPolygonOf(grid, cell.index);
    const steps = hex ? hexSideStepsAt(flatTop, col, row) : SQUARE_SIDE_STEPS;
    for (let side = 0; side < corners.length; side++) {
      const [dx, dy] = steps[side];
      const across = cellIndexOf(grid, col + dx, row + dy);
      if (across < 0 || cells.has(across)) continue;
      if (groundOf(across) < cell.surfacePx - SHORE_PX) continue;
      const from = corners[side];
      const to = corners[(side + 1) % corners.length];
      const shore = {
        key: `${cell.index}:${side}`,
        index: cell.index,
        across,
        x0: from.x,
        y0: from.y,
        x1: to.x,
        y1: to.y,
        surfacePx: cell.surfacePx,
      };
      shores.push(groundAt ? { ...shore, rises: risesOf(shore, grid.sizePx, groundAt) } : shore);
    }
  }
  return shores;
}

/** Where the land across a side of water comes up through its surface, felt for from the side inland. */
function risesOf(
  { x0, y0, x1, y1, across, surfacePx }: WaterShore,
  cellPx: number,
  groundAt: (index: number, x: number, y: number) => number
): (number | null)[] {
  const length = Math.hypot(x1 - x0, y1 - y0) || 1;
  const inland = { x: ((y1 - y0) / length) * cellPx, y: (-(x1 - x0) / length) * cellPx };
  return Array.from({ length: FELT_ALONG + 1 }, (_, along) => {
    const x = x0 + ((x1 - x0) * along) / FELT_ALONG;
    const y = y0 + ((y1 - y0) * along) / FELT_ALONG;
    for (let step = 0; step <= FELT_OVER; step++) {
      const over = step / FELT_OVER;
      if (groundAt(across, x + inland.x * over, y + inland.y * over) >= surfacePx - RISEN_PX) return over;
    }
    return null;
  });
}
