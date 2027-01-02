import { isStoneFloor } from '@axe/domain/map-editor/floor-shelves';
import { treadsOfCells } from '@axe/domain/map-editor/ground-shapes';
import { wallLinesIn } from '@axe/domain/map-editor/rooms';
import type { CellLayer, MapLayer, MapScene } from '@axe/domain/map-editor/scene';
import { cellKey, parseCellKey } from '@axe/domain/map-editor/scene';
import { builtOnScene, floorsUnderWalls, type WallFloor } from '@axe/domain/map-editor/wall-floors';
import { cornerAt } from '@axe/domain/map-editor/wall-sides';
import { besideCell, cellsLookedTo } from '@axe/domain/tabletop/cell-sides';
import {
  cellCenterOf,
  cellColRow,
  type CellGrid,
  cellGridOf,
  cellIndexAt,
  cellIndexOf,
} from '@axe/domain/tabletop/fog/cell-grid';
import type { GroundChunkData } from '@axe/domain/tabletop/ground/ground-chunk-data';
import { groundSurfaceOf } from '@axe/domain/tabletop/ground/ground-surface';
import { GROUND_TREADS_PER_CELL, type GroundFace } from '@axe/domain/tabletop/ground/ground-treads';
import { layTreads, overlaid, type TreadPlace } from '@axe/domain/tabletop/ground/tread-laying';
import { isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import type { WallLines } from '@axe/domain/tabletop/wall-line';

/** How far over the ground a floor laid on posts may lie, in cells. */
export const RAISED_CELLS = { least: 0.1, most: 4 } as const;

/** The corners of a tread, a little within it, as shares of its side. */
const TREAD_CORNERS = [
  [0.05, 0.05],
  [0.95, 0.05],
  [0.05, 0.95],
  [0.95, 0.95],
] as const;

/** A map as far as how its ground lies goes. */
export type GroundedScene = Pick<MapScene, 'layers' | 'things' | 'cols' | 'rows' | 'cellPx' | 'gridType'>;

/** Whether a layer holds floors laid on posts. */
export function isRaised(layer: MapLayer): layer is CellLayer {
  return layer.kind === 'cell' && layer.raised !== undefined && Object.keys(layer.raised).length > 0;
}

/** The cells floors are laid on posts over, and how far over the ground each lies, in cells. */
export function raisedCellsOf(layers: readonly MapLayer[], grid: CellGrid): Map<number, number> {
  const raised = new Map<number, number>();
  for (const layer of layers) {
    if (!isRaised(layer)) continue;
    for (const [key, rise] of Object.entries(layer.raised!)) {
      const { col, row } = parseCellKey(key);
      const cell = cellIndexOf(grid, col, row);
      if (cell >= 0) raised.set(cell, rise);
    }
  }
  return raised;
}

/**
 * The floors on posts of a map as they lie together: the cells of each stretch reached one from another, through the
 * walls between them as well.
 */
function stretchesOf(
  open: ReadonlySet<number>,
  under: ReadonlyMap<number, readonly WallFloor[]>,
  raised: ReadonlyMap<number, number>,
  lines: WallLines,
  grid: CellGrid
): number[][] {
  // Two rooms of one house lie apart by a wall, and are one floor all the same.
  const through = new Map<number, number[]>();
  for (const cell of under.keys()) {
    const looks = [...new Set(cellsLookedTo(cell, lines, grid))].filter((look) => open.has(look));
    for (const look of looks) through.set(look, [...(through.get(look) ?? []), ...looks]);
  }
  const reached = new Set<number>();
  const stretches: number[][] = [];
  for (const first of open) {
    if (reached.has(first)) continue;
    reached.add(first);
    const stretch = [first];
    for (let at = 0; at < stretch.length; at++) {
      const cell = stretch[at];
      for (const near of [...besideCell(grid, cell), ...(through.get(cell) ?? [])]) {
        if (!open.has(near) || reached.has(near) || raised.get(near) !== raised.get(first)) continue;
        reached.add(near);
        stretch.push(near);
      }
    }
    stretches.push(stretch);
  }
  return stretches;
}

/**
 * What the floor laid over the ground at a cell stands on, by what it is laid with: stone under one of stone, and posts
 * under any other.
 */
function faceUnder({ layers }: GroundedScene, cell: number, grid: CellGrid): GroundFace {
  const { col, row } = cellColRow(grid, cell);
  const key = cellKey(col, row);
  const fill = [...layers].reverse().find((layer): layer is CellLayer => isRaised(layer) && key in layer.cells)?.cells[
    key
  ];
  return fill?.type === 'texture' && isStoneFloor(fill.textureId) ? 'footing' : 'underfloor';
}

/**
 * The ground of a map with the floors its rooms have on posts laid over it: each stretch of them level all over, as far
 * over the highest of the ground under it as it is told, whatever that ground is shaped into. Under a wall it ends on the
 * line of it, where that has no floor on its other side.
 */
export function withRaisedFloors(chunks: readonly GroundChunkData[], scene: GroundedScene): GroundChunkData[] {
  if (!scene.layers.some(isRaised)) return [...chunks];
  const grid = cellGridOf(scene.cols, scene.rows, scene.cellPx, scene.gridType);
  const raised = raisedCellsOf(scene.layers, grid);
  const under = floorsUnderWalls(scene, grid);
  const lines = wallLinesIn(builtOnScene(scene, grid), grid);
  const open = new Set([...raised.keys()].filter((cell) => !under.has(cell)));
  const ground = groundSurfaceOf(chunks);
  const heights = new Map<string, number>();
  const faces = new Map<string, GroundFace>();
  const places: TreadPlace[] = [];
  const lay = (place: TreadPlace, height: number, cell: number) => {
    heights.set(place.join(), height);
    faces.set(place.join(), faceUnder(scene, cell, grid));
    places.push(place);
  };
  const levels = new Map<number, number>();
  const isSquare = !isHexGrid(grid.type);
  for (const stretch of stretchesOf(open, under, raised, lines, grid)) {
    const middles = stretch.map((one) => cellCenterOf(grid, one));
    const highest = Math.max(...middles.map(({ x, y }) => ground.heightAt(x / grid.sizePx, y / grid.sizePx)));
    const level = highest + raised.get(stretch[0])!;
    for (const cell of stretch) levels.set(cell, level);
    for (const place of treadsOfCells(new Set(stretch), grid)) {
      const [x, y] = place.map((tread) => ((tread + 0.5) / GROUND_TREADS_PER_CELL) * grid.sizePx);
      const cell = cellIndexAt(grid, x, y);
      lay(place, level, levels.has(cell) ? cell : stretch[0]);
    }
  }
  for (const [cell, floors] of under) {
    const looked = cellsLookedTo(cell, lines, grid).flatMap((look) => levels.get(look) ?? []);
    if (looked.length < 1) continue;
    const isLaid = new Set(floors.filter(({ rise }) => rise > 0).flatMap(({ corners }) => corners));
    const looks = cellsLookedTo(cell, lines, grid);
    const { meet } = floors[0];
    for (const place of treadsOfCells(new Set([cell]), grid)) {
      const at = (x: number, y: number) =>
        cornerAt(
          cell,
          { x: (place[0] + x) / GROUND_TREADS_PER_CELL, y: (place[1] + y) / GROUND_TREADS_PER_CELL },
          grid,
          meet
        );
      const corner = at(0.5, 0.5);
      // Along a wall that runs aslant over squares a tread is laid all of it within the wall, for none to stand out past it.
      const isPast = meet && isSquare && TREAD_CORNERS.some(([x, y]) => !isLaid.has(at(x, y)));
      if (isLaid.has(corner) && !isPast) lay(place, levels.get(looks[corner]) ?? Math.max(...looked), cell);
    }
  }
  const over = layTreads(chunks, places, (a, b) => ({
    height: heights.get(`${a},${b}`)!,
    face: faces.get(`${a},${b}`)!,
    dressed: false,
  }));
  return overlaid(chunks, over);
}
