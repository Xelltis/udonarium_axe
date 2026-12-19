import { CellBits } from '@axe/domain/tabletop/fog/cell-bits';
import { cellCenterOf, cellCount, type CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import { walkedHeightAt } from '@axe/domain/tabletop/move/landing-height';
import type { Terrain } from '@axe/domain/tabletop/terrain';
import { moveRangePolygons, wayRunsOn } from '@axe/features/tabletop/table-move-range-overlay/move-range-render';
import type { FloorMark, FloorMarkLayer, FloorStroke } from '@axe/ui/tabletop/floor-marks';

/** How far over the ground a way and what is pointed at lie, clear of the ground that may be walked to. */
export const POINTED_LIFT = 4;

/** The colour of a way to walk, and of one that would draw a blow as it leaves a foe. */
export const WAY_COLOUR = 'rgba(255, 236, 140, 0.95)';
export const WAY_DARING = 'rgba(255, 132, 92, 0.98)';

const WAY_PX = 5;
const WAY_SHADOW = 'rgba(0, 0, 0, 0.55)';
const WAY_HEAD_PX = 16;
const LANDING: FloorStroke = { colour: 'rgba(255, 255, 255, 0.95)', widthPx: 3 };
/** The rest of the way to where a piece is put down, past where its walk would end: not walked, so drawn broken. */
const UNWALKED: FloorStroke = { colour: 'rgba(255, 255, 255, 0.75)', widthPx: 3, dash: [8, 8], round: true };

/** How high whoever walks over a cell stands there. */
export type Levels = (cell: number) => number;

/**
 * How high whoever walks over each cell of a table stands there, from about the height given, worked out for
 * the cells asked about alone.
 */
export function levelsOn(terrains: readonly Terrain[], grid: CellGrid, fromZ: number): Levels {
  const known = new Map<number, number>();
  return (cell) => {
    let level = known.get(cell);
    if (level === undefined) {
      const { x, y } = cellCenterOf(grid, cell);
      level = walkedHeightAt(terrains, grid.sizePx, x, y, grid.type, fromZ);
      known.set(cell, level);
    }
    return level;
  };
}

/**
 * A way to walk drawn on the floor, a layer for each height it goes over, and where it ends where it ends: a
 * line through the middle of its cells, the cell it ends on and the head of an arrow into it.
 */
export function wayLayersOf(grid: CellGrid, way: readonly number[], levels: Levels, colour: string): FloorMarkLayer[] {
  if (way.length < 2) return [];
  const end = way[way.length - 1];
  const heights = [...new Set(way.map(levels))];
  return heights.map((height) => {
    const isHere = (one: number): boolean => levels(one) === height;
    const marks = wayRunsOn(way, isHere).flatMap((run) => lineMarks(grid, run, colour));
    if (isHere(end)) marks.push(...endMarks(grid, way, colour));
    return { heightPx: height + POINTED_LIFT, marks };
  });
}

/** A broken line from one cell straight to another, for the stretch to where a piece is put down that is not walked. */
export function unwalkedLayer(grid: CellGrid, from: number, to: number, levels: Levels): FloorMarkLayer {
  const points = [cellCenterOf(grid, from), cellCenterOf(grid, to)];
  return { heightPx: levels(to) + POINTED_LIFT, marks: [{ kind: 'line', points, stroke: UNWALKED }] };
}

/** A stretch of a way, with a shadow under it. */
function lineMarks(grid: CellGrid, way: readonly number[], colour: string): FloorMark[] {
  const points = way.map((cell) => cellCenterOf(grid, cell));
  return [
    { kind: 'line', points, stroke: { colour: WAY_SHADOW, widthPx: WAY_PX + 3, round: true } },
    { kind: 'line', points, stroke: { colour, widthPx: WAY_PX, round: true } },
  ];
}

/** Where a way ends: the cell stood on, and the head of an arrow into it. */
function endMarks(grid: CellGrid, way: readonly number[], colour: string): FloorMark[] {
  const [before, end] = way.slice(-2).map((cell) => cellCenterOf(grid, cell));
  const bits = new CellBits(cellCount(grid));
  bits.set(way[way.length - 1]);
  const [points] = moveRangePolygons(grid, bits);
  const angle = Math.atan2(end.y - before.y, end.x - before.x);
  const wing = (turn: number) => ({
    x: end.x - WAY_HEAD_PX * Math.cos(angle + turn),
    y: end.y - WAY_HEAD_PX * Math.sin(angle + turn),
  });
  return [
    { kind: 'line', points, closed: true, stroke: LANDING },
    {
      kind: 'line',
      points: [end, wing(Math.PI / 6), wing(-Math.PI / 6)],
      closed: true,
      fill: { colour },
      stroke: { colour: WAY_SHADOW, widthPx: 2 },
    },
  ];
}
