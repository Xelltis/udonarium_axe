import { PeerRole } from '@axe/domain/peer/peer-role';
import { groupReplayChildren, replayValueOfNamed } from '@axe/domain/replay/replay-data-tree';
import { syncValueOf } from '@axe/domain/replay/replay-diff';
import type { ReplayViewer } from '@axe/domain/replay/replay-event';
import type { ReplayObjectSnapshot } from '@axe/domain/replay/replay-keyframe';
import { replayPartiesIn } from '@axe/domain/replay/replay-visibility';
import { CellBits, decodeCellBits } from '@axe/domain/tabletop/fog/cell-bits';
import { cellCount, type CellGrid, cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import type { ExploredGround } from '@axe/domain/tabletop/fog/fog-cover';
import { DEFAULT_FOG_COLOR, fogRules } from '@axe/domain/tabletop/fog/fog-mode';
import { computeVisibleCellsFor } from '@axe/domain/tabletop/fog/visible-cells';
import { SegmentIndexes } from '@axe/domain/tabletop/los/segment-index';
import {
  perimeterSegments,
  rectangleSegments,
  type Segment,
  type TallSegment,
} from '@axe/domain/tabletop/los/segments';
import {
  computeOverlayPlan,
  eyeHeightPx,
  isOwnEye,
  isPartyEye,
  isPointVisible,
  type OverlayPlan,
  partyEyeOwners,
  playerSeatOf,
  type SceneLight,
  type SceneViewer,
  type SceneVisionSource,
  type ShadowCaster,
  type VisionScene,
} from '@axe/domain/tabletop/vision-scene';
import {
  asVisionShape,
  facingBearing,
  VISION_SHAPE_DEFAULTS,
  visionLobesOf,
  VisionShape,
  type VisionSpec,
} from '@axe/domain/tabletop/vision-shape';
import type { VisionType } from '@axe/domain/tabletop/vision-types';

/**
 * Rebuilds the darkness, the sight and the lights of a recorded board.
 *
 * At a live table the vision service builds the same thing from the store. Here there is
 * only the snapshot of a keyframe, so it is mapped into the same shape and the judging
 * itself is left to the same place. Written twice they would surely drift apart.
 */

const TABLE_ALIAS = 'game-table';
const SELECTER_ALIAS = 'TableSelecter';
const CHARACTER_ALIAS = 'character';
const TERRAIN_ALIAS = 'terrain';
const LIGHT_ALIAS = 'light-source';
const PEER_CURSOR_ALIAS = 'PeerCursor';
const TABLE_PLACE = 'table';
const FLOOR: string = 'floor';

/**
 * The table being viewed in the snapshot, as the table selector names it, or the first table there is.
 *
 * Null when the snapshot holds no table.
 */
export function replayViewTableOf(snapshots: readonly ReplayObjectSnapshot[]): ReplayObjectSnapshot | null {
  const tables = snapshots.filter((snapshot) => snapshot.aliasName === TABLE_ALIAS);
  if (tables.length < 1) return null;

  const selecter = snapshots.find((snapshot) => snapshot.aliasName === SELECTER_ALIAS);
  const wanted = selecter ? text(selecter, 'viewTableIdentifier') : '';
  return tables.find((table) => table.identifier === wanted) ?? tables[0];
}

/**
 * The seat a video is made for, as the live table's vision service makes its own: the game master
 * sees everything; a player sees through their own pieces and those of the parties they are in, by
 * a character of theirs, wherever it is, or by being named one of its players; a spectator sees
 * through the pieces of the players in the room just then. What it is shown of a piece in stealth,
 * and what it sees in the dark and under the fog, answer to this seat.
 */
export function replaySeatOf(snapshots: readonly ReplayObjectSnapshot[], viewer: ReplayViewer): SceneViewer {
  const userId = viewer.userId;
  if (viewer.role === PeerRole.GameMaster) return { userId, isGameMaster: true };
  if (viewer.role === PeerRole.Guest) return { userId, isGameMaster: false, visionOwnerIds: playersIn(snapshots) };
  const { members, parties } = replayPartiesIn(snapshots);
  return playerSeatOf(userId, members, parties);
}

/**
 * The darkness, fog, lights, sight, walls and shadow casters of a recorded board, in the shape
 * the live vision code judges.
 *
 * It is built whether or not the table uses darkness. Null when there is no table or its grid
 * has no size.
 */
export function buildReplayVisionScene(snapshots: readonly ReplayObjectSnapshot[]): VisionScene | null {
  const table = replayViewTableOf(snapshots);
  if (!table) return null;

  const gridSize = number(table, 'gridSize', 50);
  if (gridSize <= 0) return null;

  const widthPx = number(table, 'width', 20) * gridSize;
  const heightPx = number(table, 'height', 20) * gridSize;
  const terrains = terrainsOf(snapshots, table.identifier);
  const measure = measureOf(snapshots);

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
    lights: lightsOf(snapshots, terrains, gridSize, table.identifier, measure),
    visionSources: visionSourcesOf(snapshots, gridSize, measure),
    ...segmentsOf(table, terrains, gridSize, widthPx, heightPx, measure),
    shadowCasters: shadowCastersOf(snapshots, gridSize, measure),
  };
}

