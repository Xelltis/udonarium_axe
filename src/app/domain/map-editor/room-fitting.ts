import { BUNDLED_LIGHT_MODELS, type BundledLightModel } from '@axe/core/storage/bundled-models';
import { seededRandom } from '@axe/core/util/seeded-random';
import { type Builder, thingsInRoom, wallOfStyle } from '@axe/domain/map-editor/room-making';
import { cellsOn, standingAtWindows } from '@axe/domain/map-editor/room-sills';
import type { RoomKind, RoomStyle } from '@axe/domain/map-editor/room-styles';
import { isApart, standOf, windowsLetIn } from '@axe/domain/map-editor/room-windows';
import { aroundCell, type BuiltCells, builtOn, cellsUnderThing, type MapRoom } from '@axe/domain/map-editor/rooms';
import { salesFloorLaid } from '@axe/domain/map-editor/sales-floor';
import type { SceneThing, ThingLook } from '@axe/domain/map-editor/scene-things';
import { frontOfKind } from '@axe/domain/map-editor/shopfronts';
import { bundledThing, modelledLook } from '@axe/domain/map-editor/thing-catalogue';
import { untwisted, wholeTurn } from '@axe/domain/map-editor/thing-hands';
import { lightOfPreset } from '@axe/domain/map-editor/thing-light';
import { isKitWall } from '@axe/domain/map-editor/thing-look';
import { SHELF_LIGHTS } from '@axe/domain/map-editor/thing-shelves';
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
import { furnishRooms } from '@axe/domain/tabletop/dungeon/room-furnishing';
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
  kind: RoomKind,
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

/** The thing a block of furniture is set down as. */
function thingOfFurnishing(block: MapBlock, style: RoomStyle, height: number, fitter: Fitter): SceneThing {
  const { grid } = fitter;
  const corner = blockCorner(block, { type: grid.type, sizePx: 1 });
  const name = fitter.nameOfPiece(block.thing as FurnishingId);
  const own: ThingLook = block.model
    ? {
        ...modelledLook(block.model, name, block.height ?? 1, !block.floorOnly, block.blocksSight),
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

/** The lamps of a room, spread over it as far apart as they go: a fire out in the open where there is room round it, and the rest along the walls, as all of them are in a style with a lamp of its own. */
function lampsOf(
  room: MapRoom,
  built: BuiltCells,
  taken: ReadonlySet<number>,
  style: RoomStyle,
  height: number,
  random: () => number,
  fitter: Fitter
): SceneThing[] {
  const { grid } = fitter;
  const { wall, open } = style.lighting ?? FIRELIGHT;
  const colors = style.lighting?.colors ?? [];
  const free = [...room.cells].filter((cell) => !taken.has(cell));
  const stoneBeside = (cell: number) =>
    besideCell(grid, cell).find((beside) => {
      const held = built.get(beside);
      return held?.kind === 'wall' && !wallLookOf(held.thing.look.wallLook);
    });
  const beside = free.filter((cell) => stoneBeside(cell) !== undefined);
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
    const stone = HUNG.has(kind) ? stoneBeside(cell) : undefined;
    const color = colors.length > 0 ? colors[at % colors.length] : null;
    lamps.push(
      lampAt(cell, kind, stone === undefined ? null : built.get(stone)!.thing, stone ?? null, height, color, fitter)
    );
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
  wall: SceneThing | null,
  stone: number | null,
  height: number,
  color: string | null,
  fitter: Fitter
): SceneThing {
  const { grid } = fitter;
  const at = cellCenterOf(grid, cell);
  const place = { x: at.x / grid.sizePx, y: at.y / grid.sizePx, turn: 0, lift: 0 };
  let facing: number | null = null;
  if (stone !== null && wall) {
    const to = cellCenterOf(grid, stone);
    const far = Math.hypot(to.x - at.x, to.y - at.y);
    const back = wall.look.model || isKitWall(wall) ? TO_JOINED_WALL : TO_BLOCK_WALL;
    place.x += ((to.x - at.x) / far) * back;
    place.y += ((to.y - at.y) / far) * back;
    facing = (Math.atan2(at.y - to.y, at.x - to.x) * 180) / Math.PI;
    place.turn = wholeTurn(Math.round(facing - 90));
    place.lift = Math.max(0, height - 1);
  }
  const drawn = LAMPS[kind];
  // What glows by itself hangs under the ceiling with no wall beside it too.
  if (!drawn && facing === null) place.lift = Math.max(0, height - 1);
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

/** How far two pieces of furniture may stand into one another before one of them is moved, and how far one is moved at most, in cells. */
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
 * The things of a map with a room fitted out as one of its kinds: the furniture of a place of its style set out in it by
 * the same rules as in a generated one, and lamps. What was set out in it before goes; what was put there by hand stays,
 * and nothing is stood on it. A room of a kind that looks out has windows let into one of its walls, and one that sells to the street its front. Null where the room
 * holds nothing of the kind.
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
  const isHex = isHexGrid(grid.type);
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
  const built = builtOn(rest, grid);
  const random = seededRandom(seed);
  const layout = layoutOf(room, built, kind, kept, grid, seed);
  const placed = furnishRooms(layout, style.plans, random, { stacksContainers: !isHex });
  if (placed.length < 1 && sills.length < 1) return null;
  const laid = placed.flatMap((piece) =>
    furnishingBlocks(piece, isHex ? 1 : MAX_MERGE_SPAN, { models: true, sheerWalls: true }, style.aged).map((block) =>
      thingOfFurnishing(block, style, height, fitter)
    )
  );
  const furniture = isHex ? movedApart(laid, sills, room, grid) : laid;
  const taken = new Set(kept);
  for (const { x, y, w, h } of placed) {
    for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) taken.add((y + dy) * grid.cols + x + dx);
  }
  return [...rest, ...sills, ...furniture, ...lampsOf(room, built, taken, style, height, random, fitter)];
}

/** The things of a map with what a room was fitted out with taken out of it, and what was put there by hand left. */
export function roomBared(things: readonly SceneThing[], room: MapRoom, grid: CellGrid): SceneThing[] {
  const going = new Set(thingsInRoom(things, room, grid).filter(({ fitting, pinned }) => fitting && !pinned));
  return things.filter((thing) => !going.has(thing));
}
