import {
  type CellLayer,
  createLayer,
  type FillStyle,
  type MapLayer,
  type MapScene,
} from '@axe/domain/map-editor/scene';
import { cellColRow, type CellGrid } from '@axe/domain/tabletop/fog/cell-grid';

/** What is laid on the floors of rooms, cell by cell, as it stood at a moment. */
export type RoomFloor = Readonly<Record<string, FillStyle>>;

function keyOf(grid: CellGrid, cell: number): string {
  const { col, row } = cellColRow(grid, cell);
  return `${col},${row}`;
}

/** The layer the floors of rooms are laid on, where the map has one that may be worked on. */
function roomFloorLayer({ layers }: MapScene): CellLayer | undefined {
  return layers.find(
    (layer): layer is CellLayer => layer.kind === 'cell' && layer.rooms === true && layer.visible && !layer.locked
  );
}

/** The layer to lay the floors of rooms on, made where there is none: over the ground of the map, and under what is drawn on it. */
function roomFloorLayerFor(scene: MapScene, name: string): CellLayer {
  const held = roomFloorLayer(scene);
  if (held) return held;
  const made: CellLayer = { ...(createLayer('cell', name) as CellLayer), rooms: true };
  const isGround = ({ kind, locked }: MapLayer) => kind === 'cell' || kind === 'relief' || (kind === 'image' && locked);
  const over = scene.layers.reduce((above, layer, at) => (isGround(layer) ? at + 1 : above), 0);
  scene.layers.splice(over, 0, made);
  return made;
}

/** Lays a floor over cells of the map, for rooms standing there. */
export function layRoomFloor(
  scene: MapScene,
  cells: Iterable<number>,
  fill: FillStyle,
  name: string,
  grid: CellGrid
): void {
  const layer = roomFloorLayerFor(scene, name);
  for (const cell of cells) layer.cells[keyOf(grid, cell)] = { ...fill };
}

/** Takes the floors of rooms up from cells of the map, for what is under them to show again. */
export function liftRoomFloor(scene: MapScene, cells: Iterable<number>, grid: CellGrid): void {
  const layer = roomFloorLayer(scene);
  if (layer) for (const cell of cells) delete layer.cells[keyOf(grid, cell)];
}

/** Whether a floor is laid on any of the cells given. */
export function hasRoomFloor(scene: MapScene, cells: Iterable<number>, grid: CellGrid): boolean {
  const layer = roomFloorLayer(scene);
  return layer !== undefined && [...cells].some((cell) => keyOf(grid, cell) in layer.cells);
}

/** The floors of rooms as they are now, to be told from as a room is moved about. */
export function roomFloorOf(scene: MapScene): RoomFloor {
  return { ...roomFloorLayer(scene)?.cells };
}

/** What of a floor goes along with a room, and where to. */
export interface FloorMove {
  readonly floor: ReadonlySet<number>;
  readonly keeps: ReadonlySet<number>;
  readonly to: (cell: number) => number;
}

/** Lays the floors of rooms as they were before, with those of one that is moved gone along with it. */
export function moveRoomFloor(scene: MapScene, before: RoomFloor, move: FloorMove | null, grid: CellGrid): void {
  const layer = roomFloorLayer(scene);
  if (!layer) return;
  layer.cells = { ...before };
  if (!move) return;
  for (const cell of move.floor) if (!move.keeps.has(cell)) delete layer.cells[keyOf(grid, cell)];
  for (const cell of move.floor) {
    const fill = before[keyOf(grid, cell)];
    if (fill) layer.cells[keyOf(grid, move.to(cell))] = fill;
  }
}
