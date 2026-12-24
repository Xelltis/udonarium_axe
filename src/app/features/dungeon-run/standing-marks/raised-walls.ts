import { FEET_A_CELL } from '@axe/domain/rules5e/battle-ground';
import type { WallSeen } from '@axe/domain/rules5e/standing-looks';
import { cellCenterOf, cellColRow, type CellGrid, cellPolygonOf } from '@axe/domain/tabletop/fog/cell-grid';
import type { FlatPoint } from '@axe/domain/tabletop/solid/range-footprint';
import type { Vec3 } from '@axe/domain/tabletop/surface-space';
import {
  outerEdgesOf,
  type SpellStuff,
  type SpellWallShape,
  type TableWorldSpellWall,
} from '@axe/domain/tabletop/world/spell-walls';

/** How thick a sheet of each stuff is drawn, in cells. */
const THICK: Readonly<Record<SpellStuff, number>> = {
  flame: 0.34,
  ice: 0.3,
  stone: 0.36,
  thorns: 0.8,
  blades: 0.5,
  force: 0.1,
  wind: 0.4,
  prism: 0.18,
  gate: 0.08,
  water: 0.8,
};

/** The fewest cells a sheet goes round to where it began over. */
const LEAST_ROUND = 4;

/** Whether two cells lie against each other, by a side or a corner. */
function touches(grid: CellGrid, a: number, b: number): boolean {
  const [one, other] = [cellColRow(grid, a), cellColRow(grid, b)];
  return Math.max(Math.abs(one.col - other.col), Math.abs(one.row - other.row)) === 1;
}

/** The unbroken stretches of a wall, in the order it runs, and whether it is whole and goes round to where it began. */
export function stretchesOf(
  grid: CellGrid,
  run: readonly number[],
  on: readonly number[]
): { readonly stretches: readonly (readonly number[])[]; readonly closed: boolean } {
  const standing = new Set(on);
  const stretches: number[][] = [];
  let last: number | undefined;
  for (const cell of run) {
    if (!standing.has(cell)) {
      last = undefined;
      continue;
    }
    if (last !== undefined && touches(grid, last, cell)) stretches[stretches.length - 1].push(cell);
    else stretches.push([cell]);
    last = cell;
  }
  const goesRound = run.length >= LEAST_ROUND && touches(grid, run[run.length - 1], run[0]);
  if (!goesRound || stretches.length < 1 || !standing.has(run[0]) || !standing.has(run[run.length - 1])) {
    return { stretches, closed: false };
  }
  if (stretches.length === 1) return { stretches, closed: true };
  const [first, ...rest] = stretches;
  const tail = rest.pop() as number[];
  return { stretches: [...rest, [...tail, ...first]], closed: false };
}

/**
 * The points a stretch of a wall is drawn through: the middles of its cells, its ends drawn out to the edges of those.
 */
function pointsThrough(
  grid: CellGrid,
  cells: readonly number[],
  footOf: (cell: number) => number,
  closed: boolean
): Vec3[] {
  const points = cells.map((cell): Vec3 => ({ ...cellCenterOf(grid, cell), z: footOf(cell) }));
  if (closed) return points;
  const half = grid.sizePx / 2;
  if (points.length === 1) {
    const [{ x, y, z }] = points;
    return [
      { x: x - half, y, z },
      { x: x + half, y, z },
    ];
  }
  const outTo = (end: Vec3, from: Vec3): Vec3 => {
    const [across, down] = [end.x - from.x, end.y - from.y];
    const reach = half / Math.max(Math.abs(across), Math.abs(down), 1);
    return { x: end.x + across * reach, y: end.y + down * reach, z: end.z };
  };
  return [
    outTo(points[0], points[1]),
    ...points.slice(1, -1),
    outTo(points[points.length - 1], points[points.length - 2]),
  ];
}

function shapesOf(grid: CellGrid, wall: WallSeen, footOf: (cell: number) => number): SpellWallShape[] {
  const polygons = (cells: readonly number[]) => cells.map((cell) => cellPolygonOf(grid, cell));
  if (wall.as === 'block' || wall.as === 'slab') {
    const feet = wall.on.map(footOf);
    const footPx = wall.as === 'slab' ? Math.max(...feet) : Math.min(...feet);
    return [{ is: 'block', parts: polygons(wall.on), footPx }];
  }
  if (wall.as === 'dome' || wall.as === 'globe') {
    const middles = wall.run.map((cell) => cellCenterOf(grid, cell));
    const middle = middles.reduce(
      (sum: FlatPoint, { x, y }) => ({ x: sum.x + x / middles.length, y: sum.y + y / middles.length }),
      { x: 0, y: 0 }
    );
    const round = outerEdgesOf(polygons(wall.run), middle);
    const radiusPx =
      round.reduce((sum, [a, b]) => sum + Math.hypot((a.x + b.x) / 2 - middle.x, (a.y + b.y) / 2 - middle.y), 0) /
      Math.max(1, round.length);
    const edges = outerEdgesOf(polygons(wall.on), middle);
    const isWhole = wall.as === 'globe' ? { isWhole: true as const } : {};
    return [{ is: 'dome', middle: { ...middle, z: Math.min(...wall.on.map(footOf)) }, radiusPx, edges, ...isWhole }];
  }
  const { stretches, closed } = stretchesOf(grid, wall.run, wall.on);
  return stretches.map((cells) => ({
    is: 'sheet',
    points: pointsThrough(grid, cells, footOf, closed),
    thickPx: THICK[wall.stuff] * grid.sizePx,
    closed,
  }));
}

/** The steps down over the cells of a ramp, each a block of its own, the lower the further it is from the brink. */
function stepsOf(
  id: string,
  grid: CellGrid,
  { stuff, run, on, feet, from = run[0] }: WallSeen,
  footOf: (cell: number) => number,
  faint: boolean
): TableWorldSpellWall[] {
  const { col, row } = cellColRow(grid, from);
  const offs = run.map((cell) => {
    const at = cellColRow(grid, cell);
    return Math.max(Math.abs(at.col - col), Math.abs(at.row - row));
  });
  const steps = Math.max(1, ...offs);
  return run.flatMap((cell, nth): TableWorldSpellWall[] => {
    if (!on.includes(cell)) return [];
    const shape: SpellWallShape = { is: 'block', parts: [cellPolygonOf(grid, cell)], footPx: footOf(cell) };
    const highPx = (feet * Math.min(1, (steps + 1 - offs[nth]) / steps) * grid.sizePx) / FEET_A_CELL;
    return [{ id: `${id}/${nth}`, stuff, shape, highPx, faint }];
  });
}

/**
 * A wall of a spell as the table stands it, each unbroken stretch by itself: on the ground as high as that is at each
 * of its cells, over the cells it still stands on alone.
 */
export function raisedWalls(
  id: string,
  grid: CellGrid,
  wall: WallSeen,
  footOf: (cell: number) => number,
  faint = false
): TableWorldSpellWall[] {
  if (wall.on.length < 1) return [];
  if (wall.as === 'steps') return stepsOf(id, grid, wall, footOf, faint);
  const aCell = grid.sizePx / FEET_A_CELL;
  const up = (wall.up ?? 0) * aCell;
  return shapesOf(grid, wall, (cell) => footOf(cell) + up).map((shape, nth) => ({
    id: `${id}/${nth}`,
    stuff: wall.stuff,
    shape,
    highPx: wall.feet * aCell,
    ...(wall.bands ? { bands: wall.bands } : {}),
    faint,
  }));
}
