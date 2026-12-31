import { type RoomStyle, styleOfWall } from '@axe/domain/map-editor/room-styles';
import {
  type BuiltCells,
  builtKindOf,
  builtOn,
  type CellBox,
  cellsOfBox,
  cellsUnderThing,
  type MapRoom,
  sharedBorder,
  wayThrough,
} from '@axe/domain/map-editor/rooms';
import type { SceneThing, ThingLook } from '@axe/domain/map-editor/scene-things';
import { bundledNameOf } from '@axe/domain/map-editor/thing-catalogue';
import { wallDressed } from '@axe/domain/map-editor/thing-look';
import type { DungeonPropId, WallTextureId } from '@axe/domain/media/texture-catalog';
import { DOOR_MODELS } from '@axe/domain/tabletop/dungeon/furnishing-models';
import { mergeMaskToRects } from '@axe/domain/tabletop/dungeon/rect-merge';
import { cellCenterOf, cellColRow, type CellGrid, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { DEFAULT_FUNCTION_SPEC } from '@axe/domain/tabletop/function-paint';
import { isFlatTopGrid, isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import { TerrainViewState } from '@axe/domain/tabletop/terrain';
import { type WallLook, wallLookOf } from '@axe/domain/tabletop/wall-look';

/** What a cell of wall may be made: plain, seen through one way or another, a way through, or nothing at all. */
export const OPENINGS = ['wall', 'window', 'grate', 'ruin', 'door', 'arch', 'gap'] as const;

export type Opening = (typeof OPENINGS)[number];

/** What building needs of whoever asks for it. */
export interface Builder {
  readonly grid: CellGrid;
  readonly newId: () => string;
  /** What a part of a wall is called in the reader's language. */
  readonly nameOf: (part: 'wall' | 'door' | WallLook) => string;
  /** The identifier the room holds a picture bundled with the app under, for the faces of what is built. */
  readonly pictures: {
    wall(texture: WallTextureId): { readonly side: string; readonly top: string };
    door(prop: DungeonPropId): string;
  };
}

/** The most cells one stretch of wall is built over, as a generated dungeon's are. */
const LONGEST_STRETCH = 12;
/** How thick a door is, in cells, as a generated dungeon's are. */
const DOOR_THICK = 0.25;
/** How high over the floor the foot of an arch hangs, and how tall it stands at least, in cells. */
const ARCH_FOOT = 1.1;
const LEAST_ARCH = 0.5;

const { placement: _placement, altitude: _altitude, storey: _storey, ...PLAIN } = DEFAULT_FUNCTION_SPEC.terrain;

/** What a plain stretch of wall of a style is. */
export function wallOfStyle(style: RoomStyle, builder: Builder, height = style.height): ThingLook {
  const { side, top } = builder.pictures.wall(style.face);
  return {
    ...PLAIN,
    name: builder.nameOf('wall'),
    height,
    mode: TerrainViewState.ALL,
    blocksSight: true,
    blocksLight: true,
    blocksClimb: true,
    tiledTexture: true,
    locked: true,
    images: { ...PLAIN.images, wall: side, floor: top },
    model: style.wall,
  };
}

function thingOver(cells: CellBox, look: ThingLook, { grid, newId }: Builder): SceneThing {
  if (isHexGrid(grid.type)) {
    const middle = cellCenterOf(grid, cellIndexOf(grid, cells.col, cells.row));
    const [x, y] = [middle.x / grid.sizePx, middle.y / grid.sizePx];
    return { id: newId(), x, y, width: 1, depth: 1, turn: 0, lift: 0, look };
  }
  const { col, row, width, height } = cells;
  return { id: newId(), x: col + width / 2, y: row + height / 2, width, depth: height, turn: 0, lift: 0, look };
}

/** Stretches of wall over cells, as few as cover them; one to a cell on hexes, which do not gather into rectangles. */
export function wallsOver(cells: Iterable<number>, look: ThingLook, builder: Builder): SceneThing[] {
  const { grid } = builder;
  const mask = new Uint8Array(grid.cols * grid.rows);
  for (const cell of cells) mask[cell] = 1;
  const span = isHexGrid(grid.type) ? 1 : LONGEST_STRETCH;
  return mergeMaskToRects(mask, grid.cols, grid.rows, span).map(({ x, y, w, h }) =>
    thingOver({ col: x, row: y, width: w, height: h }, look, builder)
  );
}

/** What stays a wall's own as it is cut into others or built anew: how high its foot is, and whether it is held in place. */
function keptOf({ lift, pinned }: SceneThing): Pick<SceneThing, 'lift' | 'pinned'> {
  return { lift, ...(pinned ? { pinned } : {}) };
}

/**
 * The things of a map with nothing built on the cells given: a wall reaching past them is cut into what is left of it,
 * and a door or an arch standing on any of them is gone whole. What is held in place stays, `evenPinned` aside.
 */
export function withoutBuilt(
  things: readonly SceneThing[],
  cells: ReadonlySet<number>,
  builder: Builder,
  evenPinned = false
): SceneThing[] {
  if (cells.size < 1) return [...things];
  return things.flatMap((thing) => {
    const kind = builtKindOf(thing);
    if (!kind || (thing.pinned && !evenPinned)) return [thing];
    const under = cellsUnderThing(thing, builder.grid);
    const left = under.filter((cell) => !cells.has(cell));
    if (left.length === under.length) return [thing];
    if (kind !== 'wall' || left.length < 1) return [];
    return wallsOver(left, thing.look, builder).map((part) => ({ ...part, ...keptOf(thing) }));
  });
}

/** Builds a room over a rectangle of cells, its walls round the edge of it: on what is built there already they lean, and what stood inside is cleared of walls. */
export function roomBuilt(
  things: readonly SceneThing[],
  box: CellBox,
  style: RoomStyle,
  height: number,
  builder: Builder
): SceneThing[] {
  const { edge, inside } = cellsOfBox(box, builder.grid);
  const cleared = withoutBuilt(things, new Set(inside), builder);
  const built = builtOn(cleared, builder.grid);
  const open = edge.filter((cell) => !built.has(cell));
  return [...cleared, ...wallsOver(open, wallOfStyle(style, builder, height), builder)];
}

/** A door across a wall that runs a way through a cell, hung as those of the style of its walls are. */
function doorAt(cell: number, way: number, style: RoomStyle, height: number, builder: Builder): SceneThing {
  const { grid } = builder;
  const middle = cellCenterOf(grid, cell);
  const face = builder.pictures.door(style.door);
  // A wall running down the board has its door made deep rather than turned, as those read off a table are.
  const isDeep = isHexGrid(grid.type) ? isFlatTopGrid(grid.type) : way === 90;
  const own = style.hangsOwnDoors ? DOOR_MODELS[style.door] : undefined;
  const look: ThingLook = {
    ...PLAIN,
    name: builder.nameOf('door'),
    height,
    mode: TerrainViewState.ALL,
    blocksSight: style.door !== 'door_saloon',
    blocksLight: style.door !== 'door_saloon',
    blocksClimb: true,
    tiledTexture: true,
    locked: true,
    doorStyle: style.doorStyle,
    images: { ...PLAIN.images, wall: face, floor: face },
    model: own ?? style.wall,
    ...(own && isDeep ? { modelTurn: '90' } : {}),
  };
  return {
    id: builder.newId(),
    x: middle.x / grid.sizePx,
    y: middle.y / grid.sizePx,
    width: isDeep ? DOOR_THICK : 1,
    depth: isDeep ? 1 : DOOR_THICK,
    turn: isDeep ? (((way - 90) % 180) + 180) % 180 : way,
    lift: 0,
    look,
  };
}

/** A wide arch over a gap in a wall that runs a way through a cell, walked under. */
function archAt(cell: number, way: number, wall: ThingLook, builder: Builder): SceneThing {
  const { col, row } = cellColRow(builder.grid, cell);
  const look: ThingLook = {
    ...wall,
    name: builder.nameOf('arch'),
    height: Math.max(LEAST_ARCH, wall.height - ARCH_FOOT),
    mode: TerrainViewState.FLOOR,
    blocksSight: false,
    blocksLight: false,
    blocksClimb: false,
    wallLook: 'arch',
    modelTurn: way === 0 ? '' : `${way}`,
  };
  return { ...thingOver({ col, row, width: 1, height: 1 }, look, builder), lift: ARCH_FOOT };
}

/** The openings a wall of a model may be given: every one for the parts of a kit, and a way through for any other. */
export function openingsOf(model: string): readonly Opening[] {
  return styleOfWall(bundledNameOf(model))?.wall.startsWith('wall_') ? OPENINGS : ['wall', 'door', 'gap'];
}

/** What a cell something is built on is just now, as one of the openings; null for bare ground. */
export function openingAt(built: BuiltCells, cell: number): Opening | null {
  const held = built.get(cell);
  if (!held) return null;
  if (held.kind !== 'wall') return held.kind;
  const look = wallLookOf(held.thing.look.wallLook);
  return look === 'window' || look === 'grate' || look === 'ruin' ? look : 'wall';
}

/** The plain wall a door or an arch stands in, told by the walls beside it; the door itself says how tall it is. */
function wallBeside(built: BuiltCells, room: Iterable<number>): ThingLook | null {
  for (const cell of room) {
    const held = built.get(cell);
    if (held?.kind === 'wall') return held.thing.look;
  }
  return null;
}

/**
 * The things of a map with a cell of wall made something else: cut out of the stretch it is of, and built again as what
 * is asked for. `beside` are the cells its wall goes on over, by which what stood in a doorway is made wall again.
 */
export function openedAt(
  things: readonly SceneThing[],
  cell: number,
  opening: Opening,
  beside: readonly number[],
  builder: Builder
): SceneThing[] {
  const built = builtOn(things, builder.grid);
  const held = built.get(cell);
  if (!held) return [...things];
  const near = wallBeside(built, held.kind === 'wall' ? [cell] : beside);
  const rest = withoutBuilt(things, new Set([cell]), builder, true);
  if (opening === 'gap') return rest;
  const style = styleOfWall(bundledNameOf(near?.model ?? held.thing.look.model));
  const plain: ThingLook | null = near
    ? { ...wallDressed(near, ''), name: builder.nameOf('wall') }
    : style && wallOfStyle(style, builder);
  if (!plain) return [...things];
  const way = wayThrough(built, builder.grid, cell);
  const make = (): SceneThing => {
    if (opening === 'door') return doorAt(cell, way, style ?? DOORS_OF_ANY, plain.height, builder);
    if (opening === 'arch') return archAt(cell, way, plain, builder);
    const look = opening === 'wall' ? plain : { ...wallDressed(plain, opening), name: builder.nameOf(opening) };
    return wallsOver([cell], look, builder)[0];
  };
  return [...rest, { ...make(), ...(held.thing.pinned ? { pinned: true as const } : {}) }];
}

/** How a door is hung in a wall of no style, as one of plain blocks is. */
const DOORS_OF_ANY = {
  ...{ wall: '', door: 'door_wood', doorStyle: 'swing', hangsOwnDoors: true, height: 2 },
} as RoomStyle;

/** The things of a map with all that closes a room off built again in another style, its windows and its ways through where they were. */
export function roomRestyled(
  things: readonly SceneThing[],
  room: MapRoom,
  style: RoomStyle,
  height: number,
  builder: Builder
): SceneThing[] {
  const { grid } = builder;
  const built = builtOn(things, grid);
  const plain = wallOfStyle(style, builder, height);
  const stays = (cell: number) => built.get(cell)!.thing.pinned === true;
  const cells = [...room.border].filter((cell) => !stays(cell));
  const byLook = new Map<WallLook | '', number[]>();
  const hung: SceneThing[] = [];
  const mayDress = style.wall.startsWith('wall_');
  for (const cell of cells) {
    const { kind, thing } = built.get(cell)!;
    const way = wayThrough(built, grid, cell);
    if (kind === 'door') {
      const { doorOpen, doorLocked, doorMirrored } = thing.look;
      const door = doorAt(cell, way, style, height, builder);
      hung.push({ ...door, look: { ...door.look, doorOpen, doorLocked, doorMirrored } });
    } else if (kind === 'arch' && mayDress) hung.push(archAt(cell, way, plain, builder));
    else if (kind === 'wall') {
      const look = mayDress ? wallLookOf(thing.look.wallLook) : '';
      byLook.set(look, [...(byLook.get(look) ?? []), cell]);
    }
  }
  const walls = [...byLook].flatMap(([look, over]) =>
    wallsOver(over, look ? { ...wallDressed(plain, look), name: builder.nameOf(look) } : plain, builder)
  );
  return [...withoutBuilt(things, new Set(cells), builder), ...walls, ...hung];
}

/** The things standing on the floor of a room, what it is built of aside. */
export function thingsInRoom(things: readonly SceneThing[], room: MapRoom, grid: CellGrid): SceneThing[] {
  return things.filter((thing) => {
    if (builtKindOf(thing)) return false;
    const [cell] = cellsUnderThing({ ...thing, width: 1, depth: 1, x: thing.x, y: thing.y, turn: 0 }, grid);
    return cell !== undefined && (room.cells.has(cell) || room.border.has(cell));
  });
}

/** Where a room moved by so many cells comes to, and what of the map it takes along or leaves. */
export interface RoomMove {
  readonly things: SceneThing[];
  /** The cells whose floor goes along, and which of them keep theirs all the same, for another room to stand on. */
  readonly floor: ReadonlySet<number>;
  readonly keeps: ReadonlySet<number>;
  /** The cell each cell of the room comes to. */
  readonly to: (cell: number) => number;
}

/** The nearest number of cells a room may be moved by: on hexes, whose rows or columns lie by turns half a cell on, an even number across them. */
export function roomStep(grid: CellGrid, cols: number, rows: number): { cols: number; rows: number } {
  if (!isHexGrid(grid.type)) return { cols, rows };
  const even = (by: number) => Math.round(by / 2) * 2;
  return isFlatTopGrid(grid.type) ? { cols: even(cols), rows } : { cols, rows: even(rows) };
}

/**
 * Moves a room by so many cells with all that stands in it. A wall it shares with another room stays there for that
 * one and goes along as well; where it comes to, it leans on what is built there, and clears its floor of walls.
 * Null where any of it would come off the board, or it does not go anywhere.
 */
export function roomMoved(
  things: readonly SceneThing[],
  room: MapRoom,
  cols: number,
  rows: number,
  builder: Builder
): RoomMove | null {
  const { grid } = builder;
  if (cols === 0 && rows === 0) return null;
  const to = (cell: number) => {
    const { col, row } = cellColRow(grid, cell);
    return cellIndexOf(grid, col + cols, row + rows);
  };
  const all = [...room.cells, ...room.border];
  if (all.some((cell) => to(cell) < 0)) return null;
  const built = builtOn(things, grid);
  const shared = sharedBorder(room, built, grid);
  const own = new Set([...room.border].filter((cell) => !shared.has(cell)));

  const contents = new Set(thingsInRoom(things, room, grid));
  const at = (cell: number) => cellCenterOf(grid, cell);
  const [from] = room.cells;
  const step = { x: (at(to(from)).x - at(from).x) / grid.sizePx, y: (at(to(from)).y - at(from).y) / grid.sizePx };
  const shifted = (thing: SceneThing): SceneThing => ({ ...thing, x: thing.x + step.x, y: thing.y + step.y });

  // What closes the room off, cell by cell: whole where all of a thing goes along, and cut to those cells otherwise.
  const border = [...new Set([...room.border].map((cell) => built.get(cell)!.thing))].flatMap((thing) => {
    const under = cellsUnderThing(thing, grid);
    if (under.every((cell) => own.has(cell))) return [shifted(thing)];
    const parts = under.filter((cell) => room.border.has(cell));
    if (builtKindOf(thing) !== 'wall') return [shifted({ ...thing, id: builder.newId() })];
    return wallsOver(parts, thing.look, builder).map((part) => shifted({ ...part, ...keptOf(thing) }));
  });

  const stays = withoutBuilt(
    things.filter((thing) => !contents.has(thing)),
    own,
    builder,
    true
  );
  const cleared = withoutBuilt(stays, new Set([...room.cells].map(to)), builder);
  const there = builtOn(cleared, grid);
  const landed = border.flatMap((thing) => {
    const under = cellsUnderThing(thing, grid);
    const free = under.filter((cell) => !there.has(cell));
    if (free.length === under.length) return [thing];
    return builtKindOf(thing) === 'wall' ? wallsOver(free, thing.look, builder) : [];
  });
  return {
    things: [...cleared, ...landed, ...[...contents].map(shifted)],
    floor: new Set(all),
    keeps: shared,
    to,
  };
}

/** The things of a map without a room: what closes it off alone, and all that stands in it that is not held in place. */
export function roomRemoved(
  things: readonly SceneThing[],
  room: MapRoom,
  builder: Builder
): { things: SceneThing[]; floor: ReadonlySet<number> } {
  const built = builtOn(things, builder.grid);
  const shared = sharedBorder(room, built, builder.grid);
  const own = new Set([...room.border].filter((cell) => !shared.has(cell)));
  const inside = new Set(thingsInRoom(things, room, builder.grid).filter(({ pinned }) => !pinned));
  const rest = withoutBuilt(
    things.filter((thing) => !inside.has(thing)),
    own,
    builder
  );
  return { things: rest, floor: new Set([...room.cells, ...own]) };
}
