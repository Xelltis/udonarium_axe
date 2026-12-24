import { clamp } from '@axe/core/util/clamp';
import { seededRandom } from '@axe/core/util/seeded-random';
import { generateCave } from '@axe/domain/tabletop/dungeon/cave-automata';
import { cavernBoardFor, generateCaverns } from '@axe/domain/tabletop/dungeon/caverns';
import { DoorWidths, hangDoors, hideDoorsOf } from '@axe/domain/tabletop/dungeon/door-hanging';
import {
  atmosphereById,
  CaveShape,
  DungeonAtmosphere,
  DungeonAtmosphereId,
  DungeonEntranceStyle,
  RoomPlan,
} from '@axe/domain/tabletop/dungeon/dungeon-atmosphere';
import {
  DEFAULT_BLOCK_OPTIONS,
  DungeonBlockOptions,
  layoutToBlocks,
  MAX_MERGE_SPAN,
} from '@axe/domain/tabletop/dungeon/dungeon-blocks';
import { cellAt, clampCorridorWidth, DungeonCell, DungeonLayout } from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { generateHalls, hallBoardFor } from '@axe/domain/tabletop/dungeon/halls';
import { generateKeep, keepBoardFor } from '@axe/domain/tabletop/dungeon/keep';
import { pourLava } from '@axe/domain/tabletop/dungeon/lava-flows';
import { lockByLever } from '@axe/domain/tabletop/dungeon/locked-by-lever';
import { buriedRock, MASONRY_PLANS, type MasonryPlan, type MasonryRequest } from '@axe/domain/tabletop/dungeon/masonry';
import { turfAbout, widenBoard } from '@axe/domain/tabletop/dungeon/open-country';
import { furnishRooms } from '@axe/domain/tabletop/dungeon/room-furnishing';
import { assignRoomRoles, assignRoomSets, waysByDoor, waysByPassage } from '@axe/domain/tabletop/dungeon/room-roles';
import { fitBoardTo, generateRoomsAndMazes } from '@axe/domain/tabletop/dungeon/rooms-and-mazes';
import { cutWaterways, reliefOfWaterways } from '@axe/domain/tabletop/dungeon/sewer-channels';
import { standStairsByWalls } from '@axe/domain/tabletop/dungeon/stairs-by-walls';
import { clampTrapCount, placeTraps } from '@axe/domain/tabletop/dungeon/trap-placing';
import { openTunnelMouth } from '@axe/domain/tabletop/dungeon/tunnel-mouth';
import { generateVaults, vaultBoardFor } from '@axe/domain/tabletop/dungeon/vaults';
import { cutAwayRock, leavePillars, wearWalls } from '@axe/domain/tabletop/dungeon/worn-walls';
import { GridType } from '@axe/domain/tabletop/game-table';
import { isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import { MapBlocks } from '@axe/domain/tabletop/map-blocks';
import { boardSizeOn, cellCentre, MapGrid, mergeSpanFor } from '@axe/domain/tabletop/map-grid';

export const MIN_ROOM_COUNT = 3;
export const MAX_ROOM_COUNT = 20;
/** One scratch mask covers at most fifty cells a side, and the whole board wants covering. */
export const MAX_BOARD_WIDTH = 50;
export const MAX_BOARD_HEIGHT = 38;

/** How much larger a round place's board is made than its round alone would take: its rim and the board's corners hold no room. */
const ROUND_SLACK = 1.15;

/**
 * How much smaller a round place's board is made on hexes, and the longest side it is made from there.
 * A board of hexes is made smaller, as every one of its cells is a block of its own; a round place
 * builds nothing outside its round, so it is made only a little smaller, from a side no longer than
 * an oblong board is tall, which keeps its blocks within what a table carries however many rooms are
 * asked for.
 */
const ROUND_HEX_FACTOR = 0.95;
const ROUND_HEX_LONGEST = MAX_BOARD_HEIGHT;
/** A cave merges worse than a set of rooms, so it gets a smaller board for the same count. */
const CAVE_BOARD_SCALE = 1;

export interface DungeonRequest {
  atmosphere: DungeonAtmosphereId;
  roomCount: number;
  seed: number;
  /** What shape the cells are. Left out, squares, which is what a dungeon is usually laid on. */
  gridType?: GridType;
  /** Left out, the atmosphere decides how the party gets in. */
  entrance?: DungeonEntranceStyle;
  /** The narrowest and the widest a passage is cut. Left out, the atmosphere decides that too. */
  corridorWidth?: CorridorWidths;
  /** The narrowest and the widest a door is hung. Left out, a door fills one cell. */
  doorWidth?: DoorWidths;
  /** How many doors in a hundred are hung as a pair. Left out, half of those that can be. */
  doubleDoorPercent?: number;
  /** How many traps are set about the place. Left out, none: a dungeon is trapped on request. */
  trapCount?: number;
  /**
   * Whether a room off the way is locked, and opened with a lever that stands in another, rather than the last
   * room with a key. Left out, it is the last room, as nothing on a table works a lever by itself.
   */
  lever?: boolean;
}

/** How wide a passage may be cut, at its narrowest and at its widest. */
export interface CorridorWidths {
  least: number;
  most: number;
}

export interface DungeonBoardSize {
  width: number;
  height: number;
}

/** A requested room count rounded and kept within what the generator supports; not a number gives the fewest. */
export function clampRoomCount(roomCount: number): number {
  if (!Number.isFinite(roomCount)) return MIN_ROOM_COUNT;
  return clamp(Math.round(roomCount), MIN_ROOM_COUNT, MAX_ROOM_COUNT);
}

/** How each plan of masonry is dug, and the board it is dug on. */
const MASONRIES: Readonly<
  Record<
    MasonryPlan,
    { dig: (request: MasonryRequest, rng: () => number) => DungeonLayout; board: (rooms: number) => DungeonBoardSize }
  >
> = {
  halls: { dig: generateHalls, board: hallBoardFor },
  vaults: { dig: generateVaults, board: vaultBoardFor },
  caverns: { dig: generateCaverns, board: cavernBoardFor },
  keep: { dig: generateKeep, board: keepBoardFor },
};

/** What an atmosphere digs with: the shape of its cave, the plan of its rooms, or a plan of masonry, which needs no more. */
type Digging =
  | { cave: CaveShape; rooms?: undefined; masonry?: undefined }
  | { cave?: undefined; rooms: RoomPlan; masonry?: undefined }
  | { cave?: undefined; rooms?: undefined; masonry: MasonryPlan };

/** The plan of masonry an atmosphere is dug to, or null for one dug another way. */
function masonryOf({ algorithm }: DungeonAtmosphere): MasonryPlan | null {
  return MASONRY_PLANS.find((plan) => plan === algorithm) ?? null;
}

/** What the atmosphere digs with. Every atmosphere in the catalogue has what its algorithm asks for. */
function diggingOf(atmosphere: DungeonAtmosphere): Digging {
  const masonry = masonryOf(atmosphere);
  if (masonry) return { masonry };
  if (atmosphere.algorithm === 'cave' && atmosphere.cave) return { cave: atmosphere.cave };
  if (atmosphere.rooms) return { rooms: atmosphere.rooms };
  throw new Error(`The ${atmosphere.id} atmosphere has neither a cave shape nor a room plan`);
}

/** Whether a place has passages for anyone to say the width of: a place of masonry has none, or has them as they come. */
export function cutsCorridors(atmosphere: DungeonAtmosphere): boolean {
  return masonryOf(atmosphere) === null;
}

/** Whether doors are hung in pairs here as often as is asked: a place of masonry hangs one door to an opening, leaves and all. */
export function hangsDoorPairs(atmosphere: DungeonAtmosphere): boolean {
  return masonryOf(atmosphere) === null;
}

/** How wide a passage this atmosphere cuts when the room has not said otherwise. */
export function defaultCorridorWidth(atmosphere: DungeonAtmosphere): number {
  const digging = diggingOf(atmosphere);
  return clampCorridorWidth(digging.cave ? digging.cave.tunnelWidth : (digging.rooms?.corridor ?? 1));
}

/**
 * The widths a passage is cut between, held in order and within what a passage may be.
 *
 * A table that asks for one width asks for it at both ends, and a table that asks for nothing
 * is given whatever the atmosphere has always cut.
 */
export function corridorWidthsFor(atmosphere: DungeonAtmosphere, asked?: CorridorWidths): CorridorWidths {
  const fallback = defaultCorridorWidth(atmosphere);
  const most = clampCorridorWidth(asked?.most ?? fallback);
  const least = Math.min(most, clampCorridorWidth(asked?.least ?? fallback));
  return { least, most };
}

/**
 * How many cells wide and high the board for a dungeon of this many rooms is.
 *
 * A cave gets a smaller board than rooms and mazes, wider passages get a larger one, and neither side goes
 * past the most one scratch mask can cover. A place of masonry is dug on a board of this size and keeps no
 * more of it than it takes up.
 */
export function boardSizeFor(
  atmosphere: DungeonAtmosphere,
  roomCount: number,
  corridorWidth = defaultCorridorWidth(atmosphere)
): DungeonBoardSize {
  const rooms = clampRoomCount(roomCount);
  const masonry = masonryOf(atmosphere);
  if (masonry) {
    const { width, height } = MASONRIES[masonry].board(rooms);
    return { width: Math.min(MAX_BOARD_WIDTH, width), height: Math.min(MAX_BOARD_HEIGHT, height) };
  }
  if (atmosphere.algorithm === 'cave') {
    return {
      width: Math.min(MAX_BOARD_WIDTH, Math.round((24 + rooms * 2) * CAVE_BOARD_SCALE)),
      height: Math.min(MAX_BOARD_HEIGHT, Math.round((18 + Math.round(rooms * 1.5)) * CAVE_BOARD_SCALE)),
    };
  }
  // A maze fills whatever rock is left, so slack in the board is paid for in corridor. A wide
  // passage eats the board faster, so the board is given the room the passages want.
  const wide = clampCorridorWidth(corridorWidth);
  const spread = 1 + (wide - 1) * 0.5;
  const about = (atmosphere.about?.margin ?? 0) * 2;
  const width = Math.min(MAX_BOARD_WIDTH - about, Math.round((22 + rooms * 1.8) * spread));
  const height = Math.min(MAX_BOARD_HEIGHT - about, Math.round((16 + rooms * 1.4) * spread));
  if (atmosphere.rooms?.round) {
    // A round place on a square board, as much floor inside its round as the oblong board would hold,
    // and more for what its rim and the corners of the board leave no room to dig: as long a side as
    // the oblong board's longest, which holds as much inside its round as the largest oblong one.
    const round = Math.sqrt((width * height * 4) / Math.PI) * ROUND_SLACK;
    const side = fitBoardTo(Math.min(MAX_BOARD_WIDTH, Math.round(round)), wide);
    return { width: side, height: side };
  }
  return { width: fitBoardTo(width, wide), height: fitBoardTo(height, wide) };
}

/**
 * Lays out a whole dungeon floor for a request: rooms and mazes, a cave or masonry as the atmosphere says, then the
 * tunnel mouth when asked for, the room roles, the doors, the water of a place with water run through it,
 * and the furniture of a furnished place.
 *
 * Everything comes from the request's seed, so the same request gives the same dungeon on every peer.
 * Furniture is put in last, and only where the place is furnished, so that a place with none comes out
 * of its seed exactly as it always has; on hexes no container is stacked. A place with hidden doors has
 * the ways out of its first room dressed as wall. The water is run after the doors are hung, so that no
 * channel comes up against one, and before the furniture, so that nothing stands in it; it takes nothing
 * from the seed's chance, and the ground is dug for it once everything that stands on the ground is placed.
 * Lava that flows is let in once the stairs stand where they are going to, so it keeps clear of them, and
 * before the furniture, the traps and the lever, so none of them is set in it or on a bridge over it. A place
 * cut away from its rock is left its walls alone, some of them fallen in and pillars standing in its floor
 * where it is worn so.
 */
export function generateDungeon(request: DungeonRequest): DungeonLayout {
  const atmosphere = atmosphereById(request.atmosphere);
  const rooms = clampRoomCount(request.roomCount);
  const widths = corridorWidthsFor(atmosphere, request.corridorWidth);
  const asked = boardSizeFor(atmosphere, rooms, widths.most);
  const gridType = request.gridType ?? GridType.SQUARE;
  const roundOnHexes = Math.round(Math.min(asked.width, ROUND_HEX_LONGEST) * ROUND_HEX_FACTOR);
  const { width, height } =
    atmosphere.rooms?.round && isHexGrid(gridType)
      ? { width: roundOnHexes, height: roundOnHexes }
      : boardSizeOn(asked, { type: gridType, sizePx: 1 });
  const rng = seededRandom(request.seed);
  const digging = diggingOf(atmosphere);

  const layout = digging.masonry
    ? MASONRIES[digging.masonry].dig({ width, height, roomCount: rooms, seed: request.seed }, rng)
    : digging.cave
      ? generateCave(
          {
            width,
            height,
            chamberCount: rooms,
            wallFill: digging.cave.wallFill,
            iterations: digging.cave.iterations,
            birth: digging.cave.birth,
            survive: digging.cave.survive,
            minTunnel: widths.least,
            maxTunnel: widths.most,
            hazardPools: Math.round(digging.cave.hazardPoolsPerRoom * rooms),
            seed: request.seed,
          },
          rng
        )
      : generateRoomsAndMazes(
          {
            width,
            height,
            roomCount: rooms,
            minRoom: digging.rooms.minRoom,
            maxRoom: digging.rooms.maxRoom,
            windingPercent: digging.rooms.windingPercent,
            extraConnectorChance: digging.rooms.extraConnectorChance,
            wallBreakChance: digging.rooms.wallBreakChance,
            shapes: digging.rooms.shapes,
            minCorridor: widths.least,
            maxCorridor: widths.most,
            seed: request.seed,
            ...(digging.rooms.round
              ? {
                  round: (x: number, y: number) =>
                    cellCentre({ x, y }, { type: request.gridType ?? GridType.SQUARE, sizePx: 1 }),
                }
              : {}),
          },
          rng
        );

  if (atmosphere.worn) leavePillars(layout, atmosphere.worn, rng);
  // Cut before the roles are given out, so depth is counted from the mouth the party walks in by.
  if ((request.entrance ?? atmosphere.entrance) === 'tunnel') openTunnelMouth(layout);
  if (atmosphere.about) widenBoard(layout, atmosphere.about.margin);
  const hasPassages = digging.masonry !== undefined && digging.masonry !== 'halls';
  assignRoomRoles(layout, hasPassages ? waysByPassage : waysByDoor);
  if (atmosphere.roomSets) assignRoomSets(layout, atmosphere.roomSets, digging.masonry ? request.seed : 0);
  // Hung last, so that widening an opening cannot leave the room a key opens standing ajar.
  hangDoors(
    layout,
    {
      widths: request.doorWidth,
      doublePercent: request.doubleDoorPercent,
      wholeGates: !hangsDoorPairs(atmosphere),
    },
    rng
  );
  if (digging.masonry) {
    settleMasonry(layout);
    standStairsByWalls(layout);
  } else if (atmosphere.cutAway) {
    cutAwayRock(layout);
    if (atmosphere.worn) wearWalls(layout, atmosphere.worn, rng, atmosphere.about !== undefined);
    if (atmosphere.stairModels) standStairsByWalls(layout);
  }
  if (atmosphere.hazard?.flows) pourLava(layout, rng);
  if (atmosphere.hiddenDoors) hideDoorsOf(layout, 0);
  if (atmosphere.waterways) cutWaterways(layout, atmosphere.waterways);
  if (atmosphere.furnishings) {
    const stacksContainers = !isHexGrid(request.gridType ?? GridType.SQUARE);
    layout.furnishings = furnishRooms(layout, atmosphere.furnishings, rng, { stacksContainers });
  }
  // Set last of all, and only where any were asked for, so that a place with none comes out of
  // its seed exactly as it always has - and so that a trap is never set under the furniture.
  const traps = clampTrapCount(request.trapCount);
  if (traps > 0) layout.traps = placeTraps(layout, traps, rng);
  if (request.lever) lockByLever(layout, rng);
  if (atmosphere.about) layout.relief = turfAbout(layout, gridType);
  if (atmosphere.waterways) {
    layout.relief = reliefOfWaterways(layout, atmosphere.waterways, request.gridType ?? GridType.SQUARE);
  }
  return layout;
}

/**
 * Puts a place of masonry right once its doors are hung: an arch a door was hung in, as the way into a
 * room a key opens is, is no longer one, stone cut away for a door wears no look, and the rock no part
 * of the place touches is none of it.
 */
function settleMasonry(layout: DungeonLayout): void {
  layout.arches = layout.arches?.filter((arch) => cellAt(layout, arch.x, arch.y) === DungeonCell.Corridor);
  layout.stones = layout.stones?.filter((stone) => cellAt(layout, stone.x, stone.y) === DungeonCell.Rock);
  layout.outside = buriedRock(layout);
}

export interface DungeonPlan {
  layout: DungeonLayout;
  atmosphere: DungeonAtmosphere;
  blocks: MapBlocks;
}

/** The whole thing worked out but not yet built, which is what the preview and the estimate read. */
export function planDungeon(
  request: DungeonRequest,
  options: DungeonBlockOptions = DEFAULT_BLOCK_OPTIONS
): DungeonPlan {
  const atmosphere = atmosphereById(request.atmosphere);
  const layout = generateDungeon(request);
  const grid: MapGrid = { type: request.gridType ?? GridType.SQUARE, sizePx: 1 };
  const span = mergeSpanFor(grid, MAX_MERGE_SPAN);
  return {
    layout,
    atmosphere,
    blocks: layoutToBlocks(layout, atmosphere, { ...options, mergeSpan: span, gridType: grid.type }),
  };
}
