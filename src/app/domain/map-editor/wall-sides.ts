import { type BuiltCells, cellsBySide } from '@axe/domain/map-editor/rooms';
import type { MapSpot } from '@axe/domain/map-editor/thing-hands';
import { cellCenterOf, type CellGrid, cellPolygonOf } from '@axe/domain/tabletop/fog/cell-grid';
import { isHexGrid } from '@axe/domain/tabletop/hex-geometry';

/** What a corner of a cell of wall looks to where no cell of the board lies there. */
export const OFF_BOARD = -1;
/** What a corner of a cell of wall looks to where the walls themselves close it in. */
export const WITHIN_WALLS = -2;

/**
 * The cell each corner of a cell of wall looks to. The walls that go on from a cell run from its middle through the
 * middles of its sides, and part it so; each corner of it, clockwise from the first of its outline, lies on one side of
 * them and is open to a cell there.
 */
export function cellsLookedTo(cell: number, built: BuiltCells, grid: CellGrid): readonly number[] {
  const beside = cellsBySide(grid, cell);
  const count = beside.length;
  // The side a corner lies after, and the one it lies before.
  const isWall = (side: number) => beside[side] >= 0 && built.has(beside[side]);
  const looks = Array.from({ length: count }, (_, corner) => {
    const [before, after] = [(corner + count - 1) % count, corner];
    // Of all the corners reached from this one with no wall between, the nearest that is open to a cell.
    for (let step = 0; step < count; step++) {
      const open = [(after + step) % count, (before - step + count * 2) % count].filter((side, way) => {
        for (let k = 0; k <= step; k++) {
          const passed = way === 0 ? (after + k) % count : (before - k + count * 2) % count;
          if (isWall(passed)) return false;
        }
        return !isWall(side);
      });
      if (open.length > 0) return beside[open.find((side) => beside[side] >= 0) ?? open[0]];
    }
    return WITHIN_WALLS;
  });
  if (isHexGrid(grid.type)) return looks;
  // Between two walls that meet squarely, a corner looks to the cell that lies past it aslant.
  const { sizePx } = grid;
  const middle = cellCenterOf(grid, cell);
  return looks.map((look, corner) => {
    if (look !== WITHIN_WALLS) return look;
    const at = cellPolygonOf(grid, cell)[corner];
    const [x, y] = [at.x + Math.sign(at.x - middle.x) * sizePx * 0.5, at.y + Math.sign(at.y - middle.y) * sizePx * 0.5];
    if (x < 0 || y < 0 || x >= grid.cols * sizePx || y >= grid.rows * sizePx) return OFF_BOARD;
    const past = Math.floor(y / sizePx) * grid.cols + Math.floor(x / sizePx);
    return built.has(past) ? WITHIN_WALLS : past;
  });
}

/** The most corners in a row that make a piece of a cell with no hollow in it: half of the cell. */
function mostTogether(grid: CellGrid): number {
  return isHexGrid(grid.type) ? 3 : 2;
}

/** The parts of a cell some of its corners make, each with no hollow in it, by their outlines, in cells. */
export function outlinesOfCorners(cell: number, corners: readonly number[], grid: CellGrid): MapSpot[][] {
  const outline = cellPolygonOf(grid, cell).map(({ x, y }) => ({ x: x / grid.sizePx, y: y / grid.sizePx }));
  const count = outline.length;
  const held = new Set(corners);
  if (held.size === count) return [outline];
  const at = cellCenterOf(grid, cell);
  const middle = { x: at.x / grid.sizePx, y: at.y / grid.sizePx };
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

/** Which corner of a cell a spot in it lies at, both in cells. */
export function cornerAt(cell: number, { x, y }: MapSpot, grid: CellGrid): number {
  const { x: cx, y: cy } = cellCenterOf(grid, cell);
  const way = (dx: number, dy: number) => Math.atan2(dy, dx);
  const to = way(x * grid.sizePx - cx, y * grid.sizePx - cy);
  let best = 0;
  let least = Infinity;
  cellPolygonOf(grid, cell).forEach((corner, at) => {
    const off = Math.abs(way(corner.x - cx, corner.y - cy) - to);
    const turn = Math.min(off, 2 * Math.PI - off);
    if (turn < least - 1e-9) [best, least] = [at, turn];
  });
  return best;
}
