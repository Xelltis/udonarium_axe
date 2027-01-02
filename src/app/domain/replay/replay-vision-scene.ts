import { ambienceBrightnessOf } from '@axe/domain/effect/ambience/ambience-brightness';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { type ReplayBoard, replayBoardOf } from '@axe/domain/replay/replay-board-index';
import { replayValueOfNamed } from '@axe/domain/replay/replay-data-tree';
import { syncValueOf } from '@axe/domain/replay/replay-diff';
import type { ReplayViewer } from '@axe/domain/replay/replay-event';
import type { ReplayObjectSnapshot } from '@axe/domain/replay/replay-keyframe';
import { type ReplayStoreys, replayStoreysOf, replayStoreyTag } from '@axe/domain/replay/replay-storeys';
import { type ReplayParties, replayPartiesIn } from '@axe/domain/replay/replay-visibility';
import { CellBits, decodeCellBits } from '@axe/domain/tabletop/fog/cell-bits';
import { cellCount, type CellGrid, cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import type { ExploredGround } from '@axe/domain/tabletop/fog/fog-cover';
import { DEFAULT_FOG_COLOR, fogRules } from '@axe/domain/tabletop/fog/fog-mode';
import { computeVisibleCellsFor, type VisibleCellsOptions } from '@axe/domain/tabletop/fog/visible-cells';
import { visibleCellsLightKey, VisibleCellsMemo, visionSourceKey } from '@axe/domain/tabletop/fog/visible-cells-memo';
import { readGroundChunk } from '@axe/domain/tabletop/ground/ground-chunk-data';
import { groundHeightsOn } from '@axe/domain/tabletop/ground/ground-heights';
import {
  FLAT_GROUND,
  groundHeightPxAt,
  type GroundSurface,
  groundSurfaceOf,
} from '@axe/domain/tabletop/ground/ground-surface';
import { SegmentIndexes } from '@axe/domain/tabletop/los/segment-index';
import { rectangleSegments, type TallSegment } from '@axe/domain/tabletop/los/segments';
import { pieceCentreOffsetPx } from '@axe/domain/tabletop/move/piece-on-grid';
import { EyeStoreys } from '@axe/domain/tabletop/storeys/eye-storeys';
import {
  type FloorPoint,
  floorSeenAt,
  isOverFloorSeen,
  type StoreyFloors,
} from '@axe/domain/tabletop/storeys/floor-between';
import { benchIdOf, standsInPlay } from '@axe/domain/tabletop/table-surface';
import {
  computeOverlayPlan,
  eyeHeightPx,
  guestSeatOf,
  isOwnEye,
  isPartyEye,
  isPointVisibleFrom,
  type LightSegment,
  type OverlayPlan,
  ownedSources,
  partyEyeOwners,
  playersAmong,
  playerSeatOf,
  type SceneBrightness,
  type SceneLight,
  type SceneViewer,
  type SceneVisionSource,
  type ShadowCaster,
  type VisionScene,
} from '@axe/domain/tabletop/vision-scene';
import {
  collectBrightAreas,
  collectSegments,
  type LightAnchor,
  type SceneAmbience,
  type SceneBlock,
  sceneLightFrom,
  type SceneStandingTable,
  tableSurfaceDims,
} from '@axe/domain/tabletop/vision-scene-standing';
import {
  asVisionShape,
  facingBearing,
  VISION_SHAPE_DEFAULTS,
  visionLobesOf,
  VisionShape,
  type VisionSpec,
} from '@axe/domain/tabletop/vision-shape';
import {
  DEFAULT_LIGHT_COLOR,
  type LightAnimation,
  LightCategory,
  type LightPreset,
  type LightSpec,
  VisionType,
} from '@axe/domain/tabletop/vision-types';

/**
 * Rebuilds the darkness, the sight and the lights of a recorded board.
 *
 * At a live table the vision service builds the same thing from the store. Here there is only the
 * snapshot of a keyframe, so each thing on it is read into the shape the table's own assembly reads
 * (`vision-scene-standing`): the walls, the banks nobody sees through, the patches held at a brightness
 * of their own, the cells a wall stands on and where a light hangs are all cut by the very functions
 * the table cuts its own with, and the judging itself is left to the same place. Written twice they
 * would surely drift apart.
 */

const TABLE_ALIAS = 'game-table';
const SELECTER_ALIAS = 'TableSelecter';
const CHARACTER_ALIAS = 'character';
const TERRAIN_ALIAS = 'terrain';
const AMBIENCE_ALIAS = 'table-ambience';
const LIGHT_ALIAS = 'light-source';
const PEER_CURSOR_ALIAS = 'PeerCursor';
const PARTY_ALIAS = 'party';
const TABLE_PLACE = 'table';
/** How many cells tall a table's outer walls stand where it says nothing, as a new table starts (`GameTable.wallHeight`). */
const DEFAULT_WALL_HEIGHT_CELLS = 10;

/**
 * The table being viewed in the snapshot, as the table selector names it, or the first table there is.
 *
 * Null when the snapshot holds no table.
 */
export function replayViewTableOf(snapshots: readonly ReplayObjectSnapshot[]): ReplayObjectSnapshot | null {
  return replayViewTableIn(replayBoardOf(snapshots));
}

/** The table being viewed on a recorded board (see {@link replayViewTableOf}). */
export function replayViewTableIn(board: ReplayBoard): ReplayObjectSnapshot | null {
  const tables = board.ofKind(TABLE_ALIAS);
  if (tables.length < 1) return null;

  const selecter = board.ofKind(SELECTER_ALIAS)[0];
  const wanted = selecter ? text(selecter, 'viewTableIdentifier') : '';
  return tables.find((table) => table.identifier === wanted) ?? tables[0];
}

/**
 * The seat a video is made for, as the live table's vision service makes its own: the game master
 * sees everything; a player sees through their own pieces and those of the parties they are in, by
 * a character of theirs, wherever it is, or by being named one of its players; a guest sees through
 * the pieces of the players in the room just then (`guestSeatOf`). What it is shown of a piece in
 * stealth, and what it sees in the dark and under the fog, answer to this seat.
 */
export function replaySeatOf(snapshots: readonly ReplayObjectSnapshot[], viewer: ReplayViewer): SceneViewer {
  return replaySeatIn(replayBoardOf(snapshots), viewer);
}

/** The seat a recorded board is read for (see {@link replaySeatOf}). */
export function replaySeatIn(board: ReplayBoard, viewer: ReplayViewer): SceneViewer {
  return seatAmong(viewer, () => replayRosterOf(board));
}

/** The seat of a viewer among those the room holds, asked for only for a seat that turns on them. */
function seatAmong(viewer: ReplayViewer, room: () => ReplayParties): SceneViewer {
  const userId = viewer.userId;
  if (viewer.role === PeerRole.GameMaster) return { userId, isGameMaster: true };
  const { members, parties, players } = room();
  if (viewer.role === PeerRole.Guest) return guestSeatOf(userId, players);
  return playerSeatOf(userId, members, parties);
}

/** The roster of each board, with what stood for it as it was read (`ReplayBoard.rosterVersion`). */
const rosters = new WeakMap<ReplayBoard, { version: unknown; roster: ReplayParties }>();

/**
 * Who stands in which party on a recorded board, and who is in the room as a player (`replayPartiesIn`),
 * read again only once the board says either changed (`ReplayBoard.rosterVersion`).
 */
export function replayRosterOf(board: ReplayBoard): ReplayParties {
  const version = board.rosterVersion();
  const kept = rosters.get(board);
  if (kept && kept.version === version) return kept.roster;
  const roster = replayPartiesIn([
    ...board.ofKind(CHARACTER_ALIAS),
    ...board.ofKind(PARTY_ALIAS),
    ...board.ofKind(PEER_CURSOR_ALIAS),
  ]);
  rosters.set(board, { version, roster });
  return roster;
}

/**
 * The darkness, fog, lights, sight, walls and shadow casters of a recorded board, in the shape
 * the live vision code judges.
 *
 * It is built whether or not the table uses darkness. Null when there is no table or its grid
 * has no size.
 */
export function buildReplayVisionScene(snapshots: readonly ReplayObjectSnapshot[]): VisionScene | null {
  const board = replayBoardOf(snapshots);
  const table = replayViewTableIn(board);
  return table ? sceneOf(board, table, replayGroundOf(board, table)) : null;
}

/**
 * What stands on the table in view as the scene reads it, cut by the table's own assembly: the edges in
 * the way of sight and of light, the patches held at a brightness of their own, and the blocks they were
 * cut from, which the cells a wall stands on are cut from too.
 */
interface ReplayStanding {
  readonly sightSegments: TallSegment[];
  readonly lightSegments: LightSegment[];
  readonly brightAreas: SceneBrightness[];
  readonly blocks: readonly SceneBlock[];
  /** The lights the blocks that give off light shine, which change only as the blocks do. */
  readonly blockLights: SceneLight[];
}

function sceneOf(
  board: ReplayBoard,
  table: ReplayObjectSnapshot,
  ground: GroundSurface,
  standing?: (build: () => ReplayStanding) => ReplayStanding
): VisionScene | null {
  const gridSize = number(table, 'gridSize', 50);
  if (gridSize <= 0) return null;

  const widthPx = number(table, 'width', 20) * gridSize;
  const heightPx = number(table, 'height', 20) * gridSize;
  const measure = measureOf(board);
  const build = () => standingOf(board, table, gridSize, widthPx, heightPx, measure, ground);
  const held = standing ? standing(build) : build();
  const standingOnFloor = charactersOn(board);

  return {
    darknessEnabled: flag(table, 'darknessEnabled'),
    fogEnabled: flag(table, 'fogEnabled'),
    darknessLevel: number(table, 'darknessLevel', 1),
    ambientColor: text(table, 'ambientColor') || '#000000',
    globalIllumination: number(table, 'globalIllumination'),
    gridSize,
    gridType: number(table, 'gridType'),
    snapLightToGrid: flag(table, 'lightSnapToGrid'),
    widthPx,
    heightPx,
    lights: [...lightsOf(board, table, gridSize, measure, ground), ...held.blockLights],
    visionSources: visionSourcesOf(board, standingOnFloor, gridSize, measure, ground),
    sightSegments: held.sightSegments,
    lightSegments: held.lightSegments,
    shadowCasters: shadowCastersOf(board, standingOnFloor, gridSize, measure),
    brightAreas: held.brightAreas,
  };
}

/**
 * What stands on a recorded table as the scene reads it (see {@link ReplayStanding}): the table, its
 * blocks and the patches of air laid over it, each read into the shape the table's assembly reads, and
 * cut by it (`collectSegments`, `collectBrightAreas`).
 */
function standingOf(
  board: ReplayBoard,
  table: ReplayObjectSnapshot,
  gridSize: number,
  widthPx: number,
  heightPx: number,
  measure: Measure,
  ground: GroundSurface
): ReplayStanding {
  const view: SceneStandingTable = {
    wallHeight: number(table, 'wallHeight', DEFAULT_WALL_HEIGHT_CELLS),
    showNorthWall: flag(table, 'showNorthWall'),
    showSouthWall: flag(table, 'showSouthWall'),
    showWestWall: flag(table, 'showWestWall'),
    showEastWall: flag(table, 'showEastWall'),
    terrains: terrainsOf(board, table.identifier).map((terrain) => blockOf(board, terrain, measure)),
    ambiences: board
      .ofKind(AMBIENCE_ALIAS)
      .filter((one) => one.syncData['parentIdentifier'] === table.identifier)
      .map((one) => ambienceOf(one, measure)),
  };
  const { sight, light } = collectSegments(view, gridSize, widthPx, heightPx, ground);
  const shine = lightShinerOf(table, gridSize, measure, ground);
  return {
    sightSegments: sight,
    lightSegments: light,
    brightAreas: collectBrightAreas(view, gridSize),
    blocks: view.terrains,
    blockLights: terrainsOf(board, table.identifier)
      .filter((terrain) => flag(terrain, 'lightEnabled'))
      .map((terrain) =>
        shine(
          terrain,
          terrain,
          (measure(terrain, 'width', 1) * gridSize) / 2,
          (measure(terrain, 'depth', 1) * gridSize) / 2
        )
      ),
  };
}

/**
 * A recorded block as the table's assembly reads one (`Terrain`): how large it is and how high it
 * stands, as its sheet writes it, whether its sides are walls, and whether they stop a look or a light
 * just then, which a door standing open does not.
 */
function blockOf(board: ReplayBoard, terrain: ReplayObjectSnapshot, measure: Measure): SceneBlock {
  return keptFor(blocksKept, terrain, [board.sheetOf(terrain.identifier), measure], () => {
    const open = isDoor(terrain) && flag(terrain, 'isDoorOpen');
    return {
      location: locationOf(terrain),
      width: measure(terrain, 'width', 1),
      depth: measure(terrain, 'depth', 1),
      height: measure(terrain, 'height', 1),
      altitude: measure(terrain, 'altitude'),
      posZ: number(terrain, 'posZ'),
      rotate: number(terrain, 'rotate'),
      hasWall: (number(terrain, 'mode', TERRAIN_SHOWS_ALL) & TERRAIN_SHOWS_WALLS) !== 0,
      blocksSightNow: flag(terrain, 'blocksSight') && !open,
      blocksLightNow: flag(terrain, 'blocksLight') && !open,
      lightEnabled: flag(terrain, 'lightEnabled'),
      ...replayStoreyTag(terrain),
    };
  });
}

const blocksKept = new WeakMap<ReplayObjectSnapshot, { against: readonly unknown[]; value: SceneBlock }>();

/**
 * A recorded patch of air as the table's assembly reads one (`TableAmbience`): where it lies, how large
 * it is and how high it hangs, as its sheet writes it, whether nobody sees through it, and how bright it
 * holds the ground under it.
 */
function ambienceOf(ambience: ReplayObjectSnapshot, measure: Measure): SceneAmbience {
  return {
    location: locationOf(ambience),
    width: measure(ambience, 'width', 1),
    height: measure(ambience, 'height', 1),
    altitude: measure(ambience, 'altitude'),
    blocksSight: flag(ambience, 'blocksSight'),
    shade: ambienceBrightnessOf(syncValueOf(ambience.syncData, 'brightness')),
  };
}

const GROUND_FIELD_ALIAS = 'ground-field';
const GROUND_CHUNK_ALIAS = 'ground-chunk';

/**
 * The raised ground of a recorded table, read from the chunks hanging under it as the table reads its
 * own (`readGroundChunk`, `groundSurfaceOf`); flat where it keeps none.
 */
export function replayGroundOf(board: ReplayBoard, table: ReplayObjectSnapshot): GroundSurface {
  const [field, ...chunks] = groundSnapshotsOf(board, table);
  if (!field) return FLAT_GROUND;
  const read = chunks
    .map((one) =>
      readGroundChunk({
        cx: text(one, 'cx'),
        cy: text(one, 'cy'),
        heights: text(one, 'heights'),
        paint: text(one, 'paint'),
        treads: text(one, 'treads'),
      })
    )
    .filter((chunk) => chunk !== null);
  return groundSurfaceOf(read);
}

/** What a seat is shown of a recorded board through the dark and the fog, as the live table shows it. */
export interface ReplaySight {
  readonly seat: SceneViewer;
  /** The scene the table's rules of sight are read against; null where it is not worked out. */
  readonly scene: VisionScene | null;
  /**
   * The darkness drawn over the board, with the lights the seat is shown; null where the table uses none.
   * Worked out the first time it is asked for, as what only asks who sees what never needs it.
   */
  readonly plan: OverlayPlan | null;
  /**
   * The ground the party has walked to, as the seat reads it; null where the fog keeps nothing from it.
   * Worked out the first time it is asked for, as a seat asked only about its own pieces never needs it.
   */
  readonly fog: ReplayFog | null;
  /** The pieces the party has met under the fog, on a table that follows them; none where the fog keeps nothing. */
  readonly found: ReadonlySet<string>;
  /** Whether the light of a thing that shines is shown to the seat: every light where the table is not dark. */
  shines(identifier: string): boolean;
  /** Whether the seat sees a point of the table at a height, in table pixels, by the live table's own rule. */
  sees(x: number, y: number, z: number): boolean;
}

/**
 * A recorded board as every seat's sight is read against it: the table in view, the scene the table's
 * rules of sight read, and the raised ground under it, worked out once whoever is asking. The scene is
 * left unworked where the table keeps nothing in the dark or under the fog, as nothing there turns on it.
 */
export interface ReplayVision {
  readonly board: ReplayBoard;
  readonly table: ReplayObjectSnapshot | null;
  readonly scene: VisionScene | null;
  readonly ground: GroundSurface;
  /** The storeys of what is built on the table, and up to which it is drawn; left out where it has but the ground. */
  readonly storeys?: ReplayStoreys;
  /** What is kept from one board of the recording to the next, for what reads a recording board after board. */
  readonly cache: ReplayVisionCache;
}

/**
 * What reading a recording board after board keeps from one board to the next: the walls and the raised
 * ground of the table in view, for as long as nothing they are made of changes, what the fog is read
 * against on them, and the cells each pair of eyes reaches, for as long as neither the eyes nor what they
 * look through change.
 */
export class ReplayVisionCache {
  readonly memo = new VisibleCellsMemo();
  private ground: { key: readonly unknown[]; ground: GroundSurface } | null = null;
  private standing: { key: readonly unknown[]; standing: ReplayStanding } | null = null;
  private fogGround: { standing: unknown; grid: string; ground: FogGround } | null = null;

  /**
   * The raised ground of a table, read again only when the table or the chunks under it changed: each
   * of them stays the one object it is until something is played onto it.
   */
  groundOf(board: ReplayBoard, table: ReplayObjectSnapshot): GroundSurface {
    const key = [table, board.versionOf(GROUND_FIELD_ALIAS), board.versionOf(GROUND_CHUNK_ALIAS)];
    if (this.ground && sameItems(this.ground.key, key)) return this.ground.ground;
    const ground = replayGroundOf(board, table);
    this.ground = { key, ground };
    return ground;
  }

  /**
   * What stands on the table as the scene reads it (see {@link ReplayStanding}), made again only when
   * the table, its raised ground, or its blocks, its patches of air or their sheets changed.
   */
  standingOf(board: ReplayBoard, table: ReplayObjectSnapshot, build: () => ReplayStanding): ReplayStanding {
    const key = [
      table,
      board.versionOf(GROUND_FIELD_ALIAS),
      board.versionOf(GROUND_CHUNK_ALIAS),
      board.versionOf(TERRAIN_ALIAS),
      board.versionOf(AMBIENCE_ALIAS),
    ];
    if (this.standing && sameItems(this.standing.key, key)) return this.standing.standing;
    const standing = build();
    this.standing = { key, standing };
    return standing;
  }

  /** What the fog over a grid is read against (see {@link FogGround}), worked out again only with the walls. */
  fogGroundOf(
    standing: ReplayStanding,
    grid: CellGrid,
    ground: GroundSurface,
    gridSize: number,
    floors: StoreyFloors | null
  ): FogGround {
    const gridKey = `${grid.cols}:${grid.rows}:${grid.type}:${grid.sizePx}`;
    const kept = this.fogGround;
    if (kept && kept.standing === standing && kept.grid === gridKey) return kept.ground;
    const fogGround: FogGround = {
      indexes: new SegmentIndexes(standing.sightSegments, gridSize * SIGHT_INDEX_BUCKET_CELLS),
      eyes: new EyeStoreys({ floors, grid, blocks: standing.blocks, ground, heights: groundHeightsOn(grid, ground) }),
    };
    this.fogGround = { standing, grid: gridKey, ground: fogGround };
    return fogGround;
  }
}

/**
 * What the cells a pair of eyes reaches under the fog are read against besides the eyes, as the table
 * reads its own: the walls bucketed by where they stand, and by the storey an eye is on how high the ground
 * stands under each cell, and the cells a wall stands on, so one is asked about at its face.
 */
interface FogGround {
  readonly indexes: SegmentIndexes;
  readonly eyes: EyeStoreys;
}

/** The raised ground under a table as it is kept: the field, then its chunks. */
function groundSnapshotsOf(board: ReplayBoard, table: ReplayObjectSnapshot): ReplayObjectSnapshot[] {
  const field = board.ofKind(GROUND_FIELD_ALIAS).find((one) => one.syncData['parentIdentifier'] === table.identifier);
  if (!field) return [];
  return [
    field,
    ...board.ofKind(GROUND_CHUNK_ALIAS).filter((one) => one.syncData['parentIdentifier'] === field.identifier),
  ];
}

function sameItems(a: readonly unknown[], b: readonly unknown[]): boolean {
  return a.length === b.length && a.every((item, index) => item === b[index]);
}

/**
 * A recorded board as every seat's sight is read against it (see {@link ReplayVision}). Nothing is worked
 * out where `worked` is false, as for a pass that only counts the pictures. `cache` keeps what does not
 * change from one board to the next, for what reads a recording board after board.
 */
export function replayVisionOf(
  board: ReplayBoard,
  worked = true,
  cache: ReplayVisionCache = new ReplayVisionCache()
): ReplayVision {
  const table = replayViewTableIn(board);
  if (!worked || !table || !(flag(table, 'darknessEnabled') || flag(table, 'fogEnabled'))) {
    return { board, table, scene: null, ground: FLAT_GROUND, cache };
  }
  const ground = cache.groundOf(board, table);
  const scene = sceneOf(board, table, ground, (build) => cache.standingOf(board, table, build));
  const storeys = scene && replayStoreysOf(board, table.identifier, scene.gridSize);
  if (scene && storeys) scene.floors = storeys.floors;
  return { board, table, scene, ground, cache, ...(storeys ? { storeys } : {}) };
}

/**
 * What a seat is shown of a recorded board through the dark and the fog.
 *
 * In the dark the seat is shown the pool of a light only where it sees the light, as the table cuts
 * the light back to what the seat sees, so a lamp shut in a room the seat cannot see shows nothing of
 * where it stands. Under the fog it is shown what the party has walked to (see {@link ReplayFog}).
 * Nothing is worked out where `worked` is false, as for a pass that only counts the pictures: the seat
 * is then shown everything but what it is kept from in stealth.
 */
export function replaySightOf(
  snapshots: readonly ReplayObjectSnapshot[],
  viewer: ReplayViewer,
  worked = true
): ReplaySight {
  return replaySightIn(replayVisionOf(replayBoardOf(snapshots), worked), viewer);
}

/** What a seat is shown of a recorded board through the dark and the fog (see {@link replaySightOf}). */
export function replaySightIn(vision: ReplayVision, viewer: ReplayViewer): ReplaySight {
  const seat = seatAmong(viewer, () => replayRosterOf(vision.board));
  const { table, scene } = vision;
  if (!table || !scene) {
    return { seat, scene: null, plan: null, fog: null, found: NO_PIECES, shines: () => true, sees: () => true };
  }
  let own: SceneVisionSource[] | null = null;
  const sees = (x: number, y: number, z: number): boolean =>
    seat.isGameMaster || isPointVisibleFrom(scene, x, y, (own ??= ownedSources(scene, seat)), z);
  let shown: SceneLight[] | null = null;
  const shownLights = (): SceneLight[] =>
    (shown ??= scene.darknessEnabled
      ? scene.lights.filter((light) => seat.isGameMaster || sees(light.x, light.y, light.z))
      : scene.lights);
  let shining: ReadonlySet<string> | null = null;
  let plan: OverlayPlan | null | undefined;
  let fog: ReplayFog | null | undefined;
  const fogKept = scene.fogEnabled && !seat.isGameMaster;
  return {
    seat,
    scene,
    get plan() {
      if (plan === undefined) {
        plan = scene.darknessEnabled
          ? computeOverlayPlan(seenFromAbove(scene, shownLights(), vision.storeys), seat)
          : null;
      }
      return plan;
    },
    get fog() {
      if (fog === undefined) fog = fogKept ? replayFogOf(vision, table, scene, seat) : null;
      return fog;
    },
    get found() {
      return fogKept ? partyFogOf(vision, table, scene).found : NO_PIECES;
    },
    shines: (identifier) => {
      if (!scene.darknessEnabled) return true;
      shining ??= new Set(shownLights().map((light) => light.sourceId));
      return shining.has(identifier);
    },
    sees,
  };
}

/** The scene with the lights given, and of those only the ones that shine on what is drawn of the table, as it is from above. */
function seenFromAbove(scene: VisionScene, lights: SceneLight[], storeys?: ReplayStoreys): VisionScene {
  if (!storeys) return { ...scene, lights };
  const { floors, shown } = storeys;
  const isMet = (point: FloorPoint) => isOverFloorSeen(floors, point, shown);
  const over = (light: SceneLight) => ({ ...light, floorPx: floorSeenAt(floors, light.x, light.y, shown).topPx });
  return { ...scene, lights: lights.filter(isMet).map(over), visionSources: scene.visionSources.filter(isMet) };
}

/**
 * The fog over a recorded board as a seat reads it, as the live table's vision service works it out:
 * the ground the party has walked to, which is what the party's eyes reach now with, on a table that
 * remembers it, the record of where it has been; what the seat's own eyes reach now, or that whole
 * ground where ground once cleared is held lit; and the pieces the party has met, on a table that
 * follows them. The eyes look over the raised ground as the table's do, a cell on it asked about at an
 * eye's height above its ground, and a cell a wall stands on asked about at its face.
 */
export interface ReplayFog extends ExploredGround {
  readonly visible: CellBits;
  /** Whether ground once walked to keeps showing what stands on it. */
  readonly rememberSeen: boolean;
  readonly found: ReadonlySet<string>;
  /** What the fog is made of. */
  readonly color: string;
}

/** How many cells across each bucket of the walls is, as the table buckets them to find what stops an eye. */
const SIGHT_INDEX_BUCKET_CELLS = 2;
const FOG_MEMORY_ALIAS = 'fog-memory';
const NO_PIECES: ReadonlySet<string> = new Set();

function replayFogOf(
  vision: ReplayVision,
  table: ReplayObjectSnapshot,
  scene: VisionScene,
  seat: SceneViewer
): ReplayFog | null {
  if (!scene.fogEnabled || seat.isGameMaster) return null;
  const party = partyFogOf(vision, table, scene);
  const own = scene.visionSources
    .filter((source) => isOwnEye(seat, source))
    .map((source) => [source, party.cellsOf(source)] as const);
  return {
    grid: party.grid,
    explored: party.explored,
    visible: party.rules.clearedStaysLit ? party.explored : own.length > 0 ? party.drawn(own) : party.shared,
    rememberSeen: party.rules.remembersGround,
    found: party.found,
    color: text(table, 'fogColor') || DEFAULT_FOG_COLOR,
  };
}

/** The fog over a recorded board as the party has cleared it, the same whichever seat reads it. */
interface PartyFog {
  readonly grid: CellGrid;
  readonly shared: CellBits;
  readonly explored: CellBits;
  readonly found: ReadonlySet<string>;
  readonly rules: ReturnType<typeof fogRules>;
  /** The cells a pair of eyes reaches, worked out once for every seat and kept from board to board. */
  cellsOf(source: SceneVisionSource): CellBits;
  /** The cells eyes reach between them, as the table is drawn from above. */
  drawn(eyes: Iterable<readonly [SceneVisionSource, CellBits]>): CellBits;
}

const partyFogs = new WeakMap<ReplayVision, PartyFog>();

function partyFogOf(vision: ReplayVision, table: ReplayObjectSnapshot, scene: VisionScene): PartyFog {
  const kept = partyFogs.get(vision);
  if (kept) return kept;
  const { grid, owners, cellsOf, storeys } = eyesOf(vision, table, scene);
  const count = cellCount(grid);
  const from = vision.storeys?.shown ?? 1;
  const drawn = (eyes: Iterable<readonly [SceneVisionSource, CellBits]>) =>
    storeys.seenFrom(storeys.reachedBy(eyes), from);
  const partys = scene.visionSources.filter((source) => isPartyEye(source, owners));
  const reached = storeys.reachedBy(partys.map((source) => [source, cellsOf(source)] as const));
  const shared = storeys.seenFrom(reached, from);
  const rules = fogRules(text(table, 'fogMode'));
  const memory = rules.remembersGround ? fogMemoryOf(vision.board, table) : null;
  const known = reached.map((cells) => cells.copy());
  if (memory && sameMemoryGrid(memory, grid)) {
    const kept = [text(memory, 'bits'), ...text(memory, 'upper').split(' ')];
    known.forEach((cells, at) => kept[at] && cells.or(decodeCellBits(kept[at], count)));
  }
  const explored = storeys.seenFrom(known, from);
  const found =
    memory && rules.tracksFoundPieces ? new Set(text(memory, 'found').split(' ').filter(Boolean)) : NO_PIECES;
  const fog: PartyFog = { grid, shared, explored, found, rules, cellsOf, drawn };
  partyFogs.set(vision, fog);
  return fog;
}

/**
 * Works out ahead the cells of one pair of eyes that the fog over a recorded board is read from and that
 * are not yet kept, as reading the fog would, and answers whether it worked one out: nothing is left once
 * it answers false, as where the board keeps no fog. The eyes are the party's, which every seat's fog is
 * made from, and those nobody has claimed, which every seat looks through. What reads a recording a
 * stretch at a time calls it between the events, so that the walls moving leaves no one event to work
 * out every pair of eyes at once.
 */
export function readReplayFogAhead(vision: ReplayVision): boolean {
  const { table, scene } = vision;
  if (!table || !scene?.fogEnabled) return false;
  const eyes = eyesOf(vision, table, scene);
  const asked = scene.visionSources.filter(
    (source) => isPartyEye(source, eyes.owners) || (source.owner === '' && source.type !== VisionType.BLIND)
  );
  const next = asked.find((source) => !eyes.holds(source));
  if (!next) return false;
  eyes.cellsOf(next);
  return true;
}

/**
 * The eyes on a recorded board under the fog as every seat reads them: the grid the fog is cut into,
 * whose eyes make up the party's, and the cells each pair reaches, worked out once and kept from board
 * to board for as long as neither the eyes nor what they look through change.
 */
interface BoardEyes {
  readonly grid: CellGrid;
  readonly owners: ReadonlySet<string>;
  /** The storey each pair is on, for what they reach to be told of each by itself. */
  readonly storeys: EyeStoreys;
  cellsOf(source: SceneVisionSource): CellBits;
  /** Whether the cells of a pair of eyes are kept, so that {@link cellsOf} answers without working them out. */
  holds(source: SceneVisionSource): boolean;
}

const boardEyes = new WeakMap<ReplayVision, BoardEyes>();

function eyesOf(vision: ReplayVision, table: ReplayObjectSnapshot, scene: VisionScene): BoardEyes {
  const kept = boardEyes.get(vision);
  if (kept) return kept;
  const grid = cellGridOf(
    number(table, 'width', 20),
    number(table, 'height', 20),
    scene.gridSize,
    number(table, 'gridType')
  );
  const standing = vision.cache.standingOf(vision.board, table, () =>
    standingOf(
      vision.board,
      table,
      scene.gridSize,
      scene.widthPx,
      scene.heightPx,
      measureOf(vision.board),
      vision.ground
    )
  );
  const ground = vision.cache.fogGroundOf(standing, grid, vision.ground, scene.gridSize, scene.floors ?? null);
  const optionsFor = (source: SceneVisionSource): VisibleCellsOptions => ({
    ...{ scene, grid, indexes: ground.indexes },
    ...ground.eyes.surroundingsOf(source),
  });
  const surroundings = [standing, ground, visibleCellsLightKey(scene)];
  const memo = vision.cache.memo;
  const eyes: BoardEyes = {
    grid,
    owners: partyEyeOwners(replayRosterOf(vision.board).players, scene.visionSources),
    storeys: ground.eyes,
    cellsOf: (source) =>
      memo.recall(source.sourceId, sourceKeyOf(source), surroundings, () =>
        computeVisibleCellsFor(source, optionsFor(source))
      ),
    holds: (source) => memo.holds(source.sourceId, sourceKeyOf(source), surroundings),
  };
  boardEyes.set(vision, eyes);
  return eyes;
}

/**
 * What a pair of eyes is to the cells it reaches (`visionSourceKey`), worked out once for each pair: a
 * board played forward holds the very pair it held while nothing was played onto its piece.
 */
function sourceKeyOf(source: SceneVisionSource): string {
  let key = sourceKeys.get(source);
  if (key === undefined) {
    key = visionSourceKey(source);
    sourceKeys.set(source, key);
  }
  return key;
}

const sourceKeys = new WeakMap<SceneVisionSource, string>();

/** The record of where the party has been on a table, kept under the table. */
function fogMemoryOf(board: ReplayBoard, table: ReplayObjectSnapshot): ReplayObjectSnapshot | null {
  return board.ofKind(FOG_MEMORY_ALIAS).find((one) => one.syncData['parentIdentifier'] === table.identifier) ?? null;
}

/** Whether the record was written for a grid numbered as this one is, as the record itself asks. */
function sameMemoryGrid(memory: ReplayObjectSnapshot, grid: CellGrid): boolean {
  return (
    number(memory, 'cols') === grid.cols &&
    number(memory, 'rows') === grid.rows &&
    number(memory, 'gridType') === grid.type
  );
}

/**
 * The shape of a piece's sight, as a snapshot has it.
 *
 * A snapshot that never wrote a field falls back to what the table itself starts a piece
 * with, read from the one place those are written down. Spelled out again here, tuning the
 * table's defaults would leave the replay drawing a sight the piece never had.
 */
function shapeOf(character: ReplayObjectSnapshot): VisionSpec {
  const shape = asVisionShape(text(character, 'visionShape'));
  const def = VISION_SHAPE_DEFAULTS[shape === VisionShape.CUSTOM ? VisionShape.CONE : shape];
  return {
    shape,
    coneAngle: number(character, 'visionConeAngle', def.coneAngle),
    coneCount: number(character, 'visionConeCount', def.coneCount),
    backAngle: number(character, 'visionBackAngle', def.backAngle),
    backScale: number(character, 'visionBackScale', def.backScale),
    peripheralScale: number(character, 'visionPeripheralScale', def.peripheralScale),
    direction: 0,
    lobes: text(character, 'visionLobes'),
  };
}

/**
 * Whether what follows a piece is off the table with it, as the live table's `isCarriedAway` judges
 * it: the piece is in the recording but not out on the table, as one put away, put out of sight or in
 * the graveyard is. Following nothing, or a piece gone from the recording, it is where it lies itself.
 */
export function isReplayCarriedAway(follower: ReplayObjectSnapshot, board: ReplayBoard): boolean {
  const carrier = text(follower, 'followingCharacterIdentifier');
  if (carrier.length < 1) return false;
  const found = board.get(carrier);
  return found !== undefined && (!placedOnTable(found) || isBenched(found));
}

/** The users in the room as players just then, as the cursors of the recorded board name them. */
export function replayPlayersIn(board: ReplayBoard): string[] {
  return playersIn(board);
}

/** The users in the room as the game master just then, as the cursors of the recorded board name them. */
export function replayGameMastersIn(board: ReplayBoard): string[] {
  return board
    .ofKind(PEER_CURSOR_ALIAS)
    .filter((snapshot) => text(snapshot, 'role') === PeerRole.GameMaster)
    .map((snapshot) => text(snapshot, 'userId'))
    .filter((userId) => userId.length > 0);
}

function playersIn(board: ReplayBoard): string[] {
  return playersAmong(
    board
      .ofKind(PEER_CURSOR_ALIAS)
      .map((snapshot) => ({ role: text(snapshot, 'role'), userId: text(snapshot, 'userId') }))
  );
}

/** The characters standing on the floor of the table, each judged once for as long as it is the snapshot it is. */
function charactersOn(board: ReplayBoard): ReplayObjectSnapshot[] {
  return board.ofKind(CHARACTER_ALIAS).filter((snapshot) => {
    let standing = onTheFloor.get(snapshot);
    if (standing === undefined) {
      standing = onTable(snapshot);
      onTheFloor.set(snapshot, standing);
    }
    return standing;
  });
}

const onTheFloor = new WeakMap<ReplayObjectSnapshot, boolean>();

/**
 * The blocks hanging under a recorded table, as the table reads its own (`GameTable.terrains`): one
 * held under no table, or under anything else, stands on none.
 */
function terrainsOf(board: ReplayBoard, tableIdentifier: string): readonly ReplayObjectSnapshot[] {
  const all = board.ofKind(TERRAIN_ALIAS);
  const held = terrainsKept.get(all);
  if (held?.table === tableIdentifier) return held.terrains;
  const terrains = all.filter((snapshot) => snapshot.syncData['parentIdentifier'] === tableIdentifier);
  terrainsKept.set(all, { table: tableIdentifier, terrains });
  return terrains;
}

/** The blocks of the table in view, by the list of every block they were picked out of. */
const terrainsKept = new WeakMap<
  readonly ReplayObjectSnapshot[],
  { table: string; terrains: readonly ReplayObjectSnapshot[] }
>();

/**
 * Every light shining on a recorded table, as the table collects its own (`collectLights`): its light
 * sources, a light following a piece shining from that piece while it is on the table, and the lit
 * pieces on it, each hung where the table hangs it (`sceneLightFrom`), on the floor or on a wall. The
 * lights of the blocks that give off light are kept with what stands on the table (`ReplayStanding`).
 */
function lightsOf(
  board: ReplayBoard,
  table: ReplayObjectSnapshot,
  gridSize: number,
  measure: Measure,
  ground: GroundSurface
): SceneLight[] {
  const lights: SceneLight[] = [];
  const shine = lightShinerOf(table, gridSize, measure, ground);

  for (const source of board.ofKind(LIGHT_ALIAS)) {
    if (!placedOnTable(source) || !flag(source, 'lightEnabled')) continue;
    if (!belongsTo(source, table.identifier, board) || isReplayCarriedAway(source, board)) continue;
    const following = text(source, 'followingCharacterIdentifier');
    const followed = following ? board.get(following) : undefined;
    const anchor = followed && placedOnTable(followed) ? followed : source;
    const centre = anchor === source ? gridSize / 2 : centreOffsetOf(anchor, gridSize, measure);
    lights.push(shine(source, anchor, centre, centre));
  }

  for (const character of board.ofKind(CHARACTER_ALIAS)) {
    if (!placedOnTable(character) || isBenched(character) || !flag(character, 'lightEnabled')) continue;
    lights.push(
      keptFor(lightsKept, character, [board.sheetOf(character.identifier), ground, table], () => {
        const centre = centreOffsetOf(character, gridSize, measure);
        return shine(character, character, centre, centre);
      })
    );
  }

  return lights;
}

/**
 * How a light given off by a recorded thing is shone on a table: with the settings of what gives it off,
 * from where the thing it shines from stands, hung where the table hangs it (`sceneLightFrom`).
 */
function lightShinerOf(
  table: ReplayObjectSnapshot,
  gridSize: number,
  measure: Measure,
  ground: GroundSurface
): (spec: ReplayObjectSnapshot, anchor: ReplayObjectSnapshot, centreX: number, centreY: number) => SceneLight {
  const dims = tableSurfaceDims(
    {
      width: number(table, 'width', 20),
      height: number(table, 'height', 20),
      wallHeight: number(table, 'wallHeight', DEFAULT_WALL_HEIGHT_CELLS),
    },
    gridSize
  );
  return (spec, anchor, centreX, centreY) =>
    sceneLightFrom(
      lightSpecOf(spec),
      anchorOf(anchor, measure),
      centreX,
      centreY,
      gridSize,
      dims,
      ground,
      spec.identifier
    );
}

/** What a recorded thing a light shines from is to where the light hangs: where it stands and how high. */
function anchorOf(snapshot: ReplayObjectSnapshot, measure: Measure): LightAnchor {
  return { location: locationOf(snapshot), altitude: measure(snapshot, 'altitude'), posZ: number(snapshot, 'posZ') };
}

/**
 * The settings of a recorded light, as the thing giving it off gathers them (`lightSpec`): a light
 * source keeps whether it shines through walls, casts shadows and is shown to all, which a lit piece or
 * block does not keep and never does but casts shadows. A light faces the way it was set, turned with
 * what gives it off; a light source keeps no turn of its own beside that.
 */
function lightSpecOf(spec: ReplayObjectSnapshot): LightSpec {
  const castShadows = syncValueOf(spec.syncData, 'lightCastShadows');
  return {
    enabled: true,
    preset: text(spec, 'lightPreset') as LightPreset,
    brightRadius: number(spec, 'lightBrightRadius'),
    dimRadius: number(spec, 'lightDimRadius'),
    color: text(spec, 'lightColor') || DEFAULT_LIGHT_COLOR,
    angle: number(spec, 'lightAngle', 360),
    direction: number(spec, 'rotate') + number(spec, 'lightDirection'),
    pitch: number(spec, 'lightPitch'),
    animation: text(spec, 'lightAnimation') as LightAnimation,
    category: (text(spec, 'lightCategory') || LightCategory.PHYSICAL) as LightCategory,
    ignoreOcclusion: flag(spec, 'lightIgnoreOcclusion'),
    revealToAll: flag(spec, 'lightRevealToAll'),
    castShadows: castShadows === undefined || castShadows === true || castShadows === 'true',
  };
}

/** How far a recorded piece's middle is from its corner, as the table works it out (`pieceCentreOffsetPx`). */
function centreOffsetOf(piece: ReplayObjectSnapshot, gridSize: number, measure: Measure): number {
  return pieceCentreOffsetPx({ location: locationOf(piece), size: measure(piece, 'size', 1) }, gridSize);
}

/**
 * The eyes of every piece standing on the floor of the table, whoever owns it, as the live table
 * collects them: one nobody owns is among the party's eyes unless it is marked as the game master's.
 * Each looks out from the raised ground under it, as the table lifts it.
 */
function visionSourcesOf(
  board: ReplayBoard,
  standing: readonly ReplayObjectSnapshot[],
  gridSize: number,
  measure: Measure,
  ground: GroundSurface
): SceneVisionSource[] {
  return standing.map((character) =>
    keptFor(sourcesKept, character, [board.sheetOf(character.identifier), ground, gridSize], () =>
      visionSourceOf(character, gridSize, measure, ground)
    )
  );
}

function visionSourceOf(
  character: ReplayObjectSnapshot,
  gridSize: number,
  measure: Measure,
  ground: GroundSurface
): SceneVisionSource {
  const centre = centreOffsetOf(character, gridSize, measure);
  const location = locationOf(character);
  const x = location.x + centre;
  const y = location.y + centre;
  return {
    x,
    y,
    z:
      eyeHeightPx(measure(character, 'altitude'), number(character, 'posZ'), gridSize) +
      groundHeightPxAt(ground, gridSize, x, y),
    type: text(character, 'visionType') as VisionType,
    rangePx: number(character, 'visionRange') * gridSize,
    owner: text(character, 'owner'),
    isNpc: flag(character, 'isNpc'),
    partyId: text(character, 'partyIdentifier'),
    sourceId: character.identifier,
    direction: facingBearing(number(character, 'rotate'), number(character, 'visionDirection')),
    lobes: visionLobesOf(shapeOf(character)),
  };
}

/**
 * What was worked out of a recorded thing, by the snapshot it was worked out of, with what else it was
 * worked out against: a board played forward holds every thing nothing was played onto as the very
 * snapshot it was, so such a thing is not worked out again.
 */
function keptFor<T>(
  kept: WeakMap<ReplayObjectSnapshot, { against: readonly unknown[]; value: T }>,
  snapshot: ReplayObjectSnapshot,
  against: readonly unknown[],
  work: () => T
): T {
  const held = kept.get(snapshot);
  if (held && sameItems(held.against, against)) return held.value;
  const value = work();
  kept.set(snapshot, { against, value });
  return value;
}

const sourcesKept = new WeakMap<ReplayObjectSnapshot, { against: readonly unknown[]; value: SceneVisionSource }>();
const lightsKept = new WeakMap<ReplayObjectSnapshot, { against: readonly unknown[]; value: SceneLight }>();

/**
 * The pieces standing on the floor that throw a shadow, as the table collects them
 * (`collectShadowCasters`): each a square the size of the piece, and none for a piece of no size.
 */
function shadowCastersOf(
  board: ReplayBoard,
  standing: readonly ReplayObjectSnapshot[],
  gridSize: number,
  measure: Measure
): ShadowCaster[] {
  const casters: ShadowCaster[] = [];
  for (const character of standing) {
    if (!flag(character, 'castsShadow')) continue;
    const caster = keptFor(castersKept, character, [board.sheetOf(character.identifier), gridSize], () => {
      const half = centreOffsetOf(character, gridSize, measure);
      if (half <= 0) return null;
      const size = half * 2;
      const location = locationOf(character);
      return {
        ownerId: character.identifier,
        x: location.x + half,
        y: location.y + half,
        radiusPx: half,
        segments: rectangleSegments(location.x, location.y, size, size, 0),
        imageUrl: '',
      };
    });
    if (caster) casters.push(caster);
  }
  return casters;
}

const castersKept = new WeakMap<ReplayObjectSnapshot, { against: readonly unknown[]; value: ShadowCaster | null }>();

function locationOf(snapshot: ReplayObjectSnapshot): {
  x: number;
  y: number;
  name: string;
  surface: string;
  bench: string;
} {
  const location = (syncValueOf(snapshot.syncData, 'location') ?? {}) as Record<string, unknown>;
  const surface = location['surface'];
  const bench = location['bench'];
  return {
    x: toNumber(location['x']),
    y: toNumber(location['y']),
    name: String(location['name'] ?? ''),
    surface: typeof surface === 'string' ? surface : '',
    bench: typeof bench === 'string' ? bench : '',
  };
}

/**
 * Whether a piece is out on the table, wherever on it it stands. The live piece works this out from
 * its location as it is asked; a recording keeps the location, not the answer.
 */
function placedOnTable(snapshot: ReplayObjectSnapshot): boolean {
  return locationOf(snapshot).name === TABLE_PLACE;
}

/** Whether a piece waits on a bench beside the table rather than standing on it (`benchIdOf`). */
function isBenched(snapshot: ReplayObjectSnapshot): boolean {
  return benchIdOf({ location: locationOf(snapshot) }) !== '';
}

/** Whether a piece belongs to the table in view: it is kept under that table, or under none. */
function belongsTo(snapshot: ReplayObjectSnapshot, tableIdentifier: string, board: ReplayBoard): boolean {
  const parent = String(snapshot.syncData['parentIdentifier'] ?? '');
  if (parent.length < 1 || parent === tableIdentifier) return true;
  return board.get(parent)?.aliasName !== TABLE_ALIAS;
}

/** Whether a piece is out on the table and on its floor, as the table reads it (`standsInPlay`). */
function onTable(snapshot: ReplayObjectSnapshot): boolean {
  const location = locationOf(snapshot);
  return location.name === TABLE_PLACE && standsInPlay({ location });
}

/** Reads a measure of a recorded piece: one its sheet keeps, as the size of a piece or of a block, or else one of its own. */
type Measure = (snapshot: ReplayObjectSnapshot, name: string, fallback?: number) => number;

/**
 * How the measures of the pieces on a recorded board are read: from the common data of each, where the
 * live piece keeps its size, how high it stands and how wide, deep and tall a block is, and from the
 * piece itself where its sheet holds none. The same reader for as long as the board is the same.
 */
function measureOf(board: ReplayBoard): Measure {
  let measure = measures.get(board);
  if (measure) return measure;
  const kept = new Map<string, { sheet: unknown; value: string }>();
  measure = (snapshot, name, fallback = 0) => {
    const key = `${snapshot.identifier}\n${name}`;
    const sheet = board.sheetOf(snapshot.identifier);
    const held = kept.get(key);
    const value =
      held && held.sheet === sheet
        ? held.value
        : replayValueOfNamed(board.childrenOf, snapshot.identifier, ['common', name]);
    if (!held || held.sheet !== sheet) kept.set(key, { sheet, value });
    return value !== '' ? toNumber(value, fallback) : number(snapshot, name, fallback);
  };
  measures.set(board, measure);
  return measure;
}

/**
 * The reader of the measures each board on writes, with the sheet each was read from (`ReplayBoard.sheetOf`):
 * a board played forward reads again only the measures of a sheet that changed.
 */
const measures = new WeakMap<ReplayBoard, Measure>();

/** Which faces of a block are shown, as its view mode is written (`TerrainViewState`): all of them. */
const TERRAIN_SHOWS_ALL = 3;
/** The walls of a block, as its view mode writes them (`TerrainViewState.WALL`). */
const TERRAIN_SHOWS_WALLS = 2;

/** Whether a block is a door, as the table reads one: it has a style of door other than none. */
function isDoor(terrain: ReplayObjectSnapshot): boolean {
  const style = text(terrain, 'doorStyle');
  return style.length > 0 && style !== 'none';
}

function text(snapshot: ReplayObjectSnapshot, name: string): string {
  return String(syncValueOf(snapshot.syncData, name) ?? '');
}

function flag(snapshot: ReplayObjectSnapshot, name: string): boolean {
  const value = syncValueOf(snapshot.syncData, name);
  return value === true || value === 'true';
}

function number(snapshot: ReplayObjectSnapshot, name: string, fallback = 0): number {
  return toNumber(syncValueOf(snapshot.syncData, name), fallback);
}

function toNumber(value: unknown, fallback = 0): number {
  if (value === null || value === undefined || value === '') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}
