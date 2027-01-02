import { aroundCell } from '@axe/domain/map-editor/rooms';
import { besideCell } from '@axe/domain/tabletop/cell-sides';
import { cellCenterOf, cellColRow, type CellGrid, cellIndexAt, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { isFlatTopGrid, isHexGrid } from '@axe/domain/tabletop/hex-geometry';

/**
 * How wide a sewer is dug: how many cells of water lie to either side of the line it is drawn along, and of walkway
 * past them.
 */
export const SEWER_WIDTHS = {
  narrow: { water: 0, walk: 1 },
  ordinary: { water: 0, walk: 2 },
  wide: { water: 1, walk: 2 },
} as const;
export type SewerWidth = keyof typeof SEWER_WIDTHS;

/** A stretch of sewer as it is drawn: from one cell straight to another. */
export interface SewerRun {
  readonly from: number;
  readonly to: number;
  readonly width: SewerWidth;
}

/** What a map has where a sewer is dug: its water, the floors laid on it that nothing is built on, and what is built. */
export interface SewerGround {
  readonly water: ReadonlySet<number>;
  readonly floor: ReadonlySet<number>;
  readonly built: ReadonlySet<number>;
}

/**
 * What a stretch of sewer is dug as: which cells are water, which are walked, and which are to be wall, the mouths its
 * water runs out by told apart.
 */
export interface SewerDug {
  readonly water: ReadonlySet<number>;
  readonly walk: ReadonlySet<number>;
  readonly wall: ReadonlySet<number>;
  readonly mouths: ReadonlySet<number>;
  /** Which way the water runs, in degrees clockwise from the top of the board. */
  readonly flow: number;
}

/** How far a stretch begun on the walkway of another is dug on for their water to meet, in cells. */
const REACHES = 5;

/**
 * The ways a straight line may run over a board, in degrees clockwise from the east: along its rows and columns, or
 * from side to side of its hexes.
 */
function waysOver({ type }: CellGrid): readonly number[] {
  if (!isHexGrid(type)) return [0, 90, 180, 270];
  return [0, 1, 2, 3, 4, 5].map((step) => step * 60 + (isFlatTopGrid(type) ? 30 : 0));
}

/** The cell so many steps from another along a way over the board; less than nought for one off it. */
function stepped(grid: CellGrid, cell: number, way: number, steps: number): number {
  const { x, y } = cellCenterOf(grid, cell);
  const angle = (way * Math.PI) / 180;
  const far = steps * grid.sizePx;
  return cellIndexAt(grid, x + Math.cos(angle) * far, y + Math.sin(angle) * far);
}

/**
 * The cells of a line from one cell toward another, along whichever way over the board comes nearest to it; the first
 * alone for a line to itself.
 */
export function sewerLine(
  grid: CellGrid,
  from: number,
  to: number
): { readonly way: number; readonly cells: number[] } {
  const [a, b] = [cellCenterOf(grid, from), cellCenterOf(grid, to)];
  const [dx, dy] = [(b.x - a.x) / grid.sizePx, (b.y - a.y) / grid.sizePx];
  const along = (way: number) => dx * Math.cos((way * Math.PI) / 180) + dy * Math.sin((way * Math.PI) / 180);
  const way = waysOver(grid).reduce((best, one) => (along(one) > along(best) + 1e-6 ? one : best));
  const cells = [from];
  for (let step = 1; step <= Math.round(along(way)); step++) {
    const cell = stepped(grid, from, way, step);
    if (cell < 0) break;
    cells.push(cell);
  }
  return { way, cells };
}

/** The cells within so many steps of some others, straight across the way those lie along where the board is of squares. */
function within(grid: CellGrid, line: readonly number[], way: number, steps: number): Set<number> {
  if (!isHexGrid(grid.type)) {
    const isDown = way % 180 === 90;
    return new Set(
      line.flatMap((cell) => {
        const { col, row } = cellColRow(grid, cell);
        return Array.from({ length: steps * 2 + 1 }, (_, at) =>
          cellIndexOf(grid, col + (isDown ? at - steps : 0), row + (isDown ? 0 : at - steps))
        ).filter((near) => near >= 0);
      })
    );
  }
  const reached = new Set(line);
  let edge = [...line];
  for (let step = 0; step < steps; step++) {
    edge = edge.flatMap((cell) => besideCell(grid, cell)).filter((cell) => cell >= 0 && !reached.has(cell));
    for (const cell of edge) reached.add(cell);
  }
  return reached;
}

/** The cells on from one end of a line that lie in the sewer dug along it, or on the way to the water of one it was begun on. */
function onward(
  grid: CellGrid,
  end: number,
  way: number,
  tube: ReadonlySet<number>,
  { water, floor, built }: SewerGround
): number[] {
  // One that ends on the water of another has met it already.
  if (water.has(end)) return [];
  const on: number[] = [];
  for (let step = 1; step <= REACHES; step++) {
    const cell = stepped(grid, end, way, step);
    if (cell < 0) break;
    if (water.has(cell)) return on;
    if (!tube.has(cell) && !floor.has(cell) && !built.has(cell)) break;
    on.push(cell);
  }
  return on.filter((cell) => tube.has(cell));
}

/**
 * What a stretch of sewer is dug as over what a map has there: water along the middle of it, a walkway to either side and
 * walls round it. Where it meets another, or a room, the two are open to one another: what is a floor there stays one, no
 * wall is built on it, and the water of the two is joined. Its water runs out by a mouth in the wall at either end of it
 * that meets nothing.
 */
export function sewerDug({ from, to, width }: SewerRun, ground: SewerGround, grid: CellGrid): SewerDug {
  const { way, cells } = sewerLine(grid, from, to);
  const { water: half, walk } = SEWER_WIDTHS[width];
  const tube = within(grid, cells, way, half + walk);
  const back = (way + 180) % 360;
  const line = [
    ...cells,
    ...onward(grid, cells[0], back, tube, ground),
    ...onward(grid, cells.at(-1)!, way, tube, ground),
  ];
  const water = new Set([...within(grid, line, way, half)].filter((cell) => tube.has(cell) || line.includes(cell)));
  const dug = new Set([...tube, ...water]);
  const isOpen = (cell: number) =>
    dug.has(cell) || ground.water.has(cell) || (ground.floor.has(cell) && !ground.built.has(cell));
  const wall = new Set<number>();
  for (const cell of dug) for (const near of aroundCell(grid, cell)) if (near >= 0 && !isOpen(near)) wall.add(near);
  const mouths = new Set(
    [back, way].flatMap((toward) =>
      [...water]
        .map((cell) => stepped(grid, cell, toward, 1))
        .filter((cell) => wall.has(cell) && !ground.built.has(cell))
    )
  );
  return {
    water,
    walk: new Set([...tube].filter((cell) => !water.has(cell) && !ground.water.has(cell))),
    wall,
    mouths,
    flow: (way + 90) % 360,
  };
}
