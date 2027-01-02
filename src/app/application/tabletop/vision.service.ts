import { computed, DestroyRef, inject, Injectable, signal, untracked } from '@angular/core';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { ShownPictureService } from '@axe/application/character/shown-picture.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { HeldPlacesService } from '@axe/application/tabletop/held-places.service';
import { PieceLinksService } from '@axe/application/tabletop/piece-links.service';
import { StoreyViewService } from '@axe/application/tabletop/storey-view.service';
import { StrayEyesService } from '@axe/application/tabletop/stray-eyes.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { coalesce } from '@axe/core/util/debounce';
import {
  PERF_TERRAIN_COVER_MISS,
  PERF_VISION_CELLS_MISS,
  PERF_VISION_MEMO_MISS,
  PERF_VISION_SCENE,
  perfCounters,
  perfTimed,
} from '@axe/core/util/perf-counters';
import { sameList } from '@axe/core/util/same-list';
import { GameCharacter } from '@axe/domain/character/game-character';
import { Party } from '@axe/domain/party/party';
import { partyIdsOwnedBy } from '@axe/domain/party/party-membership';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import {
  CONCEALED_LOCATION,
  knowsOfOutOfSight,
  waitsOutOfSight,
} from '@axe/domain/tabletop/board-switch/concealed-place';
import { isMastersBench } from '@axe/domain/tabletop/cast-place/cast-place';
import type { CellRect } from '@axe/domain/tabletop/cell-rectangles';
import { CellBits } from '@axe/domain/tabletop/fog/cell-bits';
import {
  cellCenterOf,
  cellCount,
  CellGrid,
  cellGridOf,
  cellIndexAt,
  cellIndexOf,
  sameCellGrid,
} from '@axe/domain/tabletop/fog/cell-grid';
import { isTurnedBoxUnexplored, isUnexploredAt } from '@axe/domain/tabletop/fog/fog-cover';
import { fogMemoryOn } from '@axe/domain/tabletop/fog/fog-memory';
import {
  DEFAULT_FOG_COLOR,
  FOG_EDGE_BLUR_RATIO,
  FOG_GM_ALPHA_FACTOR,
  FOG_UNEXPLORED_ALPHA,
  FOG_VEIL_ALPHA,
  FOG_VEIL_COLOR,
  fogRules,
} from '@axe/domain/tabletop/fog/fog-mode';
import { computeVisibleCellsFor } from '@axe/domain/tabletop/fog/visible-cells';
import { visibleCellsLightKey, VisibleCellsMemo, visionSourceKey } from '@axe/domain/tabletop/fog/visible-cells-memo';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { groundFieldOn } from '@axe/domain/tabletop/ground/ground-field';
import { FLAT_GROUND, GroundSurface, groundSurfaceOf } from '@axe/domain/tabletop/ground/ground-surface';
import { SegmentIndexes } from '@axe/domain/tabletop/los/segment-index';
import { groundHeightsOn } from '@axe/domain/tabletop/move/landing-height';
import { pieceCentreOf } from '@axe/domain/tabletop/move/piece-on-grid';
import { EyeStoreys, type EyeSurroundings } from '@axe/domain/tabletop/storeys/eye-storeys';
import { floorSeenAt } from '@axe/domain/tabletop/storeys/floor-between';
import { type ByStorey, cellsOnStorey } from '@axe/domain/tabletop/storeys/storey-cells';
import { storeyOf } from '@axe/domain/tabletop/storeys/storey-tag';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { standsInPlay, surfaceOf, TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { Terrain } from '@axe/domain/tabletop/terrain';
import {
  brightestCleared,
  CoverLighting,
  terrainCoverOf,
  TerrainFogCover,
  type TerrainFootprint,
  terrainFootprintOf,
} from '@axe/domain/tabletop/terrain-cover';
import { terrainBasePx, terrainTopPx } from '@axe/domain/tabletop/terrain-height';
import { seenByParty, tokenVisibleTo } from '@axe/domain/tabletop/token-sight';
import {
  computeLightBeam,
  computeLightGlow,
  computeWallLights,
  computeWallSilhouettes,
  darknessAlphaFor,
  guestSeatOf,
  isOwnEye,
  isPartyEye,
  isPointVisible,
  type LightBeam,
  type LightGlow,
  objectBrightnessFor,
  type OverlayVision,
  ownedSources,
  partyEyeOwners,
  playersAmong,
  type SceneLight,
  type SceneViewer,
  type SceneVisionSource,
  type ShadowCaster,
  viewerShares,
  type VisionScene,
  type WallFace,
  type WallLight,
  type WallSilhouette,
} from '@axe/domain/tabletop/vision-scene';
import { withStrayEyes } from '@axe/domain/tabletop/vision-scene/stray-eyes';
import {
  assembleScene,
  characterSceneKey,
  collectLights,
  collectSegments,
  type PictureUrlOf,
} from '@axe/domain/tabletop/vision-scene-assembly';
import type { WhiteBoard } from '@axe/domain/tabletop/white-board';

const GEOMETRY_THROTTLE_MS = 40;

/**
 * Everything a terrain's fog cover is read against.
 *
 * A scene is built again whenever anything on the table moves, and most of what moves changes none
 * of this: the lights a cover is lit by, the walls in the way of them, the eyes it is read for and
 * the record of where the party has been.
 */
interface CoverScope {
  readonly active: boolean;
  readonly lights: string;
  readonly lightIds: string;
  readonly darknessLevel: number;
  readonly fogEnabled: boolean;
  readonly gridSize: number;
  /** Which walls stand where, which moves only when a terrain or the table does. */
  readonly walls: number;
  readonly eyes: string;
  readonly viewer: SceneViewer;
  readonly grid: CellGrid | null;
  readonly visible: ByStorey | null;
  readonly explored: ByStorey | null;
  readonly clearedStaysLit: boolean;
}

function sameCoverGrid(a: CellGrid | null, b: CellGrid | null): boolean {
  return a === b || (!!a && !!b && sameCellGrid(a, b) && a.sizePx === b.sizePx);
}

function sameCoverScope(a: CoverScope, b: CoverScope): boolean {
  return (
    a.active === b.active &&
    a.lights === b.lights &&
    a.lightIds === b.lightIds &&
    a.darknessLevel === b.darknessLevel &&
    a.fogEnabled === b.fogEnabled &&
    a.gridSize === b.gridSize &&
    a.walls === b.walls &&
    a.eyes === b.eyes &&
    a.viewer === b.viewer &&
    a.clearedStaysLit === b.clearedStaysLit &&
    sameCoverGrid(a.grid, b.grid) &&
    sameByStorey(a.visible, b.visible) &&
    sameByStorey(a.explored, b.explored)
  );
}
const RELEVANT_ALIASES = new Set([
  'character',
  'light-source',
  'terrain',
  'table-ambience',
  'game-table',
  'ground-field',
  'ground-chunk',
]);
/** How many table cells one bucket of the sight index spans. */
const SIGHT_INDEX_BUCKET_CELLS = 2;
/** What the walls of a place are cut from, the raised ground among it. A piece walking past moves none of it. */
const STANDING_ALIASES = new Set(['terrain', 'table-ambience', 'game-table', 'ground-field', 'ground-chunk']);
/** How many answers to keep, set well above what a single repaint asks for. */
const MEMO_LIMIT = 8192;
const EMPTY_SILHOUETTES: WallSilhouette[] = [];
const EMPTY_WALL_LIGHTS: WallLight[] = [];
const EMPTY_FOUND: ReadonlySet<string> = new Set();
/**
 * The raised ground of a table, read from what it keeps. Read when the scene is built, which a change
 * to the ground sets off as a change to anything else standing does.
 */
function groundOf(table: GameTable): GroundSurface {
  const field = groundFieldOn(table);
  return field ? groundSurfaceOf(field.readChunks()) : FLAT_GROUND;
}

function faceKey(face: WallFace): string {
  return `${face.ax}:${face.ay}:${face.bx}:${face.by}:${face.nx}:${face.ny}:${face.heightPx}`;
}

function sameIds(a: readonly string[] | undefined, b: readonly string[] | undefined): boolean {
  if (a === b) return true;
  return !!a && !!b && sameList(a, b);
}

/** Who is looking, by what they are rather than by the object that says so. */
function sameViewer(a: SceneViewer, b: SceneViewer): boolean {
  return (
    a.userId === b.userId &&
    a.isGameMaster === b.isGameMaster &&
    sameIds(a.visionOwnerIds, b.visionOwnerIds) &&
    sameIds(a.partyIds, b.partyIds)
  );
}

/**
 * The cells each pair of eyes reaches, and those the party's reach between them, told apart by storey where the table
 * has more than one.
 */
type VisionCells = { grid: CellGrid; perSource: Map<string, CellBits>; shared: ByStorey } | null;

function sameByStorey(a: ByStorey | null, b: ByStorey | null): boolean {
  return a === b || (!!a && !!b && a.length === b.length && a.every((cells, at) => cells.equals(b[at])));
}

/** Whether two answers hold the very cells of the same eyes, which is what eyes that stood still are handed back. */
function sameVisionCells(a: VisionCells, b: VisionCells): boolean {
  if (a === b) return true;
  if (!a || !b || a.grid !== b.grid || a.perSource.size !== b.perSource.size) return false;
  for (const [id, cells] of a.perSource) if (b.perSource.get(id) !== cells) return false;
  return sameByStorey(a.shared, b.shared);
}

function sameCells(a: CellBits | null, b: CellBits | null): boolean {
  return a === b || (!!a && !!b && a.equals(b));
}

/**
 * The preview that looks at the table as a guest would, whether or not one is connected.
 *
 * Every guest sees the same thing, the players' combined sight, so one preview stands for them
 * all. It needs nobody else in the room, which lets the master check it offline too.
 */
export const GUEST_PERSONA = '@guest';

@Injectable({ providedIn: 'root' })
export class VisionService {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly objectStore = inject(ObjectStore);
  private get tableSelecter(): TableSelecter {
    return TableSelecter.instance;
  }
  private readonly destroyRef = inject(DestroyRef);
  private readonly links = inject(PieceLinksService);
  private readonly storeys = inject(StoreyViewService);
  private readonly held = inject(HeldPlacesService);
  private readonly stray = inject(StrayEyesService);
  private readonly names = inject(PieceNameService);
  private readonly shownPictures = inject(ShownPictureService);
  /**
   * The picture each piece shows, as the scene reads it: worked out once each time the piece changes
   * (see `ShownPictureService`), rather than looked for through every piece's sheet each time the
   * scene is built, which is each time any piece moves. Read without being followed, so that the scene
   * is built again for what it is built again for now, and not for every change to every piece.
   */
  private readonly pictureUrlOf: PictureUrlOf = (character) => untracked(() => this.shownPictures.urlOf(character));

  readonly previewAsUserId = signal<string | null>(null);
  /**
   * The party a game master's seat goes about with and sees no more than, by its identifier, as on an
   * adventure the master goes on too; null while the master sees the whole table.
   */
  readonly exploresWith = signal<string | null>(null);
  private readonly geometryEpoch = signal(0);
  private readonly standingEpoch = signal(0);

  /**
   * Remembers the answers for as long as the scene and the viewer hold still.
   *
   * Wall faces and brightness are asked for on every repaint: eight times per terrain and once
   * per piece, each walking every light and every caster. When the answer is the same, so is
   * the array: a new one would send the view off to rebuild its list for nothing.
   */
  private memoScene: VisionScene | null = null;
  private memoViewer: SceneViewer | null = null;
  private readonly memo = new Map<string, unknown>();

  /** What each piece gave the scene when it was last built, so a change that gives the same is let pass. */
  private readonly sceneKeys = new Map<string, string>();
  private readonly cellsMemo = new VisibleCellsMemo();

  private recall<T>(key: string, compute: () => T): T {
    const scene = this.scene();
    const viewer = this.viewer();
    if (scene !== this.memoScene || viewer !== this.memoViewer) {
      this.memoScene = scene;
      this.memoViewer = viewer;
      this.memo.clear();
    }
    const cached = this.memo.get(key);
    if (cached !== undefined) return cached as T;
    perfCounters.bump(PERF_VISION_MEMO_MISS);
    const value = perfTimed(key.slice(0, key.indexOf(':')), compute);
    // It grows with the number of places asked about, so it is capped rather than left to swell.
    if (this.memo.size >= MEMO_LIMIT) this.memo.clear();
    this.memo.set(key, value);
    return value;
  }

  constructor() {
    const bump = coalesce(() => this.geometryEpoch.update((v) => v + 1), GEOMETRY_THROTTLE_MS);
    const bumpStanding = coalesce(() => this.standingEpoch.update((v) => v + 1), GEOMETRY_THROTTLE_MS);
    const changed = (aliasName: string) => {
      if (!RELEVANT_ALIASES.has(aliasName)) return;
      perfCounters.bump(`dirty:${aliasName}`);
      bump();
      if (STANDING_ALIASES.has(aliasName)) bumpStanding();
    };
    this.objectChange.onObjectChangedForAlias(
      [...RELEVANT_ALIASES],
      (event) => {
        if (event.aliasName === 'character' && this.leavesSceneAsBuilt(event.identifier)) return;
        changed(event.aliasName);
      },
      this.destroyRef
    );
    this.objectChange.objectAdded$.subscribe((event) => changed(event.aliasName), this.destroyRef);
    this.objectChange.objectRemoved$.subscribe((event) => changed(event.aliasName), this.destroyRef);
    this.destroyRef.onDestroy(() => {
      bump.cancel();
      bumpStanding.cancel();
    });
  }

  /**
   * The walls in the way of sight and of light, which only what stands on the table can move.
   *
   * Kept apart from the scene so that a piece crossing the floor hands the same lists back
   * rather than cutting seven hundred terrains into segments again, and so that what has been
   * worked out about those lists survives the walk.
   */
  private readonly standingSegments = computed(() => {
    this.standingEpoch();
    const table = this.currentTable();
    if (!table) return null;
    const gridSize = table.gridSize;
    return collectSegments(table, gridSize, table.width * gridSize, table.height * gridSize, this.raisedGround());
  });

  /** The raised ground of the table in view, read again only when what stands on the table changes. */
  private readonly raisedGround = computed<GroundSurface>(() => {
    this.standingEpoch();
    const table = this.currentTable();
    return table ? groundOf(table) : FLAT_GROUND;
  });

  readonly viewer = computed<SceneViewer>(
    () => {
      this.objectChange.versionOf(PeerCursor.myCursor?.identifier ?? '')();
      this.objectChange.collectionOf('PeerCursor')();
      this.geometryEpoch();
      const preview = this.previewAsUserId();
      if (preview) {
        const asGuest = preview === GUEST_PERSONA || PeerCursor.findByUserId(preview)?.isGuest;
        return asGuest
          ? guestSeatOf(preview, this.playerVisionOwnerIds())
          : { userId: preview, isGameMaster: false, partyIds: this.partyIdsOf(preview) };
      }
      const my = PeerCursor.myCursor;
      if (my?.isGuest) return guestSeatOf(my.userId, this.playerVisionOwnerIds());
      const userId = my?.userId ?? '';
      const party = this.exploresWith();
      if (my?.isGameMaster && party !== null) return { userId, isGameMaster: false, partyIds: [party] };
      return { userId, isGameMaster: my?.isGameMaster ?? false, partyIds: this.partyIdsOf(userId) };
    },
    { equal: sameViewer }
  );

  /** Whose eyes make up the party's map (see `partyEyeOwners`). */
  private partyOwnerIds(sources: readonly SceneVisionSource[]): Set<string> {
    return partyEyeOwners(this.playerVisionOwnerIds(), sources);
  }

  private shownVisionIds(): Set<string> {
    const shown = new Set<string>();
    for (const character of this.objectStore.getObjects<GameCharacter>(GameCharacter)) {
      if (character.showVisionRange) shown.add(character.identifier);
    }
    return shown;
  }

  private playerVisionOwnerIds(): string[] {
    return playersAmong(this.objectStore.getObjects<PeerCursor>(PeerCursor));
  }

  /** The parties a user is in, by the characters they own and the parties that name them as players. */
  private partyIdsOf(userId: string): string[] {
    this.objectChange.collectionOf(Party.aliasName)();
    const parties = this.objectStore.getObjects<Party>(Party);
    for (const party of parties) this.objectChange.versionOf(party.identifier)();
    return partyIdsOwnedBy(this.objectStore.getObjects<GameCharacter>(GameCharacter), userId, parties);
  }

  /**
   * The table in view, read again as another comes into view or a field of it is written. What stands
   * on it, the blocks, the ground and the areas, is followed through `standingEpoch` and
   * `geometryEpoch`, which gather a stroke of the brush into one reading.
   */
  private currentTable(): GameTable | null {
    this.objectChange.versionOf(this.tableSelecter.identifier)();
    const table = this.tableSelecter.viewTable;
    if (table) this.objectChange.fieldsVersionOf(table.identifier)();
    return table;
  }

  readonly active = computed(() => {
    const table = this.currentTable();
    return (table?.darknessEnabled || table?.fogEnabled) ?? false;
  });

  readonly scene = computed<VisionScene | null>(() => {
    this.geometryEpoch();
    perfCounters.bump(PERF_VISION_SCENE);
    return perfTimed('scene', () => this.buildScene());
  });

  private buildScene(): VisionScene | null {
    const table = this.currentTable();
    if (!table) return null;
    const standing = this.standingSegments();
    if (!standing) return null;
    const characters = this.charactersAsSeen();
    this.sceneKeys.clear();
    for (const character of characters) {
      this.sceneKeys.set(character.identifier, characterSceneKey(character, this.pictureUrlOf));
    }
    const ground = this.raisedGround();
    const scene = assembleScene(table, characters, standing, this.characterAsSeen, ground, this.pictureUrlOf);
    const floors = this.storeys.floors();
    if (floors) {
      scene.floors = floors;
      scene.shadowCasters = scene.shadowCasters.map((caster) => this.shadowCasterStood(caster));
    }
    return withStrayEyes(scene, this.stray.eyes());
  }

  /** A thing throwing a shadow as high as it stands, on a table whose storeys lie over one another. */
  private shadowCasterStood(caster: ShadowCaster): ShadowCaster {
    const piece = this.characterAsSeen(caster.ownerId);
    if (!piece) return caster;
    const basePx = this.storeys.pointOf(piece).z;
    const heightPx = basePx + caster.radiusPx * 2;
    return { ...caster, segments: caster.segments.map((edge) => ({ ...edge, basePx, heightPx })) };
  }

  /**
   * The scene as whoever looks down on the table has it: with the lamps left out that shine on another storey than the
   * one met there, and the rest shining on the floor they hang over. The scene itself where nothing has more than one.
   */
  readonly sceneFromAbove = computed<VisionScene | null>(() => {
    const scene = this.scene();
    const floors = scene?.floors;
    if (!scene || !floors) return scene;
    const level = this.storeys.level();
    const isMet = (caster: ShadowCaster) => {
      const piece = this.characterAsSeen(caster.ownerId);
      return !piece || this.storeys.isPieceInView(piece);
    };
    return {
      ...scene,
      lights: scene.lights
        .filter((light) => this.storeys.isPointInView(light))
        .map((light) => ({ ...light, floorPx: floorSeenAt(floors, light.x, light.y, level).topPx })),
      visionSources: scene.visionSources.filter((eye) => this.storeys.isPointInView(eye)),
      shadowCasters: scene.shadowCasters.filter(isMet),
    };
  });

  /** Every character, each read where the sight and the lights take it to stand (see `HeldPlacesService`). */
  private charactersAsSeen(): GameCharacter[] {
    return this.objectStore.getObjects<GameCharacter>(GameCharacter).map((character) => this.held.asSeen(character));
  }

  private readonly characterAsSeen = (identifier: string): GameCharacter | null => {
    const character = this.objectStore.get<GameCharacter>(identifier);
    return character && this.held.asSeen(character);
  };

  /**
   * Whether a piece still gives the scene what it gave when the scene was last built.
   *
   * A piece is changed for many things the lights and the sight never read, its name or a note
   * on it among them, and building the scene again for those would set every eye on the table to
   * work out its cells again.
   */
  private leavesSceneAsBuilt(identifier: string): boolean {
    const built = this.sceneKeys.get(identifier);
    if (built === undefined) return false;
    const character = this.objectStore.get<GameCharacter>(identifier);
    return (
      character instanceof GameCharacter && characterSceneKey(this.held.asSeen(character), this.pictureUrlOf) === built
    );
  }

  readonly cellGrid = computed<CellGrid | null>(() => {
    const table = this.currentTable();
    if (!table) return null;
    return cellGridOf(table.width, table.height, table.gridSize, table.gridType);
  });

  /**
   * The eyes on the table by the storey each is on, with the cells a sight-stopping wall stands on there.
   *
   * Kept with the walls rather than with the scene, so that a piece walking about does not
   * cut every terrain on the table into cells again.
   */
  private readonly eyeStoreys = computed<EyeStoreys | null>(() => {
    this.standingEpoch();
    const grid = this.cellGrid();
    const table = this.currentTable();
    if (!grid || !table) return null;
    const [ground, heights] = [this.raisedGround(), this.groundHeights()];
    return new EyeStoreys({ floors: this.storeys.floors(), grid, blocks: table.terrains, ground, heights });
  });

  /** What an eye is in the middle of, for working out the cells it reaches. */
  surroundingsOf(eye: SceneVisionSource): EyeSurroundings {
    return this.eyeStoreys()?.surroundingsOf(eye) ?? {};
  }

  /** The cells of the storeys as they lie over one another where this seat looks down on the table. */
  private seenFromAbove(by: ByStorey): CellBits {
    return this.eyeStoreys()?.seenFrom(by, this.storeys.level()) ?? by[0];
  }

  /** How high the raised ground stands under the middle of each cell of the fog, or null where it is flat. */
  private readonly groundHeights = computed<Float64Array | null>(() => {
    const grid = this.cellGrid();
    return grid ? groundHeightsOn(grid, this.raisedGround()) : null;
  });

  readonly sightIndexes = computed<SegmentIndexes | null>(() => {
    const standing = this.standingSegments();
    const table = this.currentTable();
    if (!standing || !table) return null;
    return new SegmentIndexes(standing.sight, table.gridSize * SIGHT_INDEX_BUCKET_CELLS);
  });

  /**
   * Which cells each pair of eyes on the table reaches.
   *
   * Kept per pair rather than as one answer because three questions are asked of it: what the
   * reader sees, what the party between them has been shown, and what one piece alone reaches
   * when its own sight is drawn out.
   */
  private readonly visionCells = computed<VisionCells>(
    () => {
      const scene = this.scene();
      const grid = this.cellGrid();
      const indexes = this.sightIndexes();
      const eyes = this.eyeStoreys();
      if (!scene || !grid || !indexes || !eyes || !this.active()) return null;
      return perfTimed('cells', () => {
        const lightKey = visibleCellsLightKey(scene);
        const perSource = new Map<string, CellBits>();
        const partys: [SceneVisionSource, CellBits][] = [];
        const players = this.partyOwnerIds(scene.visionSources);
        const viewer = this.viewer();
        const shown = this.shownVisionIds();
        for (const source of scene.visionSources) {
          const party = isPartyEye(source, players);
          const wanted = party || shown.has(source.sourceId) || viewerShares(viewer, source.owner, source.partyId);
          if (!wanted) continue;
          const around = eyes.surroundingsOf(source);
          const { blocking, blockingTops, blockingBases, groundHeights } = around;
          const surroundings = [
            ...[grid, indexes, scene.lightSegments, scene.floors],
            ...[blocking, blockingTops, blockingBases, groundHeights, lightKey],
          ];
          const cells = this.cellsMemo.recall(source.sourceId, visionSourceKey(source), surroundings, () => {
            perfCounters.bump(PERF_VISION_CELLS_MISS);
            return computeVisibleCellsFor(source, { scene, grid, indexes, ...around });
          });
          perSource.set(source.sourceId, cells);
          if (party) partys.push([source, cells]);
        }
        this.cellsMemo.keepOnly(new Set(scene.visionSources.map((source) => source.sourceId)));
        return { grid, perSource, shared: eyes.reachedBy(partys) };
      });
    },
    { equal: sameVisionCells }
  );

  /** Null when the reader has no eyes of their own, which is when nothing is cut back to them. */
  private readonly viewerCells = computed<ByStorey | null>(
    () => {
      const cells = this.visionCells();
      const scene = this.scene();
      if (!cells || !scene) return null;
      const viewer = this.viewer();
      if (viewer.isGameMaster) return null;
      const mine: [SceneVisionSource, CellBits][] = [];
      for (const source of scene.visionSources) {
        if (!isOwnEye(viewer, source)) continue;
        const own = cells.perSource.get(source.sourceId);
        if (own) mine.push([source, own]);
      }
      return mine.length > 0 ? (this.eyeStoreys()?.reachedBy(mine) ?? null) : null;
    },
    { equal: sameByStorey }
  );

  /** The cells the party's eyes reach between them, those of each storey by themselves. */
  readonly partyCells = computed<{ readonly grid: CellGrid; readonly cells: ByStorey } | null>(() => {
    const cells = this.visionCells();
    return cells ? { grid: cells.grid, cells: cells.shared } : null;
  });

  readonly sharedVisibleCells = computed<{ grid: CellGrid; cells: CellBits } | null>(() => {
    const cells = this.visionCells();
    return cells ? { grid: cells.grid, cells: this.seenFromAbove(cells.shared) } : null;
  });

  /** The ground the party has been shown, as this seat looks down on it; null where the table keeps no fog. */
  readonly exploredCells = computed<CellBits | null>(
    () => {
      const explored = this.exploredByStorey();
      return explored && this.seenFromAbove(explored);
    },
    { equal: sameCells }
  );

  /** The same of each storey by itself. */
  private readonly exploredByStorey = computed<ByStorey | null>(
    () => {
      const cells = this.visionCells();
      const table = this.currentTable();
      if (!cells || !table || !table.fogEnabled) return null;
      const explored = cells.shared.map((storey) => storey.copy());
      if (fogRules(table.fogMode).remembersGround) {
        this.objectChange.collectionOf('fog-memory')();
        const memory = fogMemoryOn(table);
        if (memory) {
          this.objectChange.versionOf(memory.identifier)();
          memory.readStoreys(cells.grid, explored.length).forEach((known, at) => explored[at].or(known));
        }
      }
      return explored;
    },
    { equal: sameByStorey }
  );

  readonly overlayVision = computed<OverlayVision | undefined>(() => this.visionOf((by) => this.seenFromAbove(by)));

  /** What this reader sees and remembers, the cells of the storeys told as one by `of`. */
  private visionOf(of: (by: ByStorey) => CellBits): OverlayVision | undefined {
    const cells = this.visionCells();
    const table = this.currentTable();
    if (!cells || !table) return undefined;
    const own = this.viewerCells();
    const isGameMaster = this.viewer().isGameMaster;
    const dim = isGameMaster ? FOG_GM_ALPHA_FACTOR : 1;
    const rules = fogRules(table.fogMode);
    const known = this.exploredByStorey();
    const explored = of(known ?? cells.shared);
    // Ground the party has taken is held in plain sight: it counts as seen, so no veil falls
    // back over it and the light it was cleared under is not asked about again. Not for the
    // game master, who is shown the board as it stands rather than as the party holds it.
    const held = table.fogEnabled && rules.clearedStaysLit && !isGameMaster;
    return {
      grid: cells.grid,
      visible: held ? explored : of(own ?? cells.shared),
      explored,
      clipReveals: held ? true : own !== null,
      fogEnabled: table.fogEnabled,
      fogColor: table.fogColor,
      veilColor: FOG_VEIL_COLOR,
      veilAlpha: held ? 0 : FOG_VEIL_ALPHA * dim,
      unexploredAlpha: FOG_UNEXPLORED_ALPHA * dim,
      blurPx: table.gridSize * FOG_EDGE_BLUR_RATIO,
      rememberSeen: table.fogEnabled && rules.remembersGround,
      clearedStaysLit: held,
    };
  }

  /** What this reader sees and remembers of one storey. */
  private visionOn(storey: number): OverlayVision | undefined {
    return this.storeys.floors() ? this.visionOf((by) => cellsOnStorey(by, storey)) : this.overlayVision();
  }

  /**
   * The pieces the party can see between them right now, by identifier.
   *
   * Drawn from the cells the party's own eyes reach rather than from whoever is looking, so
   * every client works out the same answer and the record they keep agrees.
   */
  readonly partyVisiblePieces = computed<ReadonlySet<string>>(() => {
    const cells = this.visionCells();
    const scene = this.scene();
    if (!cells || !scene) return EMPTY_FOUND;
    const found = new Set<string>();
    for (const character of this.objectStore.getObjects<GameCharacter>(GameCharacter)) {
      if (!character.isVisibleOnTable || !standsInPlay(character)) continue;
      this.objectChange.versionOf(character.identifier)();
      const centre = pieceCentreOf(this.held.asSeen(character), scene.gridSize);
      const cell = cellIndexAt(cells.grid, centre.x, centre.y);
      if (cell < 0) continue;
      if (cellsOnStorey(cells.shared, this.storeys.storeyOf(character)).get(cell)) found.add(character.identifier);
    }
    return found;
  });

  /** The pieces the party has met, on a table that follows what it has found. */
  readonly foundPieces = computed<ReadonlySet<string>>(() => {
    const table = this.currentTable();
    if (!table || !table.fogEnabled || !fogRules(table.fogMode).tracksFoundPieces) return EMPTY_FOUND;
    this.objectChange.collectionOf('fog-memory')();
    const memory = fogMemoryOn(table);
    if (!memory) return EMPTY_FOUND;
    this.objectChange.versionOf(memory.identifier)();
    return memory.readFound();
  });

  /**
   * The cells one piece's own eyes reach on the table in view, for drawing that piece's sight on
   * its own.
   *
   * Null when darkness and fog are both off, or when the piece is not one whose sight this reader
   * is given.
   */
  visibleCellsOf(identifier: string): { grid: CellGrid; cells: CellBits } | null {
    const cells = this.visionCells();
    const own = cells?.perSource.get(identifier);
    return cells && own ? { grid: cells.grid, cells: own } : null;
  }

  /**
   * Whether a thing standing on the floor is on ground nobody has walked to.
   *
   * Scenery rather than a piece with eyes: a lamp, a note, a card left on the board. Ground
   * the party has cleared keeps showing what is on it, so this asks only whether the ground
   * has been walked to at all.
   */
  isPieceHiddenByFog(object: TabletopObject, sizeCells = 1): boolean {
    const scene = this.scene();
    if (!scene?.fogEnabled || !object.isVisibleOnTable || surfaceOf(object) !== 'floor') return false;
    const half = (scene.gridSize * Math.max(sizeCells, 0.25)) / 2;
    const storey = this.storeys.storeyOf(object);
    return this.isHiddenByFog(object.location.x + half, object.location.y + half, storey);
  }

  /**
   * Whether a thing standing on the floor is kept from this seat's view of the table: by the fog, or by the building it
   * stands in, on a storey this seat is not shown or under the floor of one it is.
   */
  isPieceOutOfView(object: TabletopObject, sizeCells = 1): boolean {
    return !this.storeys.isPieceInView(object) || this.isPieceHiddenByFog(object, sizeCells);
  }

  /** Whether a character is in this seat's view of the table: one it can see, that the building it stands in does not cover. */
  isTokenInView(character: GameCharacter): boolean {
    return this.storeys.isPieceInView(this.links.seenAs(character)) && this.isTokenVisible(character);
  }

  /**
   * Whether the fog lies over the whole of a block standing on the floor, which is then not drawn for
   * this seat at all: nothing of it is on ground the party has walked to. A block the party has reached
   * part of stays, cut back to that part (see {@link terrainFogCover}). Never for the game master, nor
   * for a block put on a wall or a board.
   */
  isTerrainHiddenByFog(terrain: Terrain): boolean {
    if (!this.cutsBlocks()) return false;
    const scope = this.fogScope();
    const version = this.objectChange.versionOf(terrain.identifier)();
    const { x, y } = terrain.location;
    const told = this.fogTold.get(terrain);
    // Where it stands is compared as well: one a hand carries is moved before the change to it is told of.
    if (told?.scope === scope && told.version === version && told.x === x && told.y === y) return told.isHidden;
    const cover = this.terrainFogCover(terrain);
    const isHidden = cover !== null && !cover.cleared.some((cell) => cell);
    this.fogTold.set(terrain, { scope, version, x, y, isHidden });
    return isHidden;
  }

  /**
   * Whether the fog keeps any block of this table from this seat, whole or in part. Told apart from what it keeps, so
   * that where it keeps nothing, what hangs on it stays as it is while pieces walk and the lamps and sights go with them.
   */
  private readonly cutsBlocks = computed(
    () =>
      this.active() &&
      !this.viewer().isGameMaster &&
      this.scene()?.fogEnabled === true &&
      this.visionCells() !== null &&
      this.exploredByStorey() !== null
  );

  /** The cells of a terrain as {@link terrainFogCover} has them, for cutting it to alone: null where no fog cuts any. */
  terrainFogCut(terrain: Terrain): TerrainFogCover | null {
    return this.cutsBlocks() ? this.terrainFogCover(terrain) : null;
  }

  /**
   * What was told of each block by {@link isTerrainHiddenByFog}, and when: it is asked of every block of the table with
   * every frame the view moves in, by what is laid over the canvas, and hangs on nothing of the view.
   */
  private readonly fogTold = new WeakMap<
    Terrain,
    {
      readonly scope: object;
      readonly version: number;
      readonly x: number;
      readonly y: number;
      readonly isHidden: boolean;
    }
  >();
  /** All that answer hangs on but the block itself, as one object that is new whenever any of it is. */
  private readonly fogScope = computed<object>(() => ({
    of: [this.active(), this.scene(), this.visionCells(), this.viewer(), this.exploredByStorey(), this.coverScope()],
  }));

  /**
   * Whether the fog lies over the whole of a box laid on the floor and turned about its middle, as a
   * picture laid there is, which is then not drawn for this seat at all: no cell whose middle it covers
   * is ground the party has walked to, nor, for a box covering the middle of none, the ground under its
   * own middle, as `isTurnedBoxUnexplored` judges it for the video of a recording too. The box is given
   * by its corner at the north-west and its size before it was turned, in table pixels. Never for the
   * game master, nor where there is no fog.
   */
  isFloorBoxHiddenByFog(
    box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
    rotateDeg: number
  ): boolean {
    if (this.viewer().isGameMaster) return false;
    const explored = this.exploredCells();
    const cells = this.visionCells();
    if (!explored || !cells) return false;
    return isTurnedBoxUnexplored({ grid: cells.grid, explored }, box, rotateDeg);
  }

  /**
   * Whether this seat is shown what lies on a cell of a grid of the table in view: anywhere for the game
   * master, and for the rest anywhere but ground nobody has walked to yet while the fog is on, read at
   * the middle of the cell. What is painted on the ground itself answers to it, so that the shape of
   * what is painted there does not show through the fog.
   */
  isCellShown(grid: CellGrid, index: number): boolean {
    if (index < 0 || index >= cellCount(grid)) return false;
    const middle = cellCenterOf(grid, index);
    return !this.isHiddenByFog(middle.x, middle.y);
  }

  /**
   * Those of the cells given this seat is shown (see {@link isCellShown}), for ground painted cell by
   * cell, as where movement is closed; the very cells given where nothing is hidden from this seat.
   */
  shownCells(grid: CellGrid, cells: CellBits): CellBits {
    if (!this.hidesGround()) return cells;
    const shown = new CellBits(cells.count);
    for (let index = 0; index < cells.count; index++) {
      if (cells.get(index) && this.isCellShown(grid, index)) shown.set(index);
    }
    return shown;
  }

  /** What {@link keptShownCells} last cut each set of cells to, and the fog it was cut under. */
  private readonly keptCuts = new WeakMap<
    CellBits,
    { grid: CellGrid; viewer: SceneViewer; explored: CellBits | null; vision: VisionCells; shown: CellBits }
  >();

  /**
   * {@link shownCells}, kept for a set of cells until the fog over it moves on, for ground painted from
   * the same set again and again, as a reach is: the same set comes back while nothing the fog hides from
   * this seat has changed, so what is drawn from it need not be drawn again.
   */
  keptShownCells(grid: CellGrid, cells: CellBits): CellBits {
    const viewer = this.viewer();
    const explored = this.exploredCells();
    const vision = this.visionCells();
    const kept = this.keptCuts.get(cells);
    if (
      kept &&
      kept.viewer === viewer &&
      kept.explored === explored &&
      kept.vision === vision &&
      sameCoverGrid(kept.grid, grid)
    ) {
      return kept.shown;
    }
    const shown = this.shownCells(grid, cells);
    this.keptCuts.set(cells, { grid, viewer, explored, vision, shown });
    return shown;
  }

  /**
   * Whether this seat is shown a stretch of ground laid as one, as ground dear to cross or a trap: any
   * one cell of it shown (see {@link isCellShown}), which then shows the whole of it, as a stretch the
   * party has come to the edge of is one they are looking at.
   */
  isGroundShown(grid: CellGrid, rect: CellRect): boolean {
    if (!this.hidesGround()) return true;
    for (let row = rect.row; row < rect.row + rect.height; row++) {
      for (let col = rect.col; col < rect.col + rect.width; col++) {
        if (this.isCellShown(grid, cellIndexOf(grid, col, row))) return true;
      }
    }
    return false;
  }

  /** Whether the fog keeps any ground from this seat: never from the game master, nor where there is no fog. */
  private hidesGround(): boolean {
    return !this.viewer().isGameMaster && this.exploredCells() !== null;
  }

  /** What the fog over this table is made of, for whatever has to paint some of its own. */
  fogColor(): string {
    return this.currentTable()?.fogColor ?? DEFAULT_FOG_COLOR;
  }

  /**
   * Which of the cells a terrain stands on the party has walked to, in the terrain's own rows.
   *
   * A piece of terrain is one box however many cells it covers, and a box is drawn whole or
   * not at all, so the faces are cut to this instead. That keeps a wall gathered from a dozen
   * cells in one piece and still lets the fog lie across the part of it nobody has reached.
   */
  terrainFogCover(terrain: Terrain, planeZ = 0): TerrainFogCover | null {
    if (!this.active()) return null;
    const scene = this.scene();
    const cells = this.visionCells();
    if (!scene || !cells) return null;
    if (surfaceOf(terrain) !== 'floor') return null;

    // The game master is shown everything, and a table with the fog off hides nothing; both
    // still read their light cell by cell, or a long wall is answered for by its middle and
    // a wide one by ground beyond its own edge.
    const gm = this.viewer().isGameMaster;
    const known = !gm && scene.fogEnabled ? this.exploredByStorey() : null;
    if (!gm && scene.fogEnabled && !known) return null;
    const storey = storeyOf(terrain);
    const explored = known && cellsOnStorey(known, storey);
    // What is built on a storey is lit over the floor of that, as it is not through it.
    if (storey > 1 && planeZ <= 0) planeZ = terrainBasePx(terrain, scene.gridSize) + 1;

    const grid = cells.grid;
    const footprint = terrainFootprintOf(terrain, grid.sizePx);
    const { cols, rows } = footprint;
    const memoKey = this.coverScope();
    let byTerrain = this.coverMemo.get(memoKey);
    if (!byTerrain) {
      byTerrain = new Map();
      this.coverMemo.set(memoKey, byTerrain);
    }
    const key = `${terrain.identifier}:${terrain.location.x}:${terrain.location.y}:${terrain.rotate}:${cols}x${rows}:${planeZ}`;
    const held = byTerrain.get(key);
    if (held) return held;
    perfCounters.bump(PERF_TERRAIN_COVER_MISS);
    const built = this.coverOf(terrain, grid, explored, footprint, planeZ);
    byTerrain.set(key, built);
    return built;
  }

  private readonly coverMemo = new WeakMap<object, Map<string, TerrainFogCover>>();

  /**
   * What a terrain's cover is worked out against, as one object that is new whenever any of it is.
   *
   * Not the scene-lifetime memo, since the fog's record changes without the scene changing. Nor
   * the cells alone, which stay the same object while nobody's sight has changed: the light on a
   * terrain also turns on whose eyes it is read for, and on the lights of the scene.
   */
  private readonly coverScope = computed<CoverScope>(
    () => {
      const scene = this.scene();
      const viewer = this.viewer();
      const cells = this.visionCells();
      return {
        active: this.active(),
        lights: scene ? visibleCellsLightKey(scene) : '',
        lightIds: scene ? scene.lights.map((light) => `${light.sourceId}:${light.revealToAll}`).join('|') : '',
        darknessLevel: scene?.darknessLevel ?? 0,
        fogEnabled: scene?.fogEnabled ?? false,
        gridSize: scene?.gridSize ?? 0,
        walls: this.standingEpoch(),
        eyes: scene && !viewer.isGameMaster ? ownedSources(scene, viewer).map(visionSourceKey).join('|') : '',
        viewer,
        grid: cells?.grid ?? null,
        visible: this.viewerCells() ?? cells?.shared ?? null,
        explored: this.exploredByStorey(),
        clearedStaysLit: this.overlayVision()?.clearedStaysLit ?? false,
      };
    },
    { equal: sameCoverScope }
  );

  private coverOf(
    terrain: Terrain,
    grid: CellGrid,
    explored: CellBits | null,
    footprint: TerrainFootprint,
    planeZ = 0
  ): TerrainFogCover {
    const viewer = this.viewer();
    const fog = this.visionOn(storeyOf(terrain));
    const lighting: CoverLighting = {
      scene: this.scene(),
      seenScene: () => this.seenScene(),
      viewer,
      blocking: this.eyeStoreys()?.upTo(storeyOf(terrain)).blocking ?? null,
      // The game master sees every cell; a reader sees what the fog says they see.
      // Nothing to ask where the table keeps no fog: an empty set answers "nowhere is in sight",
      // which held every face of every block at the bare darkness however well a lamp lit it.
      visible: viewer.isGameMaster ? null : (fog?.visible ?? null),
      litExplored: fog?.clearedStaysLit ? fog.explored : null,
    };
    return terrainCoverOf(lighting, grid, explored, footprint, planeZ);
  }

  /**
   * Whether a point on the table is under ground the party has not explored yet.
   *
   * Never for the game master, and never where there is no fog to read or the point is off the
   * grid. Asked of what is met there from where this seat looks down, unless a storey is told.
   */
  isHiddenByFog(x: number, y: number, storey?: number): boolean {
    if (this.viewer().isGameMaster) return false;
    const known = this.exploredByStorey();
    const cells = this.visionCells();
    if (!known || !cells) return false;
    const explored = storey === undefined ? this.exploredCells()! : cellsOnStorey(known, storey);
    return isUnexploredAt({ grid: cells.grid, explored }, x, y);
  }

  /**
   * How brightly the top of a block comes out.
   *
   * A roof is a surface of its own, level with whatever is standing on it, so its fog and light
   * are read at the roof's own height rather than along the floor, where the block's shadow lies.
   * A lamp on a roof lights it exactly as it would light the ground.
   *
   * A block flat on the floor is read the way every other surface is.
   */
  terrainTopBrightness(terrain: Terrain, centreX: number, centreY: number, radiusPx: number): number {
    if (!this.active()) return 1;
    const scene = this.scene();
    if (!scene) return 1;
    const top = this.terrainTopZ(terrain);
    if (top <= 0) return this.terrainBrightness(terrain, centreX, centreY, radiusPx);
    const cover = this.terrainFogCover(terrain, top);
    if (!cover) return this.objectBrightness(centreX, centreY, radiusPx, true, top);
    return brightestCleared(cover);
  }

  /** How high the top of a block stands, in pixels above the floor. */
  terrainTopZ(terrain: Terrain): number {
    const scene = this.scene();
    return scene ? terrainTopPx(terrain, scene.gridSize) : 0;
  }

  /** The cells of a block's roof, each read at the height the roof stands at. */
  terrainTopCover(terrain: Terrain): TerrainFogCover | null {
    const top = this.terrainTopZ(terrain);
    return top > 0 ? this.terrainFogCover(terrain, top) : this.terrainFogCover(terrain);
  }

  /**
   * How bright a terrain is drawn: the brightest of the cells the party has reached it at, rather
   * than the light at its middle.
   *
   * A wall gathered from a dozen cells is drawn only where the party has reached it, and its middle
   * is usually neither reached nor lit, so reading it there would leave the one cell beside a torch
   * as black as the ten behind it. A terrain with no cells to read is lit as a thing standing at
   * its top, since the top of a wall is a surface of its own and a lamp level with it lights along
   * it. Full brightness while darkness and fog are both off.
   */
  terrainBrightness(terrain: Terrain, centreX: number, centreY: number, radiusPx: number): number {
    if (!this.active()) return 1;
    const scene = this.scene();
    if (!scene) return 1;
    const cover = this.terrainFogCover(terrain);
    const top = terrainTopPx(terrain, scene.gridSize);
    if (!cover) return this.objectBrightness(centreX, centreY, radiusPx, true, top);

    return brightestCleared(cover);
  }

  /**
   * How bright a thing standing on the table comes out.
   *
   * `standingZ` is the surface it is standing on, not its own top: the ground for most of a
   * table, and the top of a wall for whatever has climbed onto one. Read against the ground
   * far below, a piece on a walkway level with a lamp would come out dark beside it.
   */
  objectBrightness(x: number, y: number, radiusPx = 0, ignoreShadowCasters = false, standingZ = 0): number {
    if (!this.active()) return 1;
    const scene = this.scene();
    if (!scene) return 1;
    return this.recall(`bright:${x}:${y}:${radiusPx}:${ignoreShadowCasters}:${standingZ}`, () =>
      objectBrightnessFor(scene, this.viewer(), x, y, radiusPx, ignoreShadowCasters, standingZ)
    );
  }

  /** The CSS filter that darkens something standing at a point to how lit it is, or null when it is fully lit. */
  objectFilter(x: number, y: number, radiusPx = 0, ignoreShadowCasters = false, standingZ = 0): string | null {
    const brightness = this.objectBrightness(x, y, radiusPx, ignoreShadowCasters, standingZ);
    return brightness < 1 ? `brightness(${brightness.toFixed(3)})` : null;
  }

  /**
   * The shadows pieces throw onto a wall face, from the lights this reader can see.
   *
   * None while darkness and fog are both off.
   */
  wallSilhouettes(face: WallFace): WallSilhouette[] {
    if (!this.active()) return EMPTY_SILHOUETTES;
    const scene = this.seenScene();
    if (!scene) return EMPTY_SILHOUETTES;
    return this.recall(`sil:${faceKey(face)}`, () => computeWallSilhouettes(scene, face, scene.gridSize * 1.5));
  }

  /**
   * The pools of light falling on a wall face, from the lights this reader can see.
   *
   * None while darkness and fog are both off.
   */
  wallLights(face: WallFace): WallLight[] {
    if (!this.active()) return EMPTY_WALL_LIGHTS;
    const scene = this.seenScene();
    if (!scene) return EMPTY_WALL_LIGHTS;
    return this.recall(`wl:${faceKey(face)}`, () => computeWallLights(scene, face));
  }

  /**
   * The scene as the reader has it, with the lamps they cannot see taken out of it.
   *
   * A wall lit on the far side of another wall is still a wall nobody can see, so the pool
   * and the shadows thrown on it are left off rather than shining through what hides them.
   *
   * A wall is painted at the darkness of the table and lit only where a pool falls on it, so
   * this is what keeps a lamp shut in a room from throwing its pool onto the walls of that
   * room for somebody standing outside. Asking instead whether the face as a whole can be
   * seen would take the pools off a long wall whose middle happens to be dark, which is most
   * of a long wall.
   */
  private seenScene(): VisionScene | null {
    const scene = this.scene();
    if (!scene || this.viewer().isGameMaster) return scene;
    return this.recall('seen:scene', () => {
      const lights = scene.lights.filter((light) => this.lightIsSeen(scene, light));
      return lights.length === scene.lights.length ? scene : { ...scene, lights };
    });
  }

  private lightIsSeen(scene: VisionScene, light: SceneLight): boolean {
    const viewer = this.viewer();
    if (viewer.isGameMaster || light.revealToAll) return true;
    return this.recall(`lseen:${light.sourceId}`, () => isPointVisible(scene, light.x, light.y, viewer, light.z));
  }

  /** How bright unlit ground reads for this reader, from 0 in full dark to 1 with no darkness at all. */
  ambientBrightness(): number {
    if (!this.active()) return 1;
    const scene = this.scene();
    if (!scene) return 1;
    return 1 - darknessAlphaFor(scene, this.viewer());
  }

  /**
   * The colour the dark is painted in, for anything the darkness canvas cannot reach.
   *
   * That canvas is one sheet laid on the floor. A building stands above it, so the top of one
   * is never covered by it and has to wear the same colour itself.
   */
  ambientShade(): { color: string; alpha: number } | null {
    if (!this.active()) return null;
    const scene = this.scene();
    if (!scene) return null;
    const alpha = darknessAlphaFor(scene, this.viewer());
    return alpha > 0 ? { color: scene.ambientColor, alpha } : null;
  }

  private emissiveLights(): { lights: SceneLight[]; gridSize: number } {
    this.geometryEpoch();
    const table = this.currentTable();
    if (!table) return { lights: [], gridSize: 50 };
    const lights = collectLights(table, this.charactersAsSeen(), table.gridSize, this.characterAsSeen);
    const scene = this.scene();
    const met = this.storeys.floors() ? lights.filter((light) => this.storeys.isPointInView(light)) : lights;
    const seen = scene && this.active() ? met.filter((light) => this.lightIsSeen(scene, light)) : met;
    return { lights: seen, gridSize: table.gridSize };
  }

  /**
   * The beams the lights on the table in view throw, for the overlay that draws them.
   *
   * While darkness or fog is on, lights this reader cannot see are left out.
   */
  lightBeams(): LightBeam[] {
    return this.recall(`beams:${this.storeys.level()}`, () => {
      const beams: LightBeam[] = [];
      for (const light of this.emissiveLights().lights) {
        const beam = computeLightBeam(light);
        if (beam) beams.push(beam);
      }
      return beams;
    });
  }

  /**
   * The glow around each light on the table in view, for the overlay that draws them.
   *
   * While darkness or fog is on, lights this reader cannot see are left out.
   */
  lightGlows(): LightGlow[] {
    return this.recall(`glows:${this.storeys.level()}`, () => {
      const { lights, gridSize } = this.emissiveLights();
      const glows: LightGlow[] = [];
      for (const light of lights) {
        const glow = computeLightGlow(light, gridSize);
        if (glow) glows.push(glow);
      }
      return glows;
    });
  }

  /**
   * Whether a board on the table is shown to this reader: every one, but for a bench only the master sees
   * (`isMastersBench`), which the master looking at the table as a player would is not shown either.
   */
  isBoardShown(board: WhiteBoard): boolean {
    return !isMastersBench(board) || this.viewer().isGameMaster;
  }

  /**
   * Whether this reader can see a piece through the dark and the fog.
   *
   * Always for the game master, for a piece of the reader's own or their party's, for a piece off
   * the floor, and for a piece the party has already found. Under fog a piece answers to the cells
   * the fog is drawn from; otherwise to a line of sight to its eyes. A piece in stealth is seen
   * only by the game master, its owner and its party, whatever the light. A part is drawn as its
   * body, so it is seen where its body is: a body in stealth hides its parts with it.
   */
  isTokenVisible(character: GameCharacter): boolean {
    const viewer = this.viewer();
    if (waitsOutOfSight(character)) return viewer.isGameMaster;
    const judged = this.links.seenAs(character);
    return tokenVisibleTo(
      {
        scene: () => (this.active() ? this.scene() : null),
        viewer,
        found: () => this.foundPieces(),
        fog: () => this.visionOn(this.storeys.storeyOf(judged)),
        pointVisible: (x, y, z) => {
          const scene = this.scene();
          return !scene || this.recall(`tok:${x}:${y}:${z}`, () => isPointVisible(scene, x, y, viewer, z));
        },
      },
      judged
    );
  }

  /**
   * Whether a piece belongs to a player: it has an owner who is not the game master. An owner not in
   * the room just now is taken for a player, whose piece it most likely is.
   */
  private isPlayersOwn(character: GameCharacter): boolean {
    if (!character.owner) return false;
    return !PeerCursor.findByUserId(character.owner)?.isGameMaster;
  }

  /**
   * Whether the players see a piece in stealth: a player owns it, or it stands in a party a player's
   * own piece is in.
   */
  private isPlayersSide(character: GameCharacter): boolean {
    if (this.isPlayersOwn(character)) return true;
    const party = character.partyIdentifier;
    if (!party) return false;
    return this.objectStore
      .getObjects<GameCharacter>(GameCharacter)
      .some((piece) => piece.partyIdentifier === party && this.isPlayersOwn(piece));
  }

  /**
   * Whether a character may be named in a list this reader reads: the inventory, the round, the
   * speakers in the chat.
   *
   * A list would otherwise name what the table keeps in the dark or under the fog, so a piece on
   * the table is listed only where it is drawn. One the game master has put out of sight is listed
   * for the game master and for its owner, and for nobody else: a game master looking at the table
   * as a player would is shown what that player is. Anything else off the table, in a tab of its
   * own or in the graveyard, is not the table's to hide. A part is listed where its body would be.
   */
  mayBeListed(character: GameCharacter): boolean {
    const place = character.location.name;
    if (place === CONCEALED_LOCATION) return this.knowsOfConcealed(character);
    return place !== 'table' || this.isTokenVisible(character);
  }

  /**
   * Whether a character may be offered by name to this reader, as among the pieces to speak as, to
   * act as or to aim at: one that may be listed and whose name is not kept from them.
   */
  mayBeNamed(character: GameCharacter): boolean {
    return this.mayBeListed(character) && !this.names.isKept(character);
  }

  /**
   * Whether a character may be named in what one seat hands round to the whole room, whoever hands
   * it: its name is not hidden, and the players between them may list it, as one off the table that
   * is not put out of sight, or one on the table the party sees (see {@link isSeenByParty}). The game
   * master who hands it round sees the whole board, so their own view cannot answer.
   */
  mayBeNamedToRoom(character: GameCharacter): boolean {
    if (this.names.said(character) !== character.name) return false;
    const place = character.location.name;
    if (place === CONCEALED_LOCATION) return false;
    return place !== 'table' || this.isSeenByParty(character);
  }

  /**
   * Whether this reader knows of a piece the game master has put out of sight: the game master
   * does, and so does the one who owns it, whose piece it stays while it is away. The same rule
   * decides which windows about a thing out of sight stay open (`knowsOfOutOfSight`).
   */
  knowsOfConcealed(character: GameCharacter): boolean {
    return knowsOfOutOfSight(character, this.viewer());
  }

  /**
   * Whether the players, between them, can see a character on the table, whoever is asking.
   *
   * For what one seat says to everyone, such as whose turn it is: the game master who says it sees
   * the whole board, so their own view cannot answer. The party sees what its eyes reach now, the
   * ground it has cleared on a table that keeps it, and the pieces it has met on one that follows
   * them. A piece in stealth is seen only where a player owns it or it stands in a player's party;
   * the game master's own is not.
   */
  isSeenByParty(character: GameCharacter): boolean {
    return seenByParty(
      {
        scene: this.scene(),
        found: () => this.foundPieces(),
        cells: () => {
          const cells = this.visionCells();
          return cells && { grid: cells.grid, shared: cellsOnStorey(cells.shared, this.storeys.storeyOf(character)) };
        },
        explored: () => {
          const table = this.currentTable();
          const known = this.exploredByStorey();
          if (!known || !table?.fogEnabled || !fogRules(table.fogMode).remembersGround) return null;
          return cellsOnStorey(known, this.storeys.storeyOf(character));
        },
        playersSide: (piece) => this.isPlayersSide(piece),
      },
      character
    );
  }
}
