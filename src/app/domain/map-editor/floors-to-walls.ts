import { cellKey, type MapScene, type SplitFloor } from '@axe/domain/map-editor/scene';
import { floorsUnderWalls, isOfRooms } from '@axe/domain/map-editor/wall-floors';
import { cellColRow, cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';

/** What lay under the walls last, by the cell and what it was told by, for what has not changed to be the very same again. */
let toldLast: ReadonlyMap<string, readonly SplitFloor[]> = new Map();

/**
 * A map with the floors of its rooms brought up to their walls, to be drawn: under a wall each side lies as the floor it
 * looks to, and out of doors nothing of it does. The very map given where it has no rooms, or was brought so already.
 */
export function floorsToWalls(scene: MapScene): MapScene {
  const layer = scene.layers.find(isOfRooms);
  if (!layer || layer.split || !scene.things?.length) return scene;
  const grid = cellGridOf(scene.cols, scene.rows, scene.cellPx, scene.gridType);
  const under = floorsUnderWalls(scene, grid);
  if (under.size < 1) return scene;
  const told = new Map<string, readonly SplitFloor[]>();
  const split: Record<string, readonly SplitFloor[]> = {};
  for (const [cell, floors] of under) {
    const { col, row } = cellColRow(grid, cell);
    const key = cellKey(col, row);
    const parts = floors.map(({ corners, fill }) => ({ corners, fill }));
    const as = `${key}|${JSON.stringify(parts)}`;
    split[key] = toldLast.get(as) ?? parts;
    told.set(as, split[key]);
  }
  toldLast = told;
  return { ...scene, layers: scene.layers.map((one) => (one === layer ? { ...layer, split } : one)) };
}
