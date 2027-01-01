import { raisedCellsOf } from '@axe/domain/map-editor/raised-floor';
import { type Fitter, lampsOf } from '@axe/domain/map-editor/room-fitting';
import { layRoomFloor, raiseRoomFloor } from '@axe/domain/map-editor/room-floor';
import { wallOfStyle, wallsOver, withoutBuilt } from '@axe/domain/map-editor/room-making';
import { risesOfBorder } from '@axe/domain/map-editor/room-rise';
import { type RoomStyle, roomStyleOf } from '@axe/domain/map-editor/room-styles';
import { builtKindOf, builtOn, cellsUnderThing } from '@axe/domain/map-editor/rooms';
import {
  cellKey,
  createLayer,
  type FillStyle,
  type FunctionLayer,
  type MapLayer,
  type MapScene,
  parseCellKey,
} from '@axe/domain/map-editor/scene';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import type { SewerDug, SewerGround } from '@axe/domain/map-editor/sewer-making';
import { wallDressed } from '@axe/domain/map-editor/thing-look';
import { DUNGEON_ATMOSPHERES } from '@axe/domain/tabletop/dungeon/dungeon-atmosphere';
import { cellColRow, type CellGrid, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';

/** The sewers a dungeon is generated as, which one drawn by hand lies as high, runs as fast and is as foul as. */
const { walkway, channel, flowSpeed, look } = DUNGEON_ATMOSPHERES.sewer.waterways!;

/** What a sewer is walled, floored and lit as. */
export function sewerStyle(): RoomStyle {
  return roomStyleOf('sewer');
}

/** Whether a layer holds the water of sewers. */
function isSewerWater(layer: MapLayer): layer is FunctionLayer {
  return layer.kind === 'function' && layer.role === 'ambience' && layer.sewers === true;
}

/** The cells of a map laid with the water of sewers. */
function waterOn(scene: MapScene, grid: CellGrid): Set<number> {
  const cells = scene.layers.filter(isSewerWater).flatMap((layer) => Object.keys(layer.cells));
  return new Set(
    cells
      .map((key) => parseCellKey(key))
      .map(({ col, row }) => cellIndexOf(grid, col, row))
      .filter((cell) => cell >= 0)
  );
}

/** What a map has on it for a sewer to be dug by. */
export function sewerGroundOf(scene: MapScene, grid: CellGrid): SewerGround {
  const floor = new Set<number>();
  for (const layer of scene.layers) {
    if (layer.kind !== 'cell' || !layer.rooms) continue;
    for (const key of Object.keys(layer.cells)) {
      const { col, row } = parseCellKey(key);
      const cell = cellIndexOf(grid, col, row);
      if (cell >= 0) floor.add(cell);
    }
  }
  return { water: waterOn(scene, grid), floor, built: new Set(builtOn(scene.things ?? [], grid).keys()) };
}

/**
 * The things of a map with a stretch of sewer built: its walls, with a grate in each mouth its water runs out by, and
 * lanterns along them. What was built where it is dug is gone, and so is what a room there was fitted out with.
 */
export function sewerBuilt(
  things: readonly SceneThing[],
  dug: SewerDug,
  random: () => number,
  fitter: Fitter
): SceneThing[] {
  const { grid } = fitter;
  const style = sewerStyle();
  const open = new Set([...dug.water, ...dug.walk]);
  const before = builtOn(things, grid);
  const anew = [...dug.wall].filter((cell) => !before.has(cell));
  const taken = new Set([...open, ...anew]);
  const isGone = (thing: SceneThing) =>
    thing.fitting === true &&
    !thing.pinned &&
    !builtKindOf(thing) &&
    cellsUnderThing({ ...thing, width: 1, depth: 1 }, grid).some((cell) => taken.has(cell));
  const plain = wallOfStyle(style, fitter);
  const grated = { ...wallDressed(plain, 'grate'), name: fitter.nameOf('grate') };
  const built = [
    ...withoutBuilt(things, open, fitter).filter((thing) => !isGone(thing)),
    ...wallsOver(
      anew.filter((cell) => !dug.mouths.has(cell)),
      plain,
      fitter
    ),
    ...wallsOver([...dug.mouths], grated, fitter),
  ];
  const room = { cells: open, border: dug.wall };
  const standing = built.filter((thing) => !builtKindOf(thing));
  return [...built, ...lampsOf(room, builtOn(built, grid), dug.water, standing, style, plain.height, random, fitter)];
}

/** The layer the water of sewers that runs one way is laid on, made where there is none. */
function waterLayerFor(scene: MapScene, flow: number, name: string): FunctionLayer {
  const held = scene.layers.find(
    (layer): layer is FunctionLayer => isSewerWater(layer) && layer.spec.ambience.flowDirection === flow
  );
  if (held) return held;
  const made = createLayer('function', name) as FunctionLayer;
  const ambience = {
    ...made.spec.ambience,
    ...{ kind: 'water' as const, ...look, surfaceHeight: channel.surface, flowSpeed, flowDirection: flow },
  };
  const layer: FunctionLayer = { ...made, role: 'ambience', sewers: true, spec: { ...made.spec, ambience } };
  scene.layers.push(layer);
  return layer;
}

/** What the layers a sewer is laid on are called, where the map has none of them yet. */
export interface SewerNames {
  readonly floor: string;
  readonly water: string;
}

/**
 * Lays the ground of a stretch of sewer built on a map: its walkways over the board, the bed of its water lower, and the
 * water in that. A floor that is there already stays as it lies, but where the water runs.
 */
export function laySewerGround(
  scene: MapScene,
  dug: SewerDug,
  ground: SewerGround,
  names: SewerNames,
  grid: CellGrid
): void {
  const fill: FillStyle = { type: 'texture', textureId: sewerStyle().floor, scale: 1, rotation: 0 };
  const isLaid = (cell: number) => ground.floor.has(cell) && !ground.built.has(cell);
  layRoomFloor(scene, dug.water, fill, names.floor, grid, channel.bed);
  const walk = [...dug.walk].filter((cell) => !isLaid(cell));
  layRoomFloor(scene, walk, fill, names.floor, grid, walkway);
  const wall = [...dug.wall].filter((cell) => !ground.floor.has(cell));
  layRoomFloor(scene, wall, fill, names.floor, grid);
  const raised = raisedCellsOf(scene.layers, grid);
  raiseRoomFloor(scene, risesOfBorder(dug.wall, raised, builtOn(scene.things ?? [], grid), grid), grid);
  const layer = waterLayerFor(scene, dug.flow, names.water);
  for (const cell of dug.water) {
    if (ground.water.has(cell)) continue;
    const { col, row } = cellColRow(grid, cell);
    layer.cells[cellKey(col, row)] = true;
  }
}
