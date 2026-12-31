import type { MapSpot } from '@axe/domain/map-editor/thing-hands';
import { cellCenterOf, type CellGrid, cellPolygonOf } from '@axe/domain/tabletop/fog/cell-grid';
import { isHexGrid } from '@axe/domain/tabletop/hex-geometry';

/** The most corners in a row that make a piece of a cell with no hollow in it: half of the cell. */
function mostTogether(grid: CellGrid): number {
  return isHexGrid(grid.type) ? 3 : 2;
}

/** Where the walls of a cell meet, in cells: in its middle, where nothing else is told. */
function meetingOf(cell: number, grid: CellGrid, meet?: MapSpot): MapSpot {
  if (meet) return meet;
  const { x, y } = cellCenterOf(grid, cell);
  return { x: x / grid.sizePx, y: y / grid.sizePx };
}

/**
 * The parts of a cell some of its corners make, each with no hollow in it, by their outlines, in cells: cut off from the
 * rest of it from where its walls meet to the middles of its sides.
 */
export function outlinesOfCorners(
  cell: number,
  corners: readonly number[],
  grid: CellGrid,
  meet?: MapSpot
): MapSpot[][] {
  const outline = cellPolygonOf(grid, cell).map(({ x, y }) => ({ x: x / grid.sizePx, y: y / grid.sizePx }));
  const count = outline.length;
  const held = new Set(corners);
  if (held.size === count) return [outline];
  const middle = meetingOf(cell, grid, meet);
  const between = (one: MapSpot, other: MapSpot) => ({ x: (one.x + other.x) / 2, y: (one.y + other.y) / 2 });
  const sideAfter = (corner: number) => between(outline[corner], outline[(corner + 1) % count]);
  const parts: MapSpot[][] = [];
  for (const first of held) {
    if (held.has((first + count - 1) % count)) continue;
    const run: number[] = [];
    for (let corner = first; held.has(corner) && run.length < count; corner = (corner + 1) % count) run.push(corner);
    for (let from = 0; from < run.length; from += mostTogether(grid)) {
      const piece = run.slice(from, from + mostTogether(grid));
      parts.push([
        middle,
        sideAfter((piece[0] + count - 1) % count),
        ...piece.flatMap((corner) => [outline[corner], sideAfter(corner)]),
      ]);
    }
  }
  return parts;
}

/** Which corner of a cell a spot in it lies at, both in cells, as the walls that meet in it part it. */
export function cornerAt(cell: number, { x, y }: MapSpot, grid: CellGrid, meet?: MapSpot): number {
  const from = meetingOf(cell, grid, meet);
  const outline = cellPolygonOf(grid, cell).map((corner) => ({ x: corner.x / grid.sizePx, y: corner.y / grid.sizePx }));
  const count = outline.length;
  const round = (deg: number) => ((deg % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const wayTo = (at: MapSpot) => Math.atan2(at.y - from.y, at.x - from.x);
  const sides = outline.map((corner, at) => {
    const next = outline[(at + 1) % count];
    return wayTo({ x: (corner.x + next.x) / 2, y: (corner.y + next.y) / 2 });
  });
  const to = wayTo({ x, y });
  // Each corner lies between the side before it and the one after, clockwise.
  const past = sides.map((_, corner) => round(to - sides[(corner + count - 1) % count]));
  return past.indexOf(Math.min(...past));
}