/** What a seat is shown of a recorded board through the dark and the fog, as the live table shows it. */
export interface ReplaySight {
  readonly seat: SceneViewer;
  /** The scene the table's rules of sight are read against; null where it is not worked out. */
  readonly scene: VisionScene | null;
  /** The darkness drawn over the board, with the lights the seat is shown; null where the table uses none. */
  readonly plan: OverlayPlan | null;
  /** The ground the party has walked to, as the seat reads it; null where the fog keeps nothing from it. */
  readonly fog: ReplayFog | null;
  /** Whether the light of a thing that shines is shown to the seat: every light where the table is not dark. */
  shines(identifier: string): boolean;
  /** Whether the seat sees a point of the table at a height, in table pixels, by the live table's own rule. */
  sees(x: number, y: number, z: number): boolean;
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
  const seat = replaySeatOf(snapshots, viewer);
  const table = replayViewTableOf(snapshots);
  const scene = worked && table ? buildReplayVisionScene(snapshots) : null;
  if (!table || !scene) return { seat, scene: null, plan: null, fog: null, shines: () => true, sees: () => true };
  const sees = (x: number, y: number, z: number): boolean => isPointVisible(scene, x, y, seat, z);
  const shown = scene.darknessEnabled
    ? scene.lights.filter((light) => seat.isGameMaster || sees(light.x, light.y, light.z))
    : scene.lights;
  const shining = new Set(shown.map((light) => light.sourceId));
  return {
    seat,
    scene,
    plan: scene.darknessEnabled ? computeOverlayPlan({ ...scene, lights: shown }, seat) : null,
    fog: replayFogOf(snapshots, table, scene, seat),
    shines: (identifier) => !scene.darknessEnabled || shining.has(identifier),
    sees,
  };
}

