import {
  doneWith,
  doorAcross,
  type DoorHung,
  doorKindOf,
  doorLook,
  doorModelOf,
  doorOfKind,
  doorRehung,
  facingOf,
  hungAcross,
  inPlaceOf,
} from '@axe/domain/map-editor/doors';
import { isStepsTo } from '@axe/domain/map-editor/doorsteps';
import { type RoomStyle, styleOfWall } from '@axe/domain/map-editor/room-styles';
import {
  aroundCell,
  type BuiltCells,
  builtKindOf,
  builtOn,
  type CellBox,
  cellsOfBox,
  cellsUnderThing,
  groundUnder,
  type MapRoom,
  nearestCell,
  roomAt,
  sharedBorder,
  wallLinesIn,
  wayThrough,
} from '@axe/domain/map-editor/rooms';
import type { SceneThing, ThingLook } from '@axe/domain/map-editor/scene-things';
import { bundledNameOf, type ThingInHand } from '@axe/domain/map-editor/thing-catalogue';
import { mayWear, wallDressed } from '@axe/domain/map-editor/thing-look';
import type { DungeonPropId, WallTextureId } from '@axe/domain/media/texture-catalog';
import { besideCell } from '@axe/domain/tabletop/cell-sides';
import type { DoorKind } from '@axe/domain/tabletop/dungeon/furnishing-models';
import { mergeMaskToRects } from '@axe/domain/tabletop/dungeon/rect-merge';
import { cellCenterOf, cellColRow, type CellGrid, cellIndexAt, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { DEFAULT_FUNCTION_SPEC } from '@axe/domain/tabletop/function-paint';
import { isFlatTopGrid, isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import { TerrainViewState } from '@axe/domain/tabletop/terrain';
import { isFrontDoorOf, type WallLook, wallLookOf } from '@axe/domain/tabletop/wall-look';

/** What a cell of wall may be made: plain, seen through one way or another, a way through, or nothing at all. */
export const OPENINGS = [
  ...(['wall', 'window', 'stall', 'shut', 'port', 'panel', 'grate', 'ruin', 'door', 'arch', 'gap'] as const),
] as const;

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
  /**
   * Whether a cell of wall lies between a floor on posts and one of earth, come through as from out of doors; none does
   * where it is not told.
   */
  readonly isStepped?: (cell: number) => boolean;
  /** Whether a cell is of the ground of a garden, which a room beside it looks out on; none is where it is not told. */
  readonly isGarden?: (cell: number) => boolean;
}

/** The most cells one stretch of wall is built over, as a generated dungeon's are. */
const LONGEST_STRETCH = 12;
/** How high over the floor the foot of an arch hangs, and how tall it stands at least, in cells. */
const ARCH_FOOT = 1.1;
const LEAST_ARCH = 0.5;

const { placement: _placement, altitude: _altitude, storey: _storey, ...PLAIN } = DEFAULT_FUNCTION_SPEC.terrain;

/** What setting anything on a map needs to know. */
type Placing = Pick<Builder, 'grid' | 'newId'>;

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

function thingOver(cells: CellBox, look: ThingLook, { grid, newId }: Placing): SceneThing {
  if (isHexGrid(grid.type)) {
    const middle = cellCenterOf(grid, cellIndexOf(grid, cells.col, cells.row));
    const [x, y] = [middle.x / grid.sizePx, middle.y / grid.sizePx];
    return { id: newId(), x, y, width: 1, depth: 1, turn: 0, lift: 0, look };
  }
  const { col, row, width, height } = cells;
  return { id: newId(), x: col + width / 2, y: row + height / 2, width, depth: height, turn: 0, lift: 0, look };
}

/** Stretches of wall over cells, as few as cover them; one to a cell on hexes, which do not gather into rectangles. */
export function wallsOver(cells: Iterable<number>, look: ThingLook, builder: Placing): SceneThing[] {
  const { grid } = builder;
  const mask = new Uint8Array(grid.cols * grid.rows);
  for (const cell of cells) mask[cell] = 1;
  const span = isHexGrid(grid.type) ? 1 : LONGEST_STRETCH;
  return mergeMaskToRects(mask, grid.cols, grid.rows, span).map(({ x, y, w, h }) =>
    thingOver({ col: x, row: y, width: w, height: h }, look, builder)
  );
}

/**
 * What stays a wall's own as it is cut into others or built anew: how high its foot is, what it goes along with, and
 * whether it is held in place.
 */
export function keptOf({ lift, group, pinned }: SceneThing): Pick<SceneThing, 'lift' | 'group' | 'pinned'> {
  return { lift, ...(group ? { group } : {}), ...(pinned ? { pinned } : {}) };
}

/**
 * The things of a map with nothing built on the cells given: a wall reaching past them is cut into what is left of it,
 * and a door or an arch standing on any of them is gone whole. What is held in place stays, `evenPinned` aside.
 */
export function withoutBuilt(
  things: readonly SceneThing[],
  cells: ReadonlySet<number>,
  builder: Placing,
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

/** Whether a thing came with the room or the garden it was set out in, and was not put there by hand. */
const isFitted = ({ fitting }: SceneThing): boolean => fitting === true;

/**
 * The things of a map without what the rooms that were on the cells given had been set out with, by the cell under the
 * middle of each: for whatever is built there in their place. What was put there by hand stays, and so does what is held
 * in place. `isGone` tells what else came with a building, as its stairs did.
 */
export function withoutFitted(
  things: readonly SceneThing[],
  cells: ReadonlySet<number>,
  grid: CellGrid,
  isGone: (thing: SceneThing) => boolean = isFitted
): SceneThing[] {
  return things.filter((thing) => {
    if (thing.pinned || builtKindOf(thing) || !isGone(thing)) return true;
    return !cellsUnderThing({ ...thing, width: 1, depth: 1 }, grid).some((cell) => cells.has(cell));
  });
}

/**
 * The things of a map that are on the board it is given now: a wall cut off at the edge of it, and anything else where
 * its middle is on it.
 */
export function thingsOnBoard(things: readonly SceneThing[], before: CellGrid, placing: Placing): SceneThing[] {
  const { grid } = placing;
  const isOn = ({ x, y }: SceneThing) =>
    isHexGrid(grid.type)
      ? cellIndexAt(grid, x * grid.sizePx, y * grid.sizePx) >= 0
      : x >= 0 && y >= 0 && x <= grid.cols && y <= grid.rows;
  return things.flatMap((thing) => {
    if (builtKindOf(thing) !== 'wall') return isOn(thing) ? [thing] : [];
    const spots = cellsUnderThing(thing, before).map((cell) => cellColRow(before, cell));
    const left = spots.flatMap(({ col, row }) => {
      const cell = cellIndexOf(grid, col, row);
      return cell < 0 ? [] : [cell];
    });
    if (left.length < 1) return [];
    if (left.length === spots.length) return [thing];
    return wallsOver(left, thing.look, placing).map((part) => ({ ...part, ...keptOf(thing) }));
  });
}

/**
 * Builds a room over a rectangle of cells, its walls round the edge of it: on what is built there already they lean,
 * and what stood inside is cleared of walls.
 */
export function roomBuilt(
  things: readonly SceneThing[],
  box: CellBox,
  style: RoomStyle,
  height: number,
  builder: Builder
): SceneThing[] {
  const { edge, inside } = cellsOfBox(box, builder.grid, style.wall);
  const cleared = withoutBuilt(things, new Set(inside), builder);
  const built = builtOn(cleared, builder.grid);
  const open = edge.filter((cell) => !built.has(cell));
  return [...cleared, ...wallsOver(open, wallOfStyle(style, builder, height), builder)];
}

/** A door so tall across a wall that runs a way through a cell. */
function doorAt(cell: number, way: number, hung: DoorHung, height: number, builder: Builder): SceneThing {
  return doorAcross(cell, way, doorLookOf(hung, height, builder), builder);
}

function doorLookOf(hung: DoorHung, height: number, builder: Builder): ThingLook {
  return doorLook(hung, builder.nameOf('door'), height, builder.pictures.door(hung.door));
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

/**
 * The openings a wall of a model may be given: every one for the parts of a kit, a window for one that has it, and a
 * way through for any other.
 */
export function openingsOf(model: string): readonly Opening[] {
  const name = bundledNameOf(model);
  const isLook = (opening: Opening) => !['wall', 'door', 'gap'].includes(opening);
  const isWorn = (opening: Opening) => styleOfWall(name) !== null && mayWear(name, opening as WallLook);
  return OPENINGS.filter((opening) => !isLook(opening) || isWorn(opening));
}

/** What a cell something is built on is just now, as one of the openings; null for bare ground. */
export function openingAt(built: BuiltCells, cell: number): Opening | null {
  const held = built.get(cell);
  if (!held) return null;
  if (held.kind !== 'wall') return held.kind;
  const look = wallLookOf(held.thing.look.wallLook);
  return look !== '' && (OPENINGS as readonly string[]).includes(look) ? (look as Opening) : 'wall';
}

/** How far the foot of what is built lies over the ground under it, an arch standing on the walls beside it. */
function footOf({ lift, look }: SceneThing): number {
  return look.wallLook === 'arch' ? lift - ARCH_FOOT : lift;
}

/**
 * The plain wall something built stands in, told by the walls beside it: one as tall as it is where there is any, those
 * that reach further down past the edge of a floor being taller.
 */
function wallBeside(built: BuiltCells, room: Iterable<number>, height?: number): ThingLook | null {
  const walls = [...room].flatMap((cell) => {
    const held = built.get(cell);
    return held?.kind === 'wall' ? [held.thing.look] : [];
  });
  return walls.find((wall) => wall.height === height) ?? walls[0] ?? null;
}

/** How tall the wall something built stands in is, an arch being carried over the floor. */
function wallHeightOf({ look }: SceneThing): number {
  return look.wallLook === 'arch' ? look.height + ARCH_FOOT : look.height;
}

/**
 * The things of a map with a cell of wall made something else: cut out of the stretch it is of, and built again as what
 * is asked for. `beside` are the cells its wall goes on over, by which what stood in a doorway is made wall again. A door
 * is of a kind, or as its walls have theirs where none is given, and takes the place of one there already as it stood.
 */
export function openedAt(
  things: readonly SceneThing[],
  cell: number,
  opening: Opening,
  beside: readonly number[],
  builder: Builder,
  kind: DoorKind | null = null
): SceneThing[] {
  const built = builtOn(things, builder.grid);
  const held = built.get(cell);
  if (!held) return [...things];
  const foot = footOf(held.thing);
  const near = wallBeside(built, held.kind === 'wall' ? [cell] : beside, wallHeightOf(held.thing));
  const style = styleOfWall(bundledNameOf(near?.model ?? held.thing.look.model));
  const hung = kind ? doorOfKind(kind) : style ? doorOfStyle(style, things, built, cell, builder) : DOORS_OF_ANY;
  if (opening === 'door' && held.kind === 'door') {
    const { thing } = held;
    const door = doorRehung(thing, doorLookOf(hung, thing.look.height, builder));
    return things.map((one) => (one === thing ? door : one));
  }
  const rest = withoutBuilt(things, new Set([cell]), builder, true);
  if (opening === 'gap') return rest;
  const plain: ThingLook | null = near
    ? { ...wallDressed(near, ''), name: builder.nameOf('wall') }
    : style && wallOfStyle(style, builder);
  if (!plain) return [...things];
  const way = wayThrough(built, builder.grid, cell);
  const make = (): SceneThing => {
    if (opening === 'door') return doorAt(cell, way, hung, plain.height, builder);
    if (opening === 'arch') return archAt(cell, way, plain, builder);
    const look = opening === 'wall' ? plain : { ...wallDressed(plain, opening), name: builder.nameOf(opening) };
    return wallsOver([cell], look, builder)[0];
  };
  const made = make();
  const stood = { ...made, lift: made.lift + foot, ...(held.thing.pinned ? { pinned: true as const } : {}) };
  const front = style?.frontDoor && doorModelOf(style.frontDoor.door);
  const isOfFront = !!front && [held.thing, made].some((one) => isFrontDoorOf(front, wallLookOf(one.look.wallLook)));
  return isOfFront ? doorsAsWallsHave([...rest, stood], new Set(beside), builder) : [...rest, stood];
}

/** Whether what is built on a cell stands between a room and what no walls close off, as the outer wall of a house does. */
export function isOuterWall(built: BuiltCells, cell: number, grid: CellGrid): boolean {
  return besideCell(grid, cell).some((near) => near < 0 || (!built.has(near) && !roomAt(built, grid, near)));
}

/** Whether what is built on a cell stands beside the front of a shop a door is made for. */
function isBesideFront(built: BuiltCells, cell: number, door: DungeonPropId, grid: CellGrid): boolean {
  const model = doorModelOf(door);
  return besideCell(grid, cell).some((near) => isFrontDoorOf(model, wallLookOf(built.get(near)?.thing.look.wallLook)));
}

/**
 * How a style hangs its doors in the wall at a cell: the one made for the front of a shop beside that, those it is come
 * into by in its outer walls, and where a floor on posts is stepped up onto from a room of earth, and between its rooms the
 * one what stands in either is made for, or its own.
 */
function doorOfStyle(
  style: RoomStyle,
  things: readonly SceneThing[],
  built: BuiltCells,
  cell: number,
  { grid, isStepped }: Builder
): DoorHung {
  if (style.frontDoor && isBesideFront(built, cell, style.frontDoor.door, grid))
    return { ...style, ...style.frontDoor };
  if (style.outerDoor && (isStepped?.(cell) || isOuterWall(built, cell, grid))) return { ...style, ...style.outerDoor };
  return { ...style, ...doorByRoom(style, things, built, cell, grid) };
}

/**
 * The door of a style made for what stands in a room beside a cell of wall, as an operating theatre has under its lamp;
 * null where nothing there has one.
 */
function doorByRoom(
  { doorsBy }: RoomStyle,
  things: readonly SceneThing[],
  built: BuiltCells,
  cell: number,
  grid: CellGrid
): Partial<DoorHung> | null {
  if (!doorsBy) return null;
  const made = new Map(Object.entries(doorsBy).map(([piece, door]) => [`prop_${piece}`, door]));
  for (const near of besideCell(grid, cell)) {
    const room = roomAt(built, grid, near);
    const standing = room ? thingsInRoom(things, room, grid) : [];
    const keeper = standing.find(({ look }) => made.has(bundledNameOf(look.model)));
    if (keeper) return made.get(bundledNameOf(keeper.look.model))!;
  }
  return null;
}

/**
 * The things of a map with the doors at some of its cells, where they are of a kind their walls hang by themselves,
 * hung as those walls have them there now: as another room came to lie past them, or was taken away, or the wall beside
 * them was opened as the front of a shop.
 */
export function doorsAsWallsHave(
  things: readonly SceneThing[],
  cells: ReadonlySet<number>,
  builder: Builder
): SceneThing[] {
  const built = builtOn(things, builder.grid);
  const hung = new Map<SceneThing, SceneThing>();
  for (const cell of cells) {
    const held = built.get(cell);
    if (held?.kind !== 'door' || held.thing.pinned) continue;
    const near = wallBeside(built, besideCell(builder.grid, cell));
    const style = styleOfWall(bundledNameOf(near?.model ?? ''));
    const kind = doorKindOf(held.thing.look);
    if (!style || !kind) continue;
    const own = [style, style.outerDoor, style.frontDoor, ...Object.values(style.doorsBy ?? {})].flatMap((one) =>
      one ? [one.door] : []
    );
    if (own.length < 2 || !own.includes(kind)) continue;
    const door = doorOfStyle(style, things, built, cell, builder);
    if (door.door !== kind) {
      hung.set(held.thing, doorRehung(held.thing, doorLookOf(door, held.thing.look.height, builder)));
    }
  }
  return things.map((thing) => hung.get(thing) ?? thing);
}

/** How a door is hung in a wall of no style, as one of plain blocks is. */
const DOORS_OF_ANY = doorOfKind('door_wood');

/** What the door at a cell is: one of a kind, or null for one as its walls have theirs; undefined where there is none. */
export function doorKindAt(built: BuiltCells, cell: number): DoorKind | null | undefined {
  const held = built.get(cell);
  return held?.kind === 'door' ? doorKindOf(held.thing.look) : undefined;
}

/** The kind of door at a cell where it was chosen for it, rather than being the one its walls have. */
function kindChosen(things: readonly SceneThing[], built: BuiltCells, cell: number, builder: Builder): DoorKind | null {
  const kind = doorKindAt(built, cell) ?? null;
  const style = styleOfWall(bundledNameOf(wallBeside(built, besideCell(builder.grid, cell))?.model ?? ''));
  const { hangsOwnDoors, door } = style ? doorOfStyle(style, things, built, cell, builder) : DOORS_OF_ANY;
  return hangsOwnDoors && door === kind ? null : kind;
}

/** How a door held turned so far would hang in what is built on a cell; null where nothing is. */
export function hungIn(built: BuiltCells, cell: number, held: number, grid: CellGrid) {
  return built.has(cell) ? hungAcross(wayThrough(built, grid, cell), held, grid) : null;
}

/**
 * The things of a map with a door hung in what is built on a cell: in place of a door there already, which it is hung as,
 * or in the wall, which is cut open for it, as tall as the wall is. Null where nothing is built there to hang it in.
 */
export function doorHungIn(
  things: readonly SceneThing[],
  cell: number,
  door: ThingInHand,
  builder: Placing
): SceneThing[] | null {
  const { grid } = builder;
  const built = builtOn(things, grid);
  const held = built.get(cell);
  if (!held) return null;
  const { kind, thing } = held;
  const isDoor = kind === 'door';
  const foot = footOf(thing);
  const near = wallBeside(built, kind === 'wall' ? [cell] : besideCell(grid, cell), wallHeightOf(thing));
  const height = near?.height ?? thing.look.height + thing.lift;
  const look = { ...door.look, height, locked: thing.look.locked, ...(isDoor ? doneWith(thing.look) : {}) };
  const made = { ...doorAcross(cell, wayThrough(built, grid, cell), look, builder, facingOf(door)), lift: foot };
  if (isDoor && cellsUnderThing(thing, grid).length < 2) {
    const hung = inPlaceOf(thing, made);
    return things.map((one) => (one === thing ? hung : one));
  }
  return [
    ...withoutBuilt(things, new Set([cell]), builder, true),
    { ...made, ...(thing.pinned ? { pinned: true as const } : {}) },
  ];
}

/**
 * The things of a map with a door of it taken out of its wall, which is made whole where it hung; as they are for a door
 * that hangs in none. A door wider than a cell leaves as many of wall.
 */
function withDoorOut(things: readonly SceneThing[], door: SceneThing, builder: Placing): SceneThing[] {
  const { grid } = builder;
  const rest = things.filter((thing) => thing !== door);
  const built = builtOn(rest, grid);
  const cells = cellsUnderThing(door, grid).filter((cell) => !built.has(cell));
  const near = wallBeside(
    built,
    cells.flatMap((cell) => besideCell(grid, cell)),
    door.look.height
  );
  if (!near) return rest;
  return [...rest, ...wallsOver(cells, wallDressed(near, ''), builder).map((wall) => ({ ...wall, lift: door.lift }))];
}

/**
 * The things of a map with a door of it carried to another cell of wall and hung there, the wall it is taken out of made
 * whole; or standing free at a point, over ground nothing is built on. It is the very door it was, wherever it comes to.
 * Null over another door, in whose place it is not put.
 */
export function doorCarried(
  things: readonly SceneThing[],
  door: SceneThing,
  to: { readonly cell: number | null; readonly free: SceneThing },
  builder: Placing
): SceneThing[] | null {
  if (to.cell !== null && cellsUnderThing(door, builder.grid).includes(to.cell)) return [...things];
  const rest = withDoorOut(things, door, builder);
  const over = to.cell === null ? undefined : builtOn(rest, builder.grid).get(to.cell);
  if (over?.kind === 'door') return null;
  const hung = to.cell === null ? null : doorHungIn(rest, to.cell, door, builder);
  if (!hung) return [...rest, to.free];
  const made = hung[hung.length - 1];
  const { doorOpen, doorLocked, doorMirrored } = door.look;
  return [
    ...hung.slice(0, -1),
    inPlaceOf(door, { ...made, look: { ...made.look, doorOpen, doorLocked, doorMirrored } }),
  ];
}

/**
 * The things of a map with all that closes a room off built again in another style, its windows and its ways through
 * where they were.
 */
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
  const mayDress = mayWear(style.wall, 'arch');
  for (const cell of cells) {
    const { kind, thing } = built.get(cell)!;
    const way = wayThrough(built, grid, cell);
    if (kind === 'door') {
      const chosen = kindChosen(things, built, cell, builder);
      const look = doorLookOf(
        chosen ? doorOfKind(chosen) : doorOfStyle(style, things, built, cell, builder),
        height,
        builder
      );
      const door = doorAcross(cell, way, { ...look, ...doneWith(thing.look) }, builder, facingOf(thing));
      hung.push(inPlaceOf(thing, door));
    } else if (kind === 'arch' && mayDress) hung.push(archAt(cell, way, plain, builder));
    else if (kind === 'wall') {
      const worn = wallLookOf(thing.look.wallLook);
      const look = mayWear(style.wall, worn) ? worn : '';
      byLook.set(look, [...(byLook.get(look) ?? []), cell]);
    }
  }
  const walls = [...byLook].flatMap(([look, over]) =>
    wallsOver(over, look ? { ...wallDressed(plain, look), name: builder.nameOf(look) } : plain, builder)
  );
  return [...withoutBuilt(things, new Set(cells), builder), ...walls, ...hung];
}

/**
 * The things standing on the floor of a room, what it is built of aside: those right against a wall it shares with another
 * room as it lies on this side of it or on that, and what it was fitted out with to have on the street before its walls.
 */
export function thingsInRoom(things: readonly SceneThing[], room: MapRoom, grid: CellGrid): SceneThing[] {
  let built: BuiltCells | null = null;
  const wallsOf = () => (built ??= builtOn(things, grid));
  /**
   * Whether what stands out of doors on a cell or right beside it stands before the walls of the room, rather than
   * before those of the one beside it.
   */
  const isBefore = (thing: SceneThing, cell: number) => {
    const walls = [cell, ...aroundCell(grid, cell)].filter((one) => wallsOf().has(one));
    return room.border.has(nearestCell(thing, walls, grid, wallLinesIn(wallsOf(), grid).middleOf));
  };
  /**
   * Whether what stands on a cell of the walls of the room stands in it, or out of doors before them, and not in the
   * room past them.
   */
  const isOnItsSide = (thing: SceneThing, cell: number) => {
    const ground = groundUnder(thing, wallsOf(), grid);
    if (ground < 0 || room.cells.has(ground)) return true;
    return !roomAt(wallsOf(), grid, ground) && isBefore(thing, cell);
  };
  return things.filter((thing) => {
    if (builtKindOf(thing)) return false;
    const [cell] = cellsUnderThing({ ...thing, width: 1, depth: 1, x: thing.x, y: thing.y, turn: 0 }, grid);
    if (cell === undefined) return false;
    if (room.cells.has(cell)) return true;
    if (room.border.has(cell)) return isOnItsSide(thing, cell);
    const isNear = thing.fitting === true && aroundCell(grid, cell).some((near) => room.border.has(near));
    return isNear && !roomAt(wallsOf(), grid, cell) && isBefore(thing, cell);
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

/**
 * The nearest number of cells a room may be moved by: on hexes, whose rows or columns lie by turns half a cell on, an
 * even number across them.
 */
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

  // The steps before a door of it stand out past its walls, and go along all the same.
  const doors = [...own].filter((cell) => built.get(cell)!.kind === 'door').map((cell) => built.get(cell)!.thing);
  const isItsStep = (thing: SceneThing) => doors.some((door) => isStepsTo(thing, door));
  const contents = new Set([...thingsInRoom(things, room, grid), ...things.filter(isItsStep)]);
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
    if (builtKindOf(thing) !== 'wall') return [];
    return wallsOver(free, thing.look, builder).map((part) => ({ ...part, ...keptOf(thing) }));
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
