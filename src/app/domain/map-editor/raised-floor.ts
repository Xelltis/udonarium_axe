import { treadsOfCells } from '@axe/domain/map-editor/ground-shapes';
import { besideCell } from '@axe/domain/map-editor/rooms';
import type { CellLayer, MapLayer, MapScene } from '@axe/domain/map-editor/scene';
import { parseCellKey } from '@axe/domain/map-editor/scene';
import { cellCenterOf, type CellGrid, cellGridOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import type { GroundChunkData } from '@axe/domain/tabletop/ground/ground-chunk-data';
import { groundSurfaceOf } from '@axe/domain/tabletop/ground/ground-surface';
import { layTreads, overlaid, type TreadPlace } from '@axe/domain/tabletop/ground/tread-laying';

/** How far over the ground a floor laid on posts may lie, in cells. */
export const RAISED_CELLS = { least: 0.1, most: 4 } as const;

/** A map as far as how its ground lies goes. */
export type GroundedScene = Pick<MapScene, 'layers' | 'cols' | 'rows' | 'cellPx' | 'gridType'>;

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

/** The cells reached from one over others as far over the ground, side by side. */
function stretchFrom(first: number, raised: ReadonlyMap<number, number>, grid: CellGrid): Set<number> {
  const rise = raised.get(first);
  const stretch = new Set([first]);
  const waiting = [first];
  while (waiting.length > 0) {
    for (const beside of besideCell(grid, waiting.pop()!)) {
      if (raised.get(beside) !== rise || stretch.has(beside)) continue;
      stretch.add(beside);
      waiting.push(beside);
    }
  }
  return stretch;
}

/**
 * The ground of a map with the floors its rooms have on posts laid over it: each stretch of them level all over, as far
 * over the highest of the ground under it as it is told, whatever that ground is shaped into.
 */
export function withRaisedFloors(chunks: readonly GroundChunkData[], scene: GroundedScene): GroundChunkData[] {
  if (!scene.layers.some(isRaised)) return [...chunks];
  const grid = cellGridOf(scene.cols, scene.rows, scene.cellPx, scene.gridType);
  const raised = raisedCellsOf(scene.layers, grid);
  const under = groundSurfaceOf(chunks);
  const heights = new Map<string, number>();
  const places: TreadPlace[] = [];
  const laid = new Set<number>();
  for (const [cell, rise] of raised) {
    if (laid.has(cell)) continue;
    const stretch = stretchFrom(cell, raised, grid);
    for (const one of stretch) laid.add(one);
    const middles = [...stretch].map((one) => cellCenterOf(grid, one));
    const ground = Math.max(...middles.map(({ x, y }) => under.heightAt(x / grid.sizePx, y / grid.sizePx)));
    for (const place of treadsOfCells(stretch, grid)) {
      heights.set(place.join(), ground + rise);
      places.push(place);
    }
  }
  const over = layTreads(chunks, places, (a, b) => ({
    height: heights.get(`${a},${b}`)!,
    face: 'underfloor',
    dressed: false,
  }));
  return overlaid(chunks, over);
}
