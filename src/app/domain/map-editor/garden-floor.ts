import {
  cellsOfGarden,
  type GardenLaid,
  gardenMovedTo,
  gardenOf,
  type GardenPlan,
  isInGarden,
} from '@axe/domain/map-editor/garden-making';
import { aroundCell } from '@axe/domain/map-editor/rooms';
import {
  cellKey,
  type CellLayer,
  createLayer,
  type FillStyle,
  type MapLayer,
  type MapScene,
  type SoftStroke,
} from '@axe/domain/map-editor/scene';
import { eraseCell, setCell } from '@axe/domain/map-editor/scene-ops';
import { type SceneThing, standAlike } from '@axe/domain/map-editor/scene-things';
import { cellColRow, type CellGrid, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { isFlatTopGrid, isHexGrid } from '@axe/domain/tabletop/hex-geometry';

/** The layer the ground of gardens is laid on, where the map has one that may be worked on. */
function gardenLayerOf({ layers }: MapScene): CellLayer | undefined {
  return layers.find(
    (layer): layer is CellLayer => layer.kind === 'cell' && layer.gardens === true && layer.visible && !layer.locked
  );
}

/**
 * That layer, made where there is none: over the ground of the map, and under the floors of its rooms and what is drawn
 * on it.
 */
function gardenLayerFor(scene: MapScene, name: string): CellLayer {
  const held = gardenLayerOf(scene);
  if (held) return held;
  const made: CellLayer = { ...(createLayer('cell', name) as CellLayer), gardens: true };
  const rooms = scene.layers.findIndex((layer) => layer.kind === 'cell' && layer.rooms);
  const over = scene.layers.reduce((above, { kind }, at) => (kind === 'cell' || kind === 'relief' ? at + 1 : above), 0);
  scene.layers.splice(rooms < 0 ? over : rooms, 0, made);
  return made;
}

/** The layers of a map as they are now, for them to be put back once its gardens were moved about; see {@link putLayersBack}. */
export function layersNow({ layers }: Pick<MapScene, 'layers'>): readonly MapLayer[] {
  return layers.map(copiedForGardens);
}

/** Has a map have the layers again it had before its gardens were moved about. */
export function putLayersBack(scene: MapScene, before: readonly MapLayer[]): void {
  scene.layers.splice(0, scene.layers.length, ...before.map(copiedForGardens));
}

/** A layer that holds the ground of gardens copied, as that is laid in it cell by cell; any other as it is. */
function copiedForGardens(layer: MapLayer): MapLayer {
  if (layer.kind !== 'cell' || !layer.gardens) return layer;
  return { ...layer, cells: { ...layer.cells }, ...(layer.after ? { after: { ...layer.after } } : {}) };
}

/** Whether a cell of a map is laid with the ground of a garden. */
export function isGardenGround(scene: MapScene, cell: number, grid: CellGrid): boolean {
  const { col, row } = cellColRow(grid, cell);
  return cellKey(col, row) in (gardenLayerOf(scene)?.cells ?? {});
}

/** Lays the ground of a garden, cell by cell, and the path trodden over it, where it has one; answers the layer it is laid on. */
export function layGardenFloor(
  scene: MapScene,
  floors: ReadonlyMap<number, FillStyle>,
  name: string,
  grid: CellGrid,
  path: SoftStroke | null = null
): CellLayer {
  const layer = gardenLayerFor(scene, name);
  for (const [cell, fill] of floors) {
    const { col, row } = cellColRow(grid, cell);
    setCell(layer, col, row, { ...fill });
  }
  if (path) layer.strokes = [...(layer.strokes ?? []), path];
  return layer;
}

/** The path trodden through a garden, by the group its things are of. */
function pathThrough(layer: CellLayer, group: string): SoftStroke | undefined {
  return layer.strokes?.find(({ id }) => id === group);
}

/** Takes the path of a garden off a layer, what was painted after it left as it lies. */
function liftPath(layer: CellLayer, group: string): void {
  const at = (layer.strokes ?? []).findIndex(({ id }) => id === group);
  if (at < 0) return;
  layer.strokes = layer.strokes!.filter((_, index) => index !== at);
  if (!layer.after) return;
  layer.after = Object.fromEntries(
    Object.entries(layer.after).map(([key, count]) => [key, count > at ? count - 1 : count])
  );
}

/**
 * Takes the ground of a garden up from cells of a map, and the path through the one its things are grouped as, for what
 * is under it to show again.
 */
export function liftGardenFloor(scene: MapScene, cells: Iterable<number>, grid: CellGrid, group: string): void {
  const layer = gardenLayerOf(scene);
  if (!layer) return;
  liftPath(layer, group);
  for (const cell of cells) {
    const { col, row } = cellColRow(grid, cell);
    eraseCell(layer, col, row);
  }
}

/** The gardens among the things of a map, each by the group its things are of. */
export function gardensAmong(things: readonly SceneThing[]): Map<string, GardenPlan> {
  const gardens = new Map<string, GardenPlan>();
  for (const { group } of things) {
    if (!group || gardens.has(group)) continue;
    const plan = gardenOf(group);
    if (plan) gardens.set(group, plan);
  }
  return gardens;
}

/** Whether a garden of a map lies as it was laid out, with nothing in it moved, changed, taken away or painted over by hand. */
export function isGardenAsLaid(scene: MapScene, group: string, laid: GardenLaid, grid: CellGrid): boolean {
  const layer = gardenLayerOf(scene);
  const isPaved = [...laid.floors].every(([cell, fill]) => {
    const { col, row } = cellColRow(grid, cell);
    const has = layer?.cells[cellKey(col, row)];
    return has !== undefined && isFillAlike(has, fill);
  });
  const own = (scene.things ?? []).filter((thing) => thing.group === group);
  return isPaved && standAlike(own, laid.things);
}

function isFillAlike(one: FillStyle, other: FillStyle): boolean {
  if (one.type === 'solid' || other.type === 'solid') return one === other;
  return one.textureId === other.textureId && one.rotation === other.rotation && one.scale === other.scale;
}

/** The cells the ground of a garden is laid on: all of its own, and those of the walls by it, but none another garden lies on. */
export function groundOfGarden(plan: GardenPlan, others: Iterable<GardenPlan>, grid: CellGrid): Set<number> {
  const own = cellsOfGarden(plan, grid);
  const round = [...own].flatMap((cell) => aroundCell(grid, cell)).filter((cell) => cell >= 0 && !own.has(cell));
  const rest = [...others];
  return new Set([...own, ...round.filter((cell) => !rest.some((other) => isInGarden(other, cell, grid)))]);
}

/** How far the cells of a board lie apart, across and down, in cells: rows of hexes, or columns, closer than they are wide. */
export function cellsApart({ type }: CellGrid): { readonly across: number; readonly down: number } {
  if (!isHexGrid(type)) return { across: 1, down: 1 };
  const closer = Math.sqrt(3) / 2;
  return isFlatTopGrid(type) ? { across: closer, down: 1 } : { across: 1, down: closer };
}

/**
 * The nearest number of cells something may be moved by for it to lie on them as it did: on hexes, whose rows lie by
 * turns half a cell on, an even one.
 */
export function wholeStep(step: number, { type }: CellGrid): number {
  return isHexGrid(type) ? 2 * Math.round(step / 2) : Math.round(step);
}

/**
 * Has the ground of the gardens of a map go along with what stands in them, now that a hand moved that from where it was
 * `before`: a garden moved comes to lie on whole cells, with its ground under it, and one taken away takes that along.
 */
export function haveGroundFollow(scene: MapScene, before: readonly SceneThing[], grid: CellGrid): void {
  const was = gardensAmong(before);
  if (was.size < 1) return;
  const now = new Map((scene.things ?? []).map((thing) => [thing.id, thing]));
  const apart = cellsApart(grid);
  for (const [group, plan] of was) {
    const own = before.filter((thing) => thing.group === group);
    const [first] = own.filter(({ id }) => now.has(id));
    const others = [...was].filter(([other]) => other !== group).map(([, other]) => other);
    if (!first) {
      liftGardenFloor(scene, groundOfGarden(plan, others, grid), grid, group);
      continue;
    }
    const stood = now.get(first.id)!;
    const [dx, dy] = [stood.x - first.x, stood.y - first.y];
    if (Math.hypot(dx, dy) < 1e-6 || stood.group !== group) continue;
    const [cols, rows] = [wholeStep(dx / apart.across, grid), wholeStep(dy / apart.down, grid)];
    const layer = gardenLayerOf(scene);
    const kept = new Map<number, FillStyle>();
    for (const cell of layer ? cellsOfGarden(plan, grid) : []) {
      const { col, row } = cellColRow(grid, cell);
      const fill = layer!.cells[cellKey(col, row)];
      const to = cellIndexOf(grid, col + cols, row + rows);
      if (fill && to >= 0) kept.set(to, fill);
    }
    const moved = gardenMovedTo(group, cols, rows);
    const path = layer && pathThrough(layer, group);
    const by = [cols * apart.across, rows * apart.down];
    const trodden = path && { ...path, id: moved, points: path.points.map((at, index) => at + by[index % 2]) };
    const off = { x: cols * apart.across - dx, y: rows * apart.down - dy };
    scene.things = (scene.things ?? []).map((thing) =>
      thing.group === group ? { ...thing, x: thing.x + off.x, y: thing.y + off.y, group: moved } : thing
    );
    liftGardenFloor(scene, groundOfGarden(plan, others, grid), grid, group);
    if (layer) layGardenFloor(scene, kept, layer.name, grid, trodden);
  }
}
