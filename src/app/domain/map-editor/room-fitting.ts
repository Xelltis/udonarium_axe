import { BUNDLED_LIGHT_MODELS, type BundledLightModel } from '@axe/core/storage/bundled-models';
import { seededRandom } from '@axe/core/util/seeded-random';
import { type Builder, doorsAsWallsHave, thingsInRoom, wallOfStyle } from '@axe/domain/map-editor/room-making';
import { cellsOn, standingAtWindows } from '@axe/domain/map-editor/room-sills';
import type { RoomKind, RoomStyle } from '@axe/domain/map-editor/room-styles';
import { isApart, standOf, windowsLetIn } from '@axe/domain/map-editor/room-windows';
import {
  aroundCell,
  type BuiltCells,
  builtOn,
  cellsUnderThing,
  type MapRoom,
  runsThrough,
  wallLinesIn,
  wayThrough,
} from '@axe/domain/map-editor/rooms';
import { salesFloorLaid } from '@axe/domain/map-editor/sales-floor';
import type { SceneThing, ThingLook } from '@axe/domain/map-editor/scene-things';
import { frontOfKind } from '@axe/domain/map-editor/shopfronts';
import { streetLaid, streetSideOf } from '@axe/domain/map-editor/street-side';
import { bundledThing, modelledLook } from '@axe/domain/map-editor/thing-catalogue';
import { type MapSpot, untwisted, wholeTurn } from '@axe/domain/map-editor/thing-hands';
import { lightOfPreset } from '@axe/domain/map-editor/thing-light';
import { isKitWall } from '@axe/domain/map-editor/thing-look';
import { SHELF_LIGHTS } from '@axe/domain/map-editor/thing-shelves';
import { wornAs } from '@axe/domain/map-editor/worn-things';
import { besideCell } from '@axe/domain/tabletop/cell-sides';
import { ORTHOGONAL_STEPS } from '@axe/domain/tabletop/cell-steps';
import { furnishingBlocks, MAX_MERGE_SPAN } from '@axe/domain/tabletop/dungeon/dungeon-blocks';
import {
  DungeonCell,
  type DungeonLayout,
  type DungeonStone,
  type FurnishingId,
} from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { FURNISHING_MODELS } from '@axe/domain/tabletop/dungeon/furnishing-models';
import { type FurnishingPlan, furnishRooms } from '@axe/domain/tabletop/dungeon/room-furnishing';
import { cellCenterOf, cellColRow, type CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import { isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import { type MapBlock, type MapLightKind, STEADY_LIGHTS } from '@axe/domain/tabletop/map-blocks';
import { blockCorner } from '@axe/domain/tabletop/map-grid';
import { placeableModelOf } from '@axe/domain/tabletop/placeable-models';
import { TerrainViewState } from '@axe/domain/tabletop/terrain';
import { LightAnimation, LightPreset } from '@axe/domain/tabletop/vision-types';
import { wallLookOf } from '@axe/domain/tabletop/wall-look';

/** What fitting a room out needs of whoever asks for it, besides what building does. */
export interface Fitter extends Builder {
  readonly nameOfPiece: (piece: FurnishingId) => string;
  readonly nameOfLight: (light: BundledLightModel | 'glow') => string;
  /** Whether a cell is to be left clear, as where a stair comes up through the floor; none is where it is not told. */
  readonly isLeftClear?: (cell: number) => boolean;
}

/** How tall a thing has to be for nothing else to be stood on its cell, in cells. */
const TAKES_FROM = 0.1;
/** How many cells of floor there are to a lamp, and the most a room is given. */
const CELLS_TO_A_LAMP = 26;
const MOST_LAMPS = 4;
/** The least floor a fire is stood out in the open of, in cells. */
const ROOMY_FROM = 30;
/** How far out from the middle of its cell a lamp hung on a wall is, in cells, on the stone of a joined wall and on a block. */
const TO_JOINED_WALL = 0.68;
const TO_BLOCK_WALL = 0.38;
/**
 * How far from the line of a wall what hangs on it begins, and how tall the walls are its height over the floor is made
 * for, in cells.
 */
const WALL_FACE = 0.14;
const MADE_FOR = 2;
/** How far what hangs over a room keeps from what stands as high as it, in cells. */
const CLEAR = 0.3;
/** How far to either side and out from a wall a lamp hung on it reaches, in cells. */
const LAMP_REACH = 0.34;

/** The lamp each kind of light is stood as; one drawn as nothing glows by itself under the ceiling. */
const LAMPS: Readonly<Record<MapLightKind, BundledLightModel | null>> = {
  sconce: 'light_sconce',
  lantern: 'light_sconce',
  campfire: 'light_campfire',
  brazier: 'light_brazier',
  stand: 'light_brazier',
  streetlamp: 'light_torch',
  neon: null,
  neonpole: null,
  fluorescent: null,
};
const HUNG: ReadonlySet<MapLightKind> = new Set(['sconce', 'lantern', 'neon', 'fluorescent']);
const FIRELIGHT = { wall: ['sconce'], open: ['brazier'] } as const;

/** A room by itself on its board, as the furnisher reads a place: what is kept in it is ground nothing goes on. */
function layoutOf(
  room: MapRoom,
  built: BuiltCells,
  kind: Pick<RoomKind, 'role' | 'set'>,
  kept: ReadonlySet<number>,
  grid: CellGrid,
  seed: number
): DungeonLayout {
  const cells = new Uint8Array(grid.cols * grid.rows).fill(DungeonCell.Rock);
  for (const cell of room.cells) cells[cell] = kept.has(cell) ? DungeonCell.Hazard : DungeonCell.Room;
  const stones: DungeonStone[] = [];
  for (const cell of room.border) {
    const { kind: built_, thing } = built.get(cell)!;
    if (built_ !== 'wall') cells[cell] = DungeonCell.Door;
    const look = wallLookOf(thing.look.wallLook);
    const { col: x, row: y } = cellColRow(grid, cell);
    if (built_ === 'wall' && look && look !== 'arch') stones.push({ x, y, look });
  }
  const spots = [...room.cells].map((cell) => cellColRow(grid, cell));
  const [left, top] = [Math.min(...spots.map(({ col }) => col)), Math.min(...spots.map(({ row }) => row))];
  const [right, bottom] = [Math.max(...spots.map(({ col }) => col)), Math.max(...spots.map(({ row }) => row))];
  // Nobody comes in by a stair: the ends of the place are far off it.
  const nowhere = { x: -9, y: -9 };
  return {
    width: grid.cols,
    height: grid.rows,
    cells,
    rooms: [
      {
        ...{ index: 0, x: left, y: top, w: right - left + 1, h: bottom - top + 1, role: kind.role },
        ...(kind.set ? { set: kind.set } : {}),
      },
    ],
    doors: [],
    doorLeaves: [],
    links: [],
    entrance: nowhere,
    exit: nowhere,
    mouth: null,
    keyRoomIndex: -1,
    stones,
    seed,
  };
}

/**
 * The light a piece of furniture gives where it stands, as the same one taken off the shelf does; none for any that
 * gives none.
 */
function litAsMade(model: string): Partial<ThingLook> {
  const made = placeableModelOf(model);
  const light = made && bundledThing(made, '').look.light;
  return light?.enabled ? { light } : {};
}

/** The thing a block of furniture is set down as. */
function thingOfFurnishing(block: MapBlock, style: RoomStyle, height: number, fitter: Fitter): SceneThing {
  const { grid } = fitter;
  const corner = blockCorner(block, { type: grid.type, sizePx: 1 });
  const name = fitter.nameOfPiece(block.thing as FurnishingId);
  const own: ThingLook = block.model
    ? {
        ...modelledLook(block.model, name, block.height ?? 1, !block.floorOnly, block.blocksSight),
        ...litAsMade(block.model),
        ...(block.modelTurn ? { modelTurn: `${block.modelTurn}` } : {}),
      }
    : { ...wallOfStyle(style, fitter, block.height ?? height), name, model: '', blocksSight: block.blocksSight };
  return untwisted({
    id: fitter.newId(),
    x: corner.x + block.rect.w / 2,
    y: corner.y + block.rect.h / 2,
    width: block.footprint?.w ?? block.rect.w,
    depth: block.footprint?.d ?? block.rect.h,
    turn: wholeTurn(block.rotate ?? 0),
    lift: block.altitude ?? 0,
    // What stands in a room is walked up onto where it is low, as the furniture of a generated place is.
    look: { ...own, blocksClimb: false, ...(block.floorOnly ? { mode: TerrainViewState.FLOOR } : {}) },
    fitting: true,
  });
}

/** The cell of those given furthest from every cell lit already; the first where none is lit. */
function furthest(cells: readonly number[], lit: readonly number[], grid: CellGrid): number | null {
  let best: number | null = null;
  let most = -1;
  for (const cell of cells) {
    const at = cellCenterOf(grid, cell);
    const near = Math.min(
      Infinity,
      ...lit.map((one) => {
        const to = cellCenterOf(grid, one);
        return Math.hypot(to.x - at.x, to.y - at.y);
      })
    );
    if (near > most) [best, most] = [cell, near];
  }
  return best;
}

/** Where on a wall a lamp hangs, and which way it looks from there, in degrees. */
interface Hook extends MapSpot {
  readonly facing: number;
}

/**
 * Where a lamp hangs over a cell of floor on the wall on one beside it, or anything else so far `out` from the line of
 * that: square to the line of a wall that runs straight, and toward the middle of the cell on any other.
 */
function hookOver(cell: number, stone: number, built: BuiltCells, grid: CellGrid, out = 1 - TO_JOINED_WALL): Hook {
  const inCells = ({ x, y }: MapSpot) => ({ x: x / grid.sizePx, y: y / grid.sizePx });
  const at = inCells(cellCenterOf(grid, cell));
  const facingTo = (out: MapSpot) => (Math.atan2(out.y, out.x) * 180) / Math.PI;
  const lines = wallLinesIn(built, grid);
  if (lines.isStraight(stone)) {
    const middle = inCells(lines.middleOf(stone));
    const way = (wayThrough(built, grid, stone) * Math.PI) / 180;
    const off = (at.y - middle.y) * Math.cos(way) - (at.x - middle.x) * Math.sin(way);
    // One beside the end of a wall that runs off it is hung on that end.
    if (Math.abs(off) > 0.3) {
      const square = { x: -Math.sin(way) * Math.sign(off), y: Math.cos(way) * Math.sign(off) };
      return { x: middle.x + square.x * out, y: middle.y + square.y * out, facing: facingTo(square) };
    }
  }
  const to = inCells(cellCenterOf(grid, stone));
  const { thing } = built.get(stone)!;
  const back = (thing.look.model || isKitWall(thing) ? TO_JOINED_WALL : TO_BLOCK_WALL) + 1 - TO_JOINED_WALL - out;
  const share = back / Math.hypot(to.x - at.x, to.y - at.y);
  return {
    ...{ x: at.x + (to.x - at.x) * share, y: at.y + (to.y - at.y) * share },
    facing: facingTo({ x: at.x - to.x, y: at.y - to.y }),
  };
}

/**
 * The plain walls of a room, as what hangs on them is hung: on which cell of wall over one of floor, and whether that
 * has nothing tall before it.
 */
interface Hanging {
  /** The cells of floor with a plain wall beside them. */
  walled(cells: readonly number[]): number[];
  hookAt(cell: number, out?: number): Hook | null;
  isFree(cell: number, over: number, across: number, out?: number): boolean;
}

function hangingIn(built: BuiltCells, stood: readonly SceneThing[], grid: CellGrid): Hanging {
  const lines = wallLinesIn(built, grid);
  const stoneBeside = (cell: number) =>
    besideCell(grid, cell).find((beside) => {
      const held = built.get(beside);
      if (held?.kind !== 'wall' || wallLookOf(held.thing.look.wallLook)) return false;
      // A wall that runs straight has no face of its own where it turns a corner.
      return !lines.isStraight(beside) || runsThrough(built, grid, beside);
    });
  const hookAt = (cell: number, out?: number) => {
    const stone = stoneBeside(cell);
    return stone === undefined ? null : hookOver(cell, stone, built, grid, out);
  };
  return {
    hookAt,
    walled: (cells) => cells.filter((cell) => stoneBeside(cell) !== undefined),
    isFree: (cell, over, across, out) => {
      const hook = hookAt(cell, out);
      if (!hook) return false;
      return stood
        .filter(({ lift, look }) => lift + look.height > over)
        .every((other) => isApart({ ...hook, a: across / 2, b: across / 2 }, standOf(other)));
    },
  };
}

/** What a kind of room has hung on its walls, spread over them as far apart as it goes, where nothing tall stands before them. */
function hungOnWalls(
  room: MapRoom,
  built: BuiltCells,
  stood: readonly SceneThing[],
  { piece, every }: { readonly piece: FurnishingId; readonly every: number },
  height: number,
  fitter: Fitter
): SceneThing[] {
  const { grid } = fitter;
  const made = bundledThing(placeableModelOf(FURNISHING_MODELS[piece]!)!, fitter.nameOfPiece(piece));
  const lift = (made.lift * height) / MADE_FOR;
  const out = WALL_FACE + made.depth / 2;
  const hanging = hangingIn(built, stood, grid);
  const places = hanging.walled([...room.cells]).filter((cell) => hanging.isFree(cell, lift, made.width, out));
  const taken: number[] = [];
  for (let left = Math.max(1, Math.round(room.cells.size / every)); left > 0; left--) {
    const cell = furthest(
      places.filter((one) => !taken.includes(one)),
      taken,
      grid
    );
    if (cell !== null) taken.push(cell);
  }
  return taken.map((cell) => {
    const { x, y, facing } = hanging.hookAt(cell, out)!;
    return { ...made, id: fitter.newId(), x, y, lift, turn: wholeTurn(Math.round(facing - 90)), fitting: true };
  });
}

/** What hangs over the middle of a room, or as near to that as nothing so tall stands under it. */
function hungOverhead(
  room: MapRoom,
  stood: readonly SceneThing[],
  piece: FurnishingId,
  height: number,
  fitter: Fitter
): SceneThing[] {
  const { grid } = fitter;
  const made = bundledThing(placeableModelOf(FURNISHING_MODELS[piece]!)!, fitter.nameOfPiece(piece));
  const lift = (made.lift * height) / MADE_FOR;
  const middles = [...room.cells].map((cell) => cellCenterOf(grid, cell));
  const mean = (of: readonly number[]) => (Math.min(...of) + Math.max(...of)) / 2 / grid.sizePx;
  const middle = { x: mean(middles.map(({ x }) => x)), y: mean(middles.map(({ y }) => y)) };
  const under = stood.filter((one) => one.lift + one.look.height > lift).map(standOf);
  const [place] = [middle, ...middles.map(({ x, y }) => ({ x: x / grid.sizePx, y: y / grid.sizePx }))]
    .filter((at) => under.every((one) => isApart({ ...at, a: made.width / 2 + CLEAR, b: made.depth / 2 + CLEAR }, one)))
    .sort((a, b) => Math.hypot(a.x - middle.x, a.y - middle.y) - Math.hypot(b.x - middle.x, b.y - middle.y));
  return place ? [{ ...made, id: fitter.newId(), ...place, lift, turn: 0, fitting: true }] : [];
}

/**
 * The lamps of a room, spread over it as far apart as they go: a fire out in the open where there is room round it, and
 * the rest along the walls where nothing tall stands before them, as all of them are in a style with a lamp of its own.
 */
export function lampsOf(
  room: MapRoom,
  built: BuiltCells,
  taken: ReadonlySet<number>,
  stood: readonly SceneThing[],
  style: RoomStyle,
  height: number,
  random: () => number,
  fitter: Fitter
): SceneThing[] {
  const { grid } = fitter;
  const { wall, open } = style.lighting ?? FIRELIGHT;
  const colors = style.lighting?.colors ?? [];
  const free = [...room.cells].filter((cell) => !taken.has(cell));
  const { walled, hookAt, isFree } = hangingIn(built, stood, grid);
  const isHookFree = (cell: number) => isFree(cell, height - 1, LAMP_REACH);
  // Over what stands low by the wall where there is no wall with nothing before it.
  const beside =
    [walled(free).filter(isHookFree), walled([...room.cells]).filter(isHookFree), walled(free)].find(
      (cells) => cells.length > 0
    ) ?? [];
  const clear = free.filter((cell) => aroundCell(grid, cell).every((near) => room.cells.has(near) && !taken.has(near)));
  const count = Math.min(MOST_LAMPS, Math.max(1, Math.round(room.cells.size / CELLS_TO_A_LAMP)));
  const lit: number[] = [];
  const lamps: SceneThing[] = [];
  for (let at = 0; at < count; at++) {
    const inOpen = at === 0 && !style.lamp && open.length > 0 && room.cells.size >= ROOMY_FROM && clear.length > 0;
    const kinds = inOpen || wall.length < 1 ? open : wall;
    const from = (inOpen ? clear : beside.length > 0 ? beside : free).filter((cell) => !lit.includes(cell));
    const cell = lit.length > 0 ? furthest(from, lit, grid) : (from[Math.floor(random() * from.length)] ?? null);
    if (cell === null || kinds.length < 1) continue;
    lit.push(cell);
    if (style.lamp) {
      lamps.push(furnitureLampAt(cell, style.lamp, fitter));
      continue;
    }
    const kind = kinds[at % kinds.length];
    const color = colors.length > 0 ? colors[at % colors.length] : null;
    lamps.push(lampAt(cell, kind, HUNG.has(kind) ? hookAt(cell) : null, height, color, fitter));
  }
  return lamps;
}

/** A piece of furniture that gives light, standing on the floor of a cell. */
function furnitureLampAt(cell: number, piece: FurnishingId, fitter: Fitter): SceneThing {
  const { x, y } = cellCenterOf(fitter.grid, cell);
  const lamp = bundledThing(placeableModelOf(FURNISHING_MODELS[piece]!)!, fitter.nameOfPiece(piece));
  return { ...lamp, id: fitter.newId(), x: x / fitter.grid.sizePx, y: y / fitter.grid.sizePx, fitting: true };
}

function lampAt(
  cell: number,
  kind: MapLightKind,
  hook: Hook | null,
  height: number,
  color: string | null,
  fitter: Fitter
): SceneThing {
  const { grid } = fitter;
  const at = cellCenterOf(grid, cell);
  const facing = hook?.facing ?? null;
  const drawn = LAMPS[kind];
  const place = {
    ...(hook ? { x: hook.x, y: hook.y } : { x: at.x / grid.sizePx, y: at.y / grid.sizePx }),
    turn: facing === null ? 0 : wholeTurn(Math.round(facing - 90)),
    // What glows by itself hangs under the ceiling with no wall beside it too.
    lift: hook || !drawn ? Math.max(0, height - 1) : 0,
  };
  const preset = drawn ? SHELF_LIGHTS[drawn].preset : LightPreset.NEON;
  const [width, depth, tall] = drawn ? SHELF_LIGHTS[drawn].made : [0.3, 0.06, 0.06];
  const plain = modelledLook(
    drawn ? BUNDLED_LIGHT_MODELS[drawn] : '',
    fitter.nameOfLight(drawn ?? 'glow'),
    tall,
    false,
    false
  );
  const light = lightOfPreset(preset, plain.light);
  return {
    ...{ id: fitter.newId(), ...place, width, depth, fitting: true as const },
    look: {
      ...plain,
      passage: 'open',
      light: {
        ...light,
        ...(facing === null ? {} : { direction: wholeTurn(Math.round(facing)) }),
        ...(color ? { color } : {}),
        ...(STEADY_LIGHTS.includes(kind) ? { animation: LightAnimation.NONE } : {}),
      },
    },
  };
}

/**
 * How far two pieces of furniture may stand into one another before one of them is moved, and how far one is moved at
 * most, in cells.
 */
const MAY_OVERLAP = 0.08;
const MOVED_AT_MOST = 0.6;

/**
 * Furniture set out on hexes, whose columns or rows lie closer together than a cell, with what would stand in another
 * piece moved clear of it as little as may be, still on the floor of its room; left out where there is no room for it.
 */
function movedApart(furniture: readonly SceneThing[], stood: readonly SceneThing[], room: MapRoom, grid: CellGrid) {
  const isSolid = ({ look }: SceneThing) => look.height >= TAKES_FROM;
  const less = (thing: SceneThing) => {
    const { a, b, ...at } = standOf(thing);
    return { ...at, a: a - MAY_OVERLAP / 2, b: b - MAY_OVERLAP / 2 };
  };
  const placed: SceneThing[] = [];
  const clearOf = (thing: SceneThing) =>
    [...stood, ...placed].every((other) => !isSolid(other) || isApart(less(thing), less(other)));
  const isIn = (thing: SceneThing) => cellsOn(thing, grid).every((cell) => room.cells.has(cell));
  for (const thing of furniture) {
    if (!isSolid(thing) || clearOf(thing)) {
      placed.push(thing);
      continue;
    }
    const steps = Array.from({ length: Math.round(MOVED_AT_MOST / 0.1) }, (_, step) => (step + 1) * 0.1);
    const moved = steps
      .flatMap((by) => ORTHOGONAL_STEPS.map(([dx, dy]) => ({ ...thing, x: thing.x + dx * by, y: thing.y + dy * by })))
      .find((one) => clearOf(one) && isIn(one));
    if (moved) placed.push(moved);
  }
  return placed;
}

/**
 * What is set out in a room by plans, in none of the cells kept and clear of what stands at its windows; and the cells
 * that takes.
 */
export function furnitureLaid(
  things: readonly SceneThing[],
  room: MapRoom,
  kind: Pick<RoomKind, 'role' | 'set'>,
  style: RoomStyle,
  plans: readonly FurnishingPlan[],
  { kept, sills }: { readonly kept: ReadonlySet<number>; readonly sills: readonly SceneThing[] },
  height: number,
  seed: number,
  random: () => number,
  fitter: Fitter
): { readonly furniture: readonly SceneThing[]; readonly cells: ReadonlySet<number> } {
  const { grid } = fitter;
  const isHex = isHexGrid(grid.type);
  const layout = layoutOf(room, builtOn(things, grid), kind, kept, grid, seed);
  const placed = furnishRooms(layout, plans, random, { stacksContainers: !isHex });
  const laid = placed.flatMap((piece) =>
    furnishingBlocks(piece, isHex ? 1 : MAX_MERGE_SPAN, { models: true, sheerWalls: true }, style.aged).map((block) =>
      thingOfFurnishing(block, style, height, fitter)
    )
  );
  const cells = new Set<number>();
  for (const { x, y, w, h } of placed) {
    for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) cells.add((y + dy) * grid.cols + x + dx);
  }
  return { furniture: isHex ? movedApart(laid, sills, room, grid) : laid, cells };
}

/**
 * The things of a map with a room fitted out as one of its kinds: the furniture of a place of its style set out in it
 * by the same rules as in a generated one, and lamps. What was set out in it before goes; what was put there by hand
 * stays, and nothing is stood on it. A room of a kind that looks out has windows let into one of its walls, and one
 * that sells to the street its front. Null where the room holds nothing of the kind.
 */
export function roomFitted(
  things: readonly SceneThing[],
  room: MapRoom,
  style: RoomStyle,
  kind: RoomKind,
  height: number,
  seed: number,
  fitter: Fitter
): SceneThing[] | null {
  const { grid } = fitter;
  const walled = frontOfKind(windowsLetIn(things, room, style, kind, fitter), room, style, kind.id, fitter);
  const before = new Set(thingsInRoom(walled, room, grid).filter(({ fitting, pinned }) => fitting && !pinned));
  const rest = walled.filter((thing) => !before.has(thing));
  const own = thingsInRoom(rest, room, grid).filter(({ look }) => look.height >= TAKES_FROM);
  const sills = [
    ...standingAtWindows(rest, room, style, kind, fitter),
    ...salesFloorLaid(rest, room, style, kind, own, fitter),
  ];
  const kept = new Set(
    [...own, ...sills].flatMap((thing) => (sills.includes(thing) ? cellsOn(thing, grid) : cellsUnderThing(thing, grid)))
  );
  for (const cell of room.cells) if (fitter.isLeftClear?.(cell)) kept.add(cell);
  const built = builtOn(rest, grid);
  const random = seededRandom(seed);
  const plans = [...style.plans, ...(style.debris ?? [])];
  const { furniture, cells } = furnitureLaid(
    rest,
    room,
    kind,
    style,
    plans,
    { kept, sills },
    height,
    seed,
    random,
    fitter
  );
  if (furniture.length < 1 && sills.length < 1) return null;
  const taken = new Set([...kept, ...cells]);
  const standing = [...own, ...sills, ...furniture];
  const overhead = style.overhead?.[kind.id];
  const over = overhead ? hungOverhead(room, standing, overhead, height, fitter) : [];
  const hangings = style.hangings?.[kind.id];
  const pictures = hangings ? hungOnWalls(room, built, standing, hangings, height, fitter) : [];
  // One lit from over the middle of it needs no lamps along its walls.
  const lamps =
    over.length > 0 ? [] : lampsOf(room, built, taken, [...standing, ...pictures], style, height, random, fitter);
  const street = streetSideOf(style, kind.id);
  const outside = street ? streetLaid(rest, room, street, height, random, fitter) : [];
  const fitted = [...sills, ...furniture, ...over, ...pictures, ...lamps, ...outside];
  const all = [...rest, ...(style.aged ? fitted.map((thing) => wornAs(thing, true)) : fitted)];
  return style.doorsBy ? doorsAsWallsHave(all, room.border, fitter) : all;
}

/** The things of a map with what a room was fitted out with taken out of it, and what was put there by hand left. */
export function roomBared(things: readonly SceneThing[], room: MapRoom, grid: CellGrid): SceneThing[] {
  const going = new Set(thingsInRoom(things, room, grid).filter(({ fitting, pinned }) => fitting && !pinned));
  return things.filter((thing) => !going.has(thing));
}