/**
 * The fog over a recorded board as a seat reads it, as the live table's vision service works it out:
 * the ground the party has walked to, which is what the party's eyes reach now with, on a table that
 * remembers it, the record of where it has been; what the seat's own eyes reach now, or that whole
 * ground where ground once cleared is held lit; and the pieces the party has met, on a table that
 * follows them. The eyes are read without the walls' own cells and the raised ground, which only ever
 * leaves a cell beside a wall or a rise unwalked to that the table counts as walked to.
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
  snapshots: readonly ReplayObjectSnapshot[],
  table: ReplayObjectSnapshot,
  scene: VisionScene,
  seat: SceneViewer
): ReplayFog | null {
  if (!scene.fogEnabled || seat.isGameMaster) return null;
  const grid = cellGridOf(
    number(table, 'width', 20),
    number(table, 'height', 20),
    scene.gridSize,
    number(table, 'gridType')
  );
  const count = cellCount(grid);
  const options = {
    scene,
    grid,
    indexes: new SegmentIndexes(scene.sightSegments, scene.gridSize * SIGHT_INDEX_BUCKET_CELLS),
  };
  const owners = partyEyeOwners(playersIn(snapshots), scene.visionSources);
  const shared = new CellBits(count);
  let own: CellBits | null = null;
  for (const source of scene.visionSources) {
    const party = isPartyEye(source, owners);
    const mine = isOwnEye(seat, source);
    if (!party && !mine) continue;
    const cells = computeVisibleCellsFor(source, options);
    if (party) shared.or(cells);
    if (mine) (own ??= new CellBits(count)).or(cells);
  }
  const rules = fogRules(text(table, 'fogMode'));
  const memory = rules.remembersGround ? fogMemoryOf(snapshots, table) : null;
  const explored = shared.copy();
  if (memory && sameMemoryGrid(memory, grid)) explored.or(decodeCellBits(text(memory, 'bits'), count));
  const found =
    memory && rules.tracksFoundPieces ? new Set(text(memory, 'found').split(' ').filter(Boolean)) : NO_PIECES;
  return {
    grid,
    explored,
    visible: rules.clearedStaysLit ? explored : (own ?? shared),
    rememberSeen: rules.remembersGround,
    found,
    color: text(table, 'fogColor') || DEFAULT_FOG_COLOR,
  };
}

/** The record of where the party has been on a table, kept under the table. */
function fogMemoryOf(
  snapshots: readonly ReplayObjectSnapshot[],
  table: ReplayObjectSnapshot
): ReplayObjectSnapshot | null {
  return (
    snapshots.find(
      (one) => one.aliasName === FOG_MEMORY_ALIAS && one.syncData['parentIdentifier'] === table.identifier
    ) ?? null
  );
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
export function isReplayCarriedAway(
  follower: ReplayObjectSnapshot,
  snapshots: readonly ReplayObjectSnapshot[]
): boolean {
  const carrier = text(follower, 'followingCharacterIdentifier');
  if (carrier.length < 1) return false;
  const found = snapshots.find((one) => one.identifier === carrier);
  return found !== undefined && !placedOnTable(found);
}

/** The users in the room as players just then, as the cursors of the recorded board name them. */
function playersIn(snapshots: readonly ReplayObjectSnapshot[]): string[] {
  return snapshots
    .filter((snapshot) => snapshot.aliasName === PEER_CURSOR_ALIAS && text(snapshot, 'role') === PeerRole.Player)
    .map((snapshot) => text(snapshot, 'userId'))
    .filter((userId) => userId.length > 0);
}

function charactersOn(snapshots: readonly ReplayObjectSnapshot[]): ReplayObjectSnapshot[] {
  return snapshots.filter((snapshot) => snapshot.aliasName === CHARACTER_ALIAS && onTable(snapshot));
}

function terrainsOf(snapshots: readonly ReplayObjectSnapshot[], tableIdentifier: string): ReplayObjectSnapshot[] {
  return snapshots.filter((snapshot) => {
    if (snapshot.aliasName !== TERRAIN_ALIAS) return false;
    const parent = String(snapshot.syncData['parentIdentifier'] ?? '');
    return parent.length < 1 || parent === tableIdentifier;
  });
}

function lightsOf(
  snapshots: readonly ReplayObjectSnapshot[],
  terrains: readonly ReplayObjectSnapshot[],
  gridSize: number,
  tableIdentifier: string,
  measure: Measure
): SceneLight[] {
  const lights: SceneLight[] = [];

  for (const source of snapshots) {
    if (source.aliasName !== LIGHT_ALIAS) continue;
    if (!placedOnTable(source) || !flag(source, 'lightEnabled')) continue;
    if (!belongsTo(source, tableIdentifier, snapshots) || isReplayCarriedAway(source, snapshots)) continue;

    // A light that follows a piece shines where that piece stands.
    const following = text(source, 'followingCharacterIdentifier');
    const anchor = following
      ? (snapshots.find((one) => one.identifier === following && placedOnTable(one)) ?? source)
      : source;
    const centre = anchor === source ? gridSize / 2 : (gridSize * Math.max(measure(anchor, 'size', 1), 0.25)) / 2;
    lights.push(lightAt(source, anchor, centre, gridSize, measure));
  }

  for (const character of snapshots) {
    if (character.aliasName !== CHARACTER_ALIAS) continue;
    if (!placedOnTable(character) || !flag(character, 'lightEnabled')) continue;
    const centre = (gridSize * Math.max(measure(character, 'size', 1), 0.25)) / 2;
    lights.push(lightAt(character, character, centre, gridSize, measure));
  }

  for (const terrain of terrains) {
    if (!flag(terrain, 'lightEnabled')) continue;
    lights.push(
      lightAt(terrain, terrain, (measure(terrain, 'width', 1) * gridSize) / 2, gridSize, measure, {
        centreY: (measure(terrain, 'depth', 1) * gridSize) / 2,
      })
    );
  }

  return lights;
}

function lightAt(
  spec: ReplayObjectSnapshot,
  anchor: ReplayObjectSnapshot,
  centreX: number,
  gridSize: number,
  measure: Measure,
  options: { centreY?: number } = {}
): SceneLight {
  const location = locationOf(anchor);
  const centreY = options.centreY ?? centreX;
  const dim = Math.max(number(spec, 'lightBrightRadius'), number(spec, 'lightDimRadius'));
  return {
    x: location.x + centreX,
    y: location.y + centreY,
    z: number(anchor, 'posZ') + measure(anchor, 'altitude') * gridSize,
    brightPx: number(spec, 'lightBrightRadius') * gridSize,
    dimPx: dim * gridSize,
    color: text(spec, 'lightColor') || '#ffffff',
    angle: number(spec, 'lightAngle', 360),
    direction: number(spec, 'rotate') + number(spec, 'lightDirection'),
    pitch: number(spec, 'lightPitch'),
    revealToAll: flag(spec, 'lightRevealToAll'),
    castShadows: true,
    ignoreOcclusion: false,
    animation: text(spec, 'lightAnimation'),
    sourceId: spec.identifier,
    surface: FLOOR,
  } as SceneLight;
}

/**
 * The eyes of every piece standing on the floor of the table, whoever owns it, as the live table
 * collects them: one nobody owns is among the party's eyes unless it is marked as the game master's.
 */
function visionSourcesOf(
  snapshots: readonly ReplayObjectSnapshot[],
  gridSize: number,
  measure: Measure
): SceneVisionSource[] {
  const sources: SceneVisionSource[] = [];
  for (const character of charactersOn(snapshots)) {
    const owner = text(character, 'owner');
    const centre = (gridSize * Math.max(measure(character, 'size', 1), 0.25)) / 2;
    const location = locationOf(character);
    sources.push({
      x: location.x + centre,
      y: location.y + centre,
      z: eyeHeightPx(measure(character, 'altitude'), number(character, 'posZ'), gridSize),
      type: text(character, 'visionType') as VisionType,
      rangePx: number(character, 'visionRange') * gridSize,
      owner,
      isNpc: flag(character, 'isNpc'),
      partyId: text(character, 'partyIdentifier') || undefined,
      sourceId: character.identifier,
      direction: facingBearing(number(character, 'rotate'), number(character, 'visionDirection')),
      lobes: visionLobesOf(shapeOf(character)),
    });
  }
  return sources;
}

function shadowCastersOf(
  snapshots: readonly ReplayObjectSnapshot[],
  gridSize: number,
  measure: Measure
): ShadowCaster[] {
  const casters: ShadowCaster[] = [];
  for (const character of charactersOn(snapshots)) {
    if (!flag(character, 'castsShadow')) continue;

    const size = Math.max(measure(character, 'size', 1), 0.25) * gridSize;
    const half = size / 2;
    const location = locationOf(character);
    casters.push({
      ownerId: character.identifier,
      x: location.x + half,
      y: location.y + half,
      radiusPx: half,
      segments: rectangleSegments(location.x, location.y, size, size, 0),
      imageUrl: '',
    });
  }
  return casters;
}

function segmentsOf(
  table: ReplayObjectSnapshot,
  terrains: readonly ReplayObjectSnapshot[],
  gridSize: number,
  widthPx: number,
  heightPx: number,
  measure: Measure
): { sightSegments: TallSegment[]; lightSegments: TallSegment[] } {
  const sightSegments: TallSegment[] = [...perimeterSegments(widthPx, heightPx)];
  const lightSegments: TallSegment[] = [];

  const walls: [string, Segment][] = [
    ['showNorthWall', { x1: 0, y1: 0, x2: widthPx, y2: 0 }],
    ['showSouthWall', { x1: 0, y1: heightPx, x2: widthPx, y2: heightPx }],
    ['showWestWall', { x1: 0, y1: 0, x2: 0, y2: heightPx }],
    ['showEastWall', { x1: widthPx, y1: 0, x2: widthPx, y2: heightPx }],
  ];
  for (const [name, segment] of walls) {
    if (flag(table, name)) lightSegments.push(segment);
  }

  for (const terrain of terrains) {
    if ((number(terrain, 'mode', TERRAIN_SHOWS_ALL) & TERRAIN_SHOWS_WALLS) === 0) continue;
    if (surfaceOf(terrain) !== FLOOR) continue;

    const location = locationOf(terrain);
    const edges = rectangleSegments(
      location.x,
      location.y,
      measure(terrain, 'width', 1) * gridSize,
      measure(terrain, 'depth', 1) * gridSize,
      number(terrain, 'rotate')
    );
    // A door that stood open stopped nothing at the time, and must stop nothing in the replay:
    // the snapshot carries whether it was open, so the same reckoning is made of it here.
    const shut = !(isDoor(terrain) && flag(terrain, 'isDoorOpen'));
    // The height it was built to hang at, which is not where it came to rest: what a block
    // settled onto is under it, and a look does not pass through that.
    const base = measure(terrain, 'altitude') * gridSize;
    const top = base + number(terrain, 'posZ') + measure(terrain, 'height', 1) * gridSize;
    if (flag(terrain, 'blocksSight') && shut) {
      for (const edge of edges) sightSegments.push({ ...edge, heightPx: top, basePx: base });
    }
    if (flag(terrain, 'blocksLight') && shut && !flag(terrain, 'lightEnabled')) {
      for (const edge of edges) lightSegments.push({ ...edge, heightPx: top, basePx: base });
    }
  }

  return { sightSegments, lightSegments };
}

function locationOf(snapshot: ReplayObjectSnapshot): { x: number; y: number; name: string; surface: string } {
  const location = (syncValueOf(snapshot.syncData, 'location') ?? {}) as Record<string, unknown>;
  return {
    x: toNumber(location['x']),
    y: toNumber(location['y']),
    name: String(location['name'] ?? ''),
    surface: String(location['surface'] ?? FLOOR),
  };
}

function surfaceOf(snapshot: ReplayObjectSnapshot): string {
  return locationOf(snapshot).surface || FLOOR;
}

/**
 * Whether a piece is out on the table, wherever on it it stands. The live piece works this out from
 * its location as it is asked; a recording keeps the location, not the answer.
 */
function placedOnTable(snapshot: ReplayObjectSnapshot): boolean {
  return locationOf(snapshot).name === TABLE_PLACE;
}

/** Whether a piece belongs to the table in view: it is kept under that table, or under none. */
function belongsTo(
  snapshot: ReplayObjectSnapshot,
  tableIdentifier: string,
  snapshots: readonly ReplayObjectSnapshot[]
): boolean {
  const parent = String(snapshot.syncData['parentIdentifier'] ?? '');
  if (parent.length < 1 || parent === tableIdentifier) return true;
  return !snapshots.some((one) => one.identifier === parent && one.aliasName === TABLE_ALIAS);
}

function onTable(snapshot: ReplayObjectSnapshot): boolean {
  const location = locationOf(snapshot);
  return location.name === TABLE_PLACE && (location.surface || FLOOR) === FLOOR;
}

/** Reads a measure of a recorded piece: one its sheet keeps, as the size of a piece or of a block, or else one of its own. */
type Measure = (snapshot: ReplayObjectSnapshot, name: string, fallback?: number) => number;

/**
 * How the measures of the pieces on a recorded board are read: from the common data of each, where the
 * live piece keeps its size, how high it stands and how wide, deep and tall a block is, and from the
 * piece itself where its sheet holds none.
 */
function measureOf(snapshots: readonly ReplayObjectSnapshot[]): Measure {
  const childrenOf = groupReplayChildren(snapshots);
  return (snapshot, name, fallback = 0) => {
    const written = replayValueOfNamed(childrenOf, snapshot.identifier, ['common', name]);
    return written !== '' ? toNumber(written, fallback) : number(snapshot, name, fallback);
  };
}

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
