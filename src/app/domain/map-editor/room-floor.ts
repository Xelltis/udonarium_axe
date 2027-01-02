import { pointToCell } from '@axe/domain/map-editor/grid-cells';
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
import { cellCenterOf, cellColRow, type CellGrid, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';

/** What is laid on the floors of rooms, as it stood at a moment. */
export type RoomFloor = Readonly<Pick<CellLayer, 'cells' | 'strokes' | 'after' | 'raised'>>;

function keyOf(grid: CellGrid, cell: number): string {
  const { col, row } = cellColRow(grid, cell);
  return cellKey(col, row);
}

/** The layer the floors of rooms are laid on, where the map has one that may be worked on. */
function roomFloorLayer({ layers }: MapScene): CellLayer | undefined {
  return layers.find(
    (layer): layer is CellLayer => layer.kind === 'cell' && layer.rooms === true && layer.visible && !layer.locked
  );
}

/**
 * The layer to lay the floors of rooms on, made where there is none: over the ground of the map, and under what is
 * drawn on it.
 */
function roomFloorLayerFor(scene: MapScene, name: string): CellLayer {
  const held = roomFloorLayer(scene);
  if (held) return held;
  const made: CellLayer = { ...(createLayer('cell', name) as CellLayer), rooms: true };
  const isGround = ({ kind, locked }: MapLayer) => kind === 'cell' || kind === 'relief' || (kind === 'image' && locked);
  const over = scene.layers.reduce((above, layer, at) => (isGround(layer) ? at + 1 : above), 0);
  scene.layers.splice(over, 0, made);
  return made;
}

/** Has the floor of a cell lie so far over the ground, on posts, or on it for nought. */
function setRise(layer: CellLayer, key: string, rise: number): void {
  if (rise > 0) (layer.raised ??= {})[key] = rise;
  else if (layer.raised) delete layer.raised[key];
  if (layer.raised && Object.keys(layer.raised).length < 1) delete layer.raised;
}

/**
 * Has the floors of rooms over cells of the map lie as far over the ground as told, a cell at a time, whatever they are
 * laid with.
 */
export function raiseRoomFloor(scene: MapScene, rises: ReadonlyMap<number, number>, grid: CellGrid): void {
  const layer = roomFloorLayer(scene);
  if (!layer) return;
  for (const [cell, rise] of rises) setRise(layer, keyOf(grid, cell), rise);
}

/**
 * Lays a floor over cells of the map, for rooms standing there, so far over the ground, on posts, or on it; answers the
 * layer it is laid on.
 */
export function layRoomFloor(
  scene: MapScene,
  cells: Iterable<number>,
  fill: FillStyle,
  name: string,
  grid: CellGrid,
  rise = 0
): CellLayer {
  const layer = roomFloorLayerFor(scene, name);
  for (const cell of cells) {
    const { col, row } = cellColRow(grid, cell);
    setCell(layer, col, row, { ...fill });
    setRise(layer, cellKey(col, row), rise);
  }
  // The table the map is put out on is to lie flat again once such a floor is gone.
  if (rise > 0) scene.paintedRelief = true;
  return layer;
}

/** Takes the floors of rooms up from cells of the map, for what is under them to show again. */
export function liftRoomFloor(scene: MapScene, cells: Iterable<number>, grid: CellGrid): void {
  const layer = roomFloorLayer(scene);
  if (!layer) return;
  for (const cell of cells) {
    const { col, row } = cellColRow(grid, cell);
    eraseCell(layer, col, row);
    setRise(layer, cellKey(col, row), 0);
  }
}

/** Whether a floor is laid on any of the cells given. */
export function hasRoomFloor(scene: MapScene, cells: Iterable<number>, grid: CellGrid): boolean {
  const layer = roomFloorLayer(scene);
  return layer !== undefined && [...cells].some((cell) => keyOf(grid, cell) in layer.cells);
}

/** The floors of rooms as they are now, to be told from as a room is moved about. */
export function roomFloorOf(scene: MapScene): RoomFloor {
  const { cells, strokes, after, raised } = roomFloorLayer(scene) ?? { cells: {} };
  return {
    cells: { ...cells },
    ...(strokes ? { strokes } : {}),
    ...(after ? { after: { ...after } } : {}),
    ...(raised ? { raised: { ...raised } } : {}),
  };
}

/** What of a floor goes along with a room, and where to. */
export interface FloorMove {
  readonly floor: ReadonlySet<number>;
  readonly keeps: ReadonlySet<number>;
  readonly to: (cell: number) => number;
}

/** A stroke painted wholly within a room that is moved, gone along with it; any other as it is. */
function strokeMoved(stroke: SoftStroke, { floor, to }: FloorMove, grid: CellGrid): SoftStroke {
  const { points } = stroke;
  const { sizePx, type } = grid;
  const [at] = floor;
  if (points.length < 2 || at === undefined) return stroke;
  for (let i = 0; i + 1 < points.length; i += 2) {
    const { col, row } = pointToCell(type, points[i] * sizePx, points[i + 1] * sizePx, sizePx);
    if (!floor.has(cellIndexOf(grid, col, row))) return stroke;
  }
  const [from, there] = [cellCenterOf(grid, at), cellCenterOf(grid, to(at))];
  const by = [(there.x - from.x) / sizePx, (there.y - from.y) / sizePx];
  return { ...stroke, id: `${stroke.id}@${to(at)}`, points: points.map((value, i) => value + by[i % 2]) };
}

/** Lays the floors of rooms as they were before, with those of one that is moved gone along with it. */
export function moveRoomFloor(scene: MapScene, before: RoomFloor, move: FloorMove | null, grid: CellGrid): void {
  const layer = roomFloorLayer(scene);
  if (!layer) return;
  layer.cells = { ...before.cells };
  const after = { ...before.after };
  const raised = { ...before.raised };
  if (before.strokes) layer.strokes = before.strokes;
  if (move) {
    for (const cell of move.floor) {
      if (move.keeps.has(cell)) continue;
      delete layer.cells[keyOf(grid, cell)];
      delete after[keyOf(grid, cell)];
      delete raised[keyOf(grid, cell)];
    }
    for (const cell of move.floor) {
      const [from, to] = [keyOf(grid, cell), keyOf(grid, move.to(cell))];
      const fill = before.cells[from];
      if (!fill) continue;
      layer.cells[to] = fill;
      const order = before.after?.[from];
      if (order) after[to] = order;
      else delete after[to];
      const rise = before.raised?.[from];
      if (rise) raised[to] = rise;
      else delete raised[to];
    }
    if (before.strokes) layer.strokes = before.strokes.map((stroke) => strokeMoved(stroke, move, grid));
  }
  if (Object.keys(after).length > 0) layer.after = after;
  else delete layer.after;
  if (Object.keys(raised).length > 0) layer.raised = raised;
  else delete layer.raised;
}
