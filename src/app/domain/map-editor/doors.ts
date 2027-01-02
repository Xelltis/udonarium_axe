import type { Builder } from '@axe/domain/map-editor/room-making';
import type { RoomStyle } from '@axe/domain/map-editor/room-styles';
import type { SceneThing, ThingLook } from '@axe/domain/map-editor/scene-things';
import { bundledNameOf, type ThingInHand } from '@axe/domain/map-editor/thing-catalogue';
import { type MapSpot, wholeTurn } from '@axe/domain/map-editor/thing-hands';
import type { DungeonPropId } from '@axe/domain/media/texture-catalog';
import {
  DOOR_KIND_STYLES,
  DOOR_KINDS,
  DOOR_MODELS,
  type DoorKind,
  doorModelTurn,
  DOORS_LEAFLESS,
  DOORS_SEEN_OVER,
  DOORS_THICK,
  GATES_TALL,
} from '@axe/domain/tabletop/dungeon/furnishing-models';
import { cellCenterOf, type CellGrid, cellIndexAt } from '@axe/domain/tabletop/fog/cell-grid';
import { DEFAULT_FUNCTION_SPEC } from '@axe/domain/tabletop/function-paint';
import { isFlatTopGrid, isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import { TerrainViewState } from '@axe/domain/tabletop/terrain';

/**
 * What hangs in a doorway: which door it is, how it opens, and whether it is drawn as that door rather than out of the
 * parts of the walls.
 */
export type DoorHung = Pick<RoomStyle, 'wall' | 'door' | 'doorStyle' | 'hangsOwnDoors'>;

/** How thick most doors are, in cells, as a generated dungeon's are. */
const DOOR_THICK = 0.25;
/** How tall a door off the shelf stands until it is hung in a wall, in cells, as it was made. */
const DOOR_TALL = 2;

const { placement: _placement, altitude: _altitude, storey: _storey, ...PLAIN } = DEFAULT_FUNCTION_SPEC.terrain;

/** A kind of door as it hangs in any wall, drawn as itself. */
export function doorOfKind(kind: DoorKind): DoorHung {
  return { wall: '', door: kind, doorStyle: DOOR_KIND_STYLES[kind], hangsOwnDoors: true };
}

/** The model a door is drawn as where it is drawn as itself, by name. */
export function doorModelOf(door: DungeonPropId): string {
  return DOOR_MODELS[door] ?? '';
}

/** The kind of door a look is drawn as; null for one drawn out of the parts of its walls, or as anything else. */
export function doorKindOf({ model }: Pick<ThingLook, 'model'>): DoorKind | null {
  const name = bundledNameOf(model);
  return DOOR_KINDS.find((kind) => DOOR_MODELS[kind] === name) ?? null;
}

/** How thick a door that looks so is, in cells. */
export function doorThickOf(look: Pick<ThingLook, 'model'>): number {
  const kind = doorKindOf(look);
  return (kind && DOORS_THICK[kind]) ?? DOOR_THICK;
}

/** How a door looks, shut and so tall, a wall running across the board from side to side beside it. */
export function doorLook(hung: DoorHung, name: string, height: number, face: string): ThingLook {
  const isLeafless = DOORS_LEAFLESS.includes(hung.door);
  const seenOver = isLeafless || DOORS_SEEN_OVER.includes(hung.door);
  return {
    ...PLAIN,
    name,
    height,
    mode: TerrainViewState.ALL,
    blocksSight: !seenOver,
    blocksLight: !seenOver,
    blocksClimb: true,
    ...(isLeafless ? { passage: 'open' as const } : {}),
    tiledTexture: true,
    locked: true,
    doorStyle: hung.doorStyle,
    images: { ...PLAIN.images, wall: face, floor: face },
    model: (hung.hangsOwnDoors ? DOOR_MODELS[hung.door] : undefined) ?? hung.wall,
  };
}

/** A kind of door as it is taken off the shelf, a gate as tall as the fence it is made for. */
export function doorInHand(kind: DoorKind, name: string, face: string): ThingInHand {
  const look = doorLook(doorOfKind(kind), name, GATES_TALL[kind] ?? DOOR_TALL, face);
  return { width: 1, depth: doorThickOf(look), turn: 0, lift: 0, look };
}

/** Which way the model of a door is turned within its block, drawn as itself in one made deep rather than wide. */
function modelTurnOf(look: ThingLook, isDeep: boolean): string {
  const turn = doorKindOf(look) ? doorModelTurn(isDeep ? 'x' : 'y', look.doorMirrored) : 0;
  return turn === 0 ? '' : `${turn}`;
}

/**
 * Whether a door across a wall running a way is made deep rather than turned, as those of a wall running down the board
 * read off a table are.
 */
function isMadeDeep(way: number, grid: CellGrid): boolean {
  return isHexGrid(grid.type) ? isFlatTopGrid(grid.type) : way === 90;
}

/** Which way a door faces, in degrees, whether it was made deep or turned. */
export function facingOf({ width, depth, turn }: Pick<SceneThing, 'width' | 'depth' | 'turn'>): number {
  return wholeTurn(depth > width ? turn + 90 : turn);
}

/**
 * A door across a wall that runs a way through a cell, in degrees: hung along it whichever way round is nearer to how it
 * faced before, for a leaf to go on opening to the side it opened to; one that faced no way yet as such doors are made.
 */
export function doorAcross(
  cell: number,
  way: number,
  look: ThingLook,
  { grid, newId }: Pick<Builder, 'grid' | 'newId'>,
  facing: number | null = null
): SceneThing {
  const middle = cellCenterOf(grid, cell);
  const isDeep = isMadeDeep(way, grid);
  const turn = isDeep ? wholeTurn(way - 90) % 180 : way;
  return {
    id: newId(),
    x: middle.x / grid.sizePx,
    y: middle.y / grid.sizePx,
    width: isDeep ? doorThickOf(look) : 1,
    depth: isDeep ? 1 : doorThickOf(look),
    turn: facing !== null && hungAcross(way, facing, grid).isRound ? wholeTurn(turn + 180) : turn,
    lift: 0,
    look: { ...look, modelTurn: modelTurnOf(look, isDeep) },
  };
}

/**
 * A door hung in place of another: the very thing it was, standing and looking as the new one does, for all else that
 * is of it to stay with it.
 */
export function inPlaceOf(was: SceneThing, { x, y, width, depth, turn, lift, look }: SceneThing): SceneThing {
  return { ...was, x, y, width, depth, turn, lift, look };
}

/** What was done with a door, which another hung in its place keeps. */
export function doneWith({ doorOpen, doorLocked, doorMirrored }: ThingLook): Partial<ThingLook> {
  return { doorOpen, doorLocked, doorMirrored };
}

/** A door with another in its place, standing as it stood and open or locked as it was. */
export function doorRehung(was: SceneThing, look: ThingLook): SceneThing {
  const { height, locked } = was.look;
  const now: ThingLook = { ...look, ...doneWith(was.look), height, locked };
  const isDeep = was.depth > was.width;
  const thick = doorThickOf(look);
  return {
    ...was,
    ...(isDeep ? { width: thick } : { depth: thick }),
    look: { ...now, modelTurn: modelTurnOf(now, isDeep) },
  };
}

/** A door hung the other way round, for its leaf to swing to the other side. */
export function doorTurnedRound(door: SceneThing): SceneThing {
  return { ...door, turn: wholeTurn(door.turn + 180) };
}

/** A door hinged at its other end, its model turned with it where it is drawn as itself. */
export function doorMirroredTo(door: SceneThing, doorMirrored: boolean): SceneThing {
  const look = { ...door.look, doorMirrored };
  return {
    ...door,
    look: doorKindOf(look) ? { ...look, modelTurn: modelTurnOf(look, door.depth > door.width) } : look,
  };
}

/**
 * How a door held turned so far would hang across a wall that runs a way: how far it is turned then, and whether that
 * is the other way round, which it is where that is nearer to how it is held.
 */
export function hungAcross(
  way: number,
  held: number,
  grid: CellGrid
): { readonly turn: number; readonly isRound: boolean } {
  const turn = isMadeDeep(way, grid) ? (wholeTurn(way - 90) % 180) + 90 : way;
  const off = wholeTurn(held - turn);
  const isRound = off > 90 && off < 270;
  return { turn: isRound ? wholeTurn(turn + 180) : wholeTurn(turn), isRound };
}

/** The cell under a point of the map, or -1 off the board. */
export function cellUnder({ x, y }: MapSpot, grid: CellGrid): number {
  return cellIndexAt(grid, x * grid.sizePx, y * grid.sizePx);
}
