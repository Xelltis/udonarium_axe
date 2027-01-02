import { type BuiltCells, builtOn, wallLinesIn } from '@axe/domain/map-editor/rooms';
import { cellKey, type CellLayer, type FillStyle, type MapLayer, type MapScene } from '@axe/domain/map-editor/scene';
import { bundledNameOf } from '@axe/domain/map-editor/thing-catalogue';
import type { MapSpot } from '@axe/domain/map-editor/thing-hands';
import type { TextureId } from '@axe/domain/media/texture-catalog';
import { cellsBySide, cellsLookedTo, OFF_BOARD, WITHIN_WALLS } from '@axe/domain/tabletop/cell-sides';
import { cellCenterOf, cellColRow, type CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import type { WallLines } from '@axe/domain/tabletop/wall-line';

/** What lies under one side of a cell of wall: which corners of the cell it is of, and the floor there. */
export interface WallFloor {
  readonly corners: readonly number[];
  /** Where in the cell the walls that part it meet, in cells, for one where that is not in its middle. */
  readonly meet?: MapSpot;
  /** What it is laid with; null for bare ground. */
  readonly fill: FillStyle | null;
  /** How far over the ground it is laid, on posts, in cells. */
  readonly rise: number;
  /** What it looks to: the floor of a room, what lies out of doors, or nothing, closed in by the walls themselves. */
  readonly looksTo: 'room' | 'outside' | 'within';
}

/**
 * What is laid out of doors along the walls of a model: boards as high as the floor within, before what opens onto
 * them, or a strip on the ground all round.
 */
interface OutOfDoors {
  readonly floor: TextureId;
  readonly isVeranda: boolean;
}

const OUT_OF_DOORS: Readonly<Record<string, OutOfDoors>> = {
  plaster_wall: { floor: 'veranda_boards', isVeranda: true },
  plaster_ruin_wall: { floor: 'rotten_planks', isVeranda: true },
  school_wall: { floor: 'concrete_floor', isVeranda: false },
  school_ruin_wall: { floor: 'concrete_floor', isVeranda: false },
};

function fillOf(textureId: TextureId): FillStyle {
  return { type: 'texture', textureId, scale: 1, rotation: 0 };
}

const LAID_OUT_OF_DOORS: ReadonlyMap<TextureId, FillStyle> = new Map(
  Object.values(OUT_OF_DOORS).map(({ floor }) => [floor, fillOf(floor)])
);

/** Whether a layer holds the floors of rooms. */
export function isOfRooms(layer: MapLayer): layer is CellLayer {
  return layer.kind === 'cell' && layer.rooms === true;
}

/** A map as far as its rooms go: what is laid in them and what they are built of. */
export type RoomedScene = Pick<MapScene, 'layers' | 'things'>;

/** What is built on the cells of a map, worked out once for the same things. */
export function builtOnScene({ things = [] }: Pick<MapScene, 'things'>, grid: CellGrid): BuiltCells {
  const key = `${grid.cols}|${grid.rows}|${grid.type}`;
  const before = builtBefore.get(things);
  if (before?.key === key) return before.built;
  const built = builtOn(things, grid);
  builtBefore.set(things, { key, built });
  return built;
}

const builtBefore = new WeakMap<object, { readonly key: string; readonly built: BuiltCells }>();

/** Whether the wall on a cell is one that slides open onto what lies out of doors, as paper doors do. */
function isOpened(cell: number, built: BuiltCells): boolean {
  return built.get(cell)?.thing.look.wallLook === 'window';
}

/**
 * Whether what is built on a cell opens onto what lies out of doors before one of its corners: all along it by its own
 * look, or by those beside it for a door; and for any other wall along the half that runs to one that does, as that
 * half wears the look of the other.
 */
function opensOutAt(cell: number, corner: number, built: BuiltCells, grid: CellGrid): boolean {
  const beside = cellsBySide(grid, cell);
  if (isOpened(cell, built)) return true;
  if (built.get(cell)!.kind !== 'wall') return beside.some((near) => isOpened(near, built));
  return [corner, (corner + beside.length - 1) % beside.length].some((side) => isOpened(beside[side], built));
}

/** The model of the walls a cell is of: its own, or for a door that of a wall it hangs in. */
export function wallModelAt(cell: number, built: BuiltCells, grid: CellGrid): string {
  const { kind, thing } = built.get(cell)!;
  if (kind === 'wall') return bundledNameOf(thing.look.model);
  const wall = cellsBySide(grid, cell).find((near) => built.get(near)?.kind === 'wall');
  return wall === undefined ? '' : bundledNameOf(built.get(wall)!.thing.look.model);
}

/** Where the walls of a cell meet, told in cells, for one where that is not in its middle; nothing for any other. */
export function meetingIn(cell: number, lines: WallLines, grid: CellGrid): Pick<WallFloor, 'meet'> {
  const [at, middle] = [lines.middleOf(cell), cellCenterOf(grid, cell)];
  if (at.x === middle.x && at.y === middle.y) return {};
  return { meet: { x: at.x / grid.sizePx, y: at.y / grid.sizePx } };
}

/**
 * The floors under what is built on the cells of a map: the walls run down the middle of their cells, and each side of
 * one lies as the floor it looks to does, so that a floor runs right up to its walls and never out past them. Out of
 * doors there is bare ground, but where the walls have something laid along them. Cells by no floor of a room are left out.
 */
export function floorsUnderWalls(scene: RoomedScene, grid: CellGrid): Map<number, readonly WallFloor[]> {
  const under = new Map<number, readonly WallFloor[]>();
  const layer = scene.layers.find(isOfRooms);
  if (!layer || !scene.things?.length) return under;
  const built = builtOnScene(scene, grid);
  const lines = wallLinesIn(built, grid);
  const keyOf = (cell: number) => {
    const { col, row } = cellColRow(grid, cell);
    return cellKey(col, row);
  };
  for (const cell of built.keys()) {
    const looks = cellsLookedTo(cell, lines, grid);
    const sides = looks.map((look): Omit<WallFloor, 'corners' | 'meet'> => {
      if (look === WITHIN_WALLS) return { fill: layer.cells[keyOf(cell)] ?? null, rise: 0, looksTo: 'within' };
      const key = look === OFF_BOARD ? '' : keyOf(look);
      const fill = layer.cells[key] ?? null;
      return { fill, rise: layer.raised?.[key] ?? 0, looksTo: fill ? 'room' : 'outside' };
    });
    if (!sides.some(({ looksTo }) => looksTo === 'room')) continue;
    const highest = Math.max(...sides.map(({ rise }) => rise));
    const laid = OUT_OF_DOORS[wallModelAt(cell, built, grid)] as OutOfDoors | undefined;
    const hasLaid = (corner: number) => !laid?.isVeranda || (highest > 0 && opensOutAt(cell, corner, built, grid));
    const told = sides.map((side, corner) => {
      if (side.looksTo === 'within') return { ...side, rise: highest };
      if (side.looksTo === 'room' || !laid || !hasLaid(corner)) return side;
      return { ...side, fill: LAID_OUT_OF_DOORS.get(laid.floor)!, rise: laid.isVeranda ? highest : 0 };
    });
    const alike = new Map<string, number[]>();
    told.forEach(({ fill, rise, looksTo }, corner) => {
      const key = JSON.stringify([fill, rise, looksTo]);
      alike.set(key, [...(alike.get(key) ?? []), corner]);
    });
    under.set(
      cell,
      [...alike.values()].map((corners) => ({ ...told[corners[0]], corners, ...meetingIn(cell, lines, grid) }))
    );
  }
  return under;
}

/** The walls built up from the ground whatever floors lie to either side of them, as those of logs are. */
const BUILT_UP_FROM_GROUND: ReadonlySet<string> = new Set(['izba_wall']);

/**
 * How what is built on a cell stands: how far over the ground its foot is, and the lowest and the highest of the floors
 * under it.
 */
export interface Footing {
  readonly foot: number;
  readonly lowest: number;
  readonly highest: number;
}

/** On the ground, with nothing raised beside it. */
export const ON_GROUND: Footing = { foot: 0, lowest: 0, highest: 0 };

/**
 * How what is built on the cells of a map stands: an outer wall reaches down to the ground past the edge of the floor
 * within, one between two rooms stands on the edge of the higher floor but for those built up from the ground, and so does
 * any door, for whoever comes in by it to be on that floor. Those with nothing raised beside them are left out.
 */
export function footingsOf(scene: RoomedScene, grid: CellGrid): Map<number, Footing> {
  const footings = new Map<number, Footing>();
  if (!scene.layers.some((layer) => isOfRooms(layer) && layer.raised)) return footings;
  const built = builtOnScene(scene, grid);
  for (const [cell, floors] of floorsUnderWalls(scene, grid)) {
    const rises = floors.map(({ rise }) => rise);
    const [lowest, highest] = [Math.min(...rises), Math.max(...rises)];
    if (highest === 0) continue;
    const isDoor = built.get(cell)!.kind === 'door';
    const isBuiltUp = BUILT_UP_FROM_GROUND.has(wallModelAt(cell, built, grid));
    const reachesDown =
      !isDoor &&
      floors.some(({ looksTo, rise }) => rise === 0 && (isBuiltUp ? looksTo !== 'within' : looksTo === 'outside'));
    footings.set(cell, { foot: reachesDown ? lowest : highest, lowest, highest });
  }
  return footings;
}
