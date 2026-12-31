import { type BuiltCells, cellsUnderThing, wallLinesIn } from '@axe/domain/map-editor/rooms';
import type { CellLayer, MapLayer } from '@axe/domain/map-editor/scene';
import { cellKey, type MapScene, type SplitFloor } from '@axe/domain/map-editor/scene';
import { isGardenWall } from '@axe/domain/map-editor/thing-look';
import { builtOnScene, floorsUnderWalls, isOfRooms, meetingIn } from '@axe/domain/map-editor/wall-floors';
import { cellsBySide, cellsLookedTo } from '@axe/domain/tabletop/cell-sides';
import { cellColRow, type CellGrid, cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';

/** What lay under the walls last, by the cell and what it was told by, for what has not changed to be the very same again. */
let toldLast: ReadonlyMap<string, readonly SplitFloor[]> = new Map();

/** Whether a layer holds the ground of gardens. */
function isOfGardens(layer: MapLayer): layer is CellLayer {
  return layer.kind === 'cell' && layer.gardens === true;
}

/**
 * What lies under each cell of the walls round the gardens of a map, and of the houses by them: the ground of the garden
 * on the sides that look into it, and nothing of that on any other.
 */
function gardensUnderWalls(layer: CellLayer, scene: MapScene, grid: CellGrid): Map<number, readonly SplitFloor[]> {
  const walls: Map<number, NonNullable<ReturnType<BuiltCells['get']>>> = new Map(builtOnScene(scene, grid));
  for (const thing of scene.things ?? []) {
    if (!isGardenWall(thing)) continue;
    for (const cell of cellsUnderThing(thing, grid)) if (!walls.has(cell)) walls.set(cell, { kind: 'wall', thing });
  }
  const laidAt = (cell: number) => {
    const { col, row } = cellColRow(grid, cell);
    return cell < 0 ? undefined : layer.cells[cellKey(col, row)];
  };
  // A gate left in a fence is where the fence would run on through, and the ground ends there as it does beside it.
  const byFence = [...walls].flatMap(([cell, { thing }]) =>
    isGardenWall(thing) ? cellsBySide(grid, cell).filter((near) => !walls.has(near) && laidAt(near)) : []
  );
  const gates = [...new Set(byFence)].flatMap((cell) => {
    const beside = cellsBySide(grid, cell).map((near) => walls.get(near));
    // It comes to the gate from two sides of it apart from one another, with none between them.
    const ends = beside.filter((one, side) => one && !beside[(side + beside.length - 1) % beside.length]);
    const fence = ends.length > 1 ? ends.find((one) => isGardenWall(one!.thing)) : undefined;
    return fence ? [[cell, fence] as const] : [];
  });
  for (const [cell, fence] of gates) walls.set(cell, fence);
  const lines = wallLinesIn(walls, grid);
  const isGround = (cell: number) => !walls.has(cell) && laidAt(cell) !== undefined;
  const under = new Map<number, readonly SplitFloor[]>();
  for (const cell of walls.keys()) {
    const fill = laidAt(cell);
    if (!fill) continue;
    const beside = cellsBySide(grid, cell);
    const looks = cellsLookedTo(cell, lines, grid);
    const isIn = looks.map((look, corner) =>
      [look, beside[corner], beside[(corner + beside.length - 1) % beside.length]].some(isGround)
    );
    const cornersThat = (wanted: boolean) => isIn.flatMap((is, corner) => (is === wanted ? [corner] : []));
    const parts = [
      { corners: cornersThat(true), fill },
      { corners: cornersThat(false), fill: null },
    ];
    under.set(
      cell,
      parts.filter(({ corners }) => corners.length > 0).map((part) => ({ ...part, ...meetingIn(cell, lines, grid) }))
    );
  }
  return under;
}

/**
 * A map with the floors of its rooms and the ground of its gardens brought up to their walls, to be drawn: under a wall
 * each side lies as the floor it looks to, and past it nothing of it does. The very map given where it has neither, or
 * was brought so already.
 */
export function floorsToWalls(scene: MapScene): MapScene {
  const layers = scene.layers.filter((layer) => (isOfRooms(layer) || isOfGardens(layer)) && !layer.split);
  if (layers.length < 1 || !scene.things?.length) return scene;
  const grid = cellGridOf(scene.cols, scene.rows, scene.cellPx, scene.gridType);
  const told = new Map<string, readonly SplitFloor[]>();
  const brought = new Map<MapLayer, CellLayer>();
  for (const layer of layers as CellLayer[]) {
    const under = isOfGardens(layer) ? gardensUnderWalls(layer, scene, grid) : floorsUnderWalls(scene, grid);
    if (under.size < 1) continue;
    const split: Record<string, readonly SplitFloor[]> = {};
    for (const [cell, floors] of under) {
      const { col, row } = cellColRow(grid, cell);
      const key = cellKey(col, row);
      const parts = floors.map(({ corners, fill, meet }) => ({ corners, fill, ...(meet ? { meet } : {}) }));
      const as = `${key}|${JSON.stringify(parts)}`;
      split[key] = toldLast.get(as) ?? parts;
      told.set(as, split[key]);
    }
    brought.set(layer, { ...layer, split });
  }
  if (brought.size < 1) return scene;
  toldLast = told;
  return { ...scene, layers: scene.layers.map((one) => brought.get(one) ?? one) };
}
