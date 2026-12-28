import {
  computed,
  DestroyRef,
  effect,
  EffectRef,
  inject,
  Injectable,
  InjectionToken,
  Injector,
  signal,
  untracked,
} from '@angular/core';
import { EffectFrameService } from '@axe/application/effect/effect-frame.service';
import { EffectLightService } from '@axe/application/effect/effect-light.service';
import { GameClockService } from '@axe/application/game-clock/game-clock.service';
import { ImageService } from '@axe/application/storage/image.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { AmbienceService, type WeatherAmbience } from '@axe/application/tabletop/ambience.service';
import { BundledModelsService } from '@axe/application/tabletop/bundled-models.service';
import { FaintConcealedService } from '@axe/application/tabletop/faint-concealed.service';
import { FloorCanvasesService } from '@axe/application/tabletop/floor-canvases.service';
import { GroundService } from '@axe/application/tabletop/ground.service';
import { JoinedWallsService } from '@axe/application/tabletop/joined-walls.service';
import { LightFlickerClockService } from '@axe/application/tabletop/light-flicker-clock.service';
import { LightSlotsService } from '@axe/application/tabletop/light-slots.service';
import { ModelFitService } from '@axe/application/tabletop/model-fit.service';
import { PlacedRulerService } from '@axe/application/tabletop/placed-ruler.service';
import { RulerService } from '@axe/application/tabletop/ruler.service';
import { SolidRangeService } from '@axe/application/tabletop/solid-range.service';
import { SpellWallsService } from '@axe/application/tabletop/spell-walls.service';
import { StandingGroundService } from '@axe/application/tabletop/standing-ground.service';
import { Table3dQualityService } from '@axe/application/tabletop/table-3d-quality.service';
import { TableAmbienceService } from '@axe/application/tabletop/table-ambience.service';
import { TableCameraService } from '@axe/application/tabletop/table-camera.service';
import { TableCoverService } from '@axe/application/tabletop/table-cover.service';
import { TableEyeService } from '@axe/application/tabletop/table-eye.service';
import { TablePiecesService } from '@axe/application/tabletop/table-pieces.service';
import { TableVeilService } from '@axe/application/tabletop/table-veil.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { TransientPlacementService } from '@axe/application/tabletop/transient-placement.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { WaterService } from '@axe/application/tabletop/water.service';
import { MotionService } from '@axe/application/ui/motion.service';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { TableGraphics, tableGraphicsOf } from '@axe/core/util/graphics-acceleration';
import { sameEntries } from '@axe/core/util/same-fields';
import type { DiceMaterial } from '@axe/domain/dice/dice-3d/dice-look';
import { ambiencePalette } from '@axe/domain/effect/ambience/ambience-kind';
import { effectGroundOf } from '@axe/domain/effect/scene/effect-ground';
import { EMPTY_EFFECT_FRAME } from '@axe/domain/effect/scene/effect-scene';
import { dayFractionOf } from '@axe/domain/game-clock/game-clock';
import { matrixColumns, tableEyeMatrix } from '@axe/domain/tabletop/camera/table-camera';
import { type DoorMotion, movedByDoor, openDoorMotion } from '@axe/domain/tabletop/door-motion';
import { FloorPicture } from '@axe/domain/tabletop/floor-picture';
import { groundLiftOfBlock, type GroundSurface } from '@axe/domain/tabletop/ground/ground-surface';
import { type PieceModel, pieceModelOf } from '@axe/domain/tabletop/piece-model';
import { TableBackgroundLayer } from '@axe/domain/tabletop/table-background-layer';
import { tableSkyKindOf } from '@axe/domain/tabletop/table-sky';
import { DoorStyle, Terrain } from '@axe/domain/tabletop/terrain';
import { forEachCellUnder, terrainBoxOf } from '@axe/domain/tabletop/terrain-box';
import { flickers } from '@axe/domain/tabletop/vision-scene/light-flicker';
import type { WaterCell } from '@axe/domain/tabletop/water/water-cells';
import { currentOf, type WaterCurrent } from '@axe/domain/tabletop/water/water-current';
import {
  type WaterColumn,
  waterColumnsOf,
  waterFallsOf,
  type WaterSpout,
} from '@axe/domain/tabletop/water/water-falls';
import { waterShoreOf } from '@axe/domain/tabletop/water/water-shore';
import { waterSidesOf } from '@axe/domain/tabletop/water/water-sides';
import { faintFaces, faintFloorPicture, faintModel } from '@axe/domain/tabletop/world/faint-parts';
import { floorPicturesOf } from '@axe/domain/tabletop/world/floor-pictures';
import { skyDomeAt } from '@axe/domain/tabletop/world/sky-dome';
import { skyLightAt } from '@axe/domain/tabletop/world/sky-light';
import { tableBackdropsOf, tableLayersOf } from '@axe/domain/tabletop/world/table-layers';
import type { TableWorldModel } from '@axe/domain/tabletop/world/table-models';
import { eyeAxesOf } from '@axe/domain/tabletop/world/table-sprites';
import { tableWaterOf } from '@axe/domain/tabletop/world/table-water';
import {
  blockFacesOn,
  sameTableWorld,
  TableWorld,
  type TableWorldCap,
  tableWorldOf,
  type TableWorldWall,
} from '@axe/domain/tabletop/world/table-world';
import { type WallJoinCell, wallJoinsOf } from '@axe/domain/tabletop/world/wall-joins';
import type { WeatherTint } from '@axe/domain/tabletop/world/weather/weather-air';
import { readyAhead } from '@axe/infrastructure/table-3d/ready-ahead';
import type {
  Table3dArea,
  Table3dBackend,
  Table3dCamera,
  Table3dDiceThrow,
  Table3dEngine,
  Table3dEngineModule,
  Table3dGrid,
  Table3dStats,
  Table3dWeather,
} from '@axe/infrastructure/table-3d/table-3d-port';
import { FRAME_SLACK_MS, SLOW_MOTION_FRAME_MS } from '@axe/infrastructure/table-3d/table-3d-port';

/**
 * How the canvas draws the table through three.js: through WebGPU where it can be had, or through
 * WebGL2 alone even then, for holding the two side by side; or not at all, for a page that drives
 * the table without looking at it, as a spec does that works the table through the page and picking
 * alone, which then spends nothing on drawing.
 */
export type TableRenderer = 'three' | 'three-webgl2' | 'none';

const RENDERERS: readonly TableRenderer[] = ['three', 'three-webgl2', 'none'];

/** Loads the module the engine is made in, which holds three.js and so is loaded only when it is wanted. */
export const TABLE_3D_ENGINES = new InjectionToken<() => Promise<Table3dEngineModule>>('table 3d engines', {
  providedIn: 'root',
  factory: () => () => import('@axe/infrastructure/table-3d/table-3d-engine'),
});

/** How many times a canvas whose drawing the graphics card let go is made again, before the table is left alone. */
const RESTARTS = 3;

/** How often a flickering light the scene lights itself is brightened and dimmed, as the page redraws its own. */
const FLICKER_INTERVAL_MS = 50;

/** How long models about to come are waited for once the rest of the first table is drawn; see {@link Table3dService.whenFitToShow}. */
const MODELS_GRACE_MS = 1000;

/** Asks which interfaces this browser can draw the table through. */
export const TABLE_GRAPHICS = new InjectionToken<() => Promise<TableGraphics>>('table graphics', {
  providedIn: 'root',
  factory: () => () => tableGraphicsOf(),
});

/** Whether a browser can draw the table at all. */
function canDraw(graphics: TableGraphics): boolean {
  return graphics.webgpu || graphics.webgl2;
}

/**
 * How far an open door's middle has gone from where it stands shut, on the board: moved as the door's
 * own frame is moved by its opening, then turned with the block, as the faces of the door are.
 */
function doorSwungMiddle(terrain: Terrain, gridSize: number, door: DoorMotion | null): { x: number; y: number } {
  if (!door) return { x: 0, y: 0 };
  const width = terrain.width * gridSize;
  const depth = terrain.depth * gridSize;
  const moved = movedByDoor(door, width / 2, depth / 2);
  const dx = moved.x - width / 2;
  const dy = moved.y - depth / 2;
  const turn = (terrain.rotate * Math.PI) / 180;
  return { x: dx * Math.cos(turn) - dy * Math.sin(turn), y: dx * Math.sin(turn) + dy * Math.cos(turn) };
}

/**
 * Draws the table on a canvas through three.js, for a seat that has asked for it while the canvas
 * does not yet draw everything the page does.
 *
 * The scene is worked out from the room alone and handed to the engine, which is loaded only once a
 * canvas is given. The engine draws on the next frame after anything it was told changes, and not
 * otherwise.
 */
@Injectable({ providedIn: 'root' })
export class Table3dService {
  private readonly tabletop = inject(TabletopService);
  private readonly camera = inject(TableCameraService);
  private readonly eyes = inject(TableEyeService);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly images = inject(ImageService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly vision = inject(VisionService);
  private readonly pieces = inject(TablePiecesService);
  private readonly faint = inject(FaintConcealedService);
  private readonly solidRanges = inject(SolidRangeService);
  private readonly ruler = inject(RulerService);
  private readonly placedRulers = inject(PlacedRulerService);
  private readonly modelFits = inject(ModelFitService);
  private readonly joinedWalls = inject(JoinedWallsService);
  private readonly floorCanvases = inject(FloorCanvasesService);
  private readonly spellWalls = inject(SpellWallsService);
  private readonly tableVeil = inject(TableVeilService);
  private readonly lightSlots = inject(LightSlotsService);
  private readonly effectLights = inject(EffectLightService);
  private readonly effectFrames = inject(EffectFrameService);
  private readonly flickerClock = inject(LightFlickerClockService);
  private readonly bundledModels = inject(BundledModelsService);
  private readonly quality = inject(Table3dQualityService);
  private readonly gameClock = inject(GameClockService);
  private readonly motion = inject(MotionService);
  private readonly waterCells = inject(WaterService);
  private readonly ambience = inject(AmbienceService);
  private readonly ambiences = inject(TableAmbienceService);
  private readonly transient = inject(TransientPlacementService);
  private readonly cover = inject(TableCoverService);

  /**
   * The light of the sky over the table at the story's hour, as the room's clock tells it, in the
   * colours of the sky drawn over it where one is. The weather dims it where the scene is drawn.
   */
  readonly skyLight = computed(() => skyLightAt(this.dayFraction(), this.underClockSky()));

  /** The sky drawn past the board of the table in view, as it is at the story's hour, or none where the table shows its background picture. */
  readonly sky = computed(() => (this.underClockSky() ? skyDomeAt(this.dayFraction()) : null));

  /**
   * Whether the table in view has the clock's sky drawn over it, which tells only as that changes, not
   * as anything else of the table does.
   */
  private readonly underClockSky = computed(
    () => tableSkyKindOf(this.tabletop.currentTableFields()?.skyKind) === 'clock'
  );

  /** How far through the story's day it is, from 0 at midnight to 1. */
  private readonly dayFraction = computed(() =>
    dayFractionOf(this.gameClock.clock(), this.gameClock.periods().length, this.gameClock.skies())
  );
  private readonly ground = inject(GroundService);
  private readonly standing = inject(StandingGroundService);
  private readonly loadEngines = inject(TABLE_3D_ENGINES);
  private readonly askGraphics = inject(TABLE_GRAPHICS);

  /** What this seat draws the table with. */
  readonly renderer = signal<TableRenderer>(chosenRenderer());
  /** Whether a canvas was asked for in a browser that can make neither WebGPU nor WebGL2. */
  readonly unavailable = signal(false);
  /** The interface the canvas draws through, once it draws. */
  readonly backend = signal<Table3dBackend | null>(null);
  /**
   * Goes up each time a canvas is to be made afresh, after the graphics card let the old one's
   * drawing go: a canvas that lost its drawing cannot be drawn on again.
   */
  readonly canvasGeneration = signal(0);
  private restarts = 0;

  /**
   * The board and the blocks of the table in view, with the pictures they name read from where this
   * browser keeps them. A block the fog lies over entirely is left out, so nothing of it is drawn at
   * all, and one it lies over in part is cut back to the cells the seat has reached. A block drawn as
   * a 3D model held here is drawn as the model instead of its faces. The faces the page lays the
   * table's grid over wear it as the page has drawn it.
   */
  private readonly faces = computed(() => {
    const built = this.builtFaces();
    const grids = this.faceGrids();
    if (grids.size === 0) return built;
    return {
      ...built,
      walls: built.walls.map((wall) => {
        const gridUrl = grids.get(wall.id);
        return gridUrl ? { ...wall, gridUrl } : wall;
      }),
    };
  });

  /** The pictures of the table's grid the page lays over faces of the table, by the face each goes on. */
  private readonly faceGrids = signal<ReadonlyMap<string, string>>(new Map(), {
    equal: (a, b) => a.size === b.size && [...a].every(([id, url]) => b.get(id) === url),
  });

  /**
   * The faces of the board and of the blocks this seat is shown that are not drawn as models (see
   * `TablePiecesService.isBlockShown`): a block nobody gave a picture to is drawn as glass, for a seat
   * that sees what is hidden alone. Each picture they wear is followed alone (`ImageService.urlOf`),
   * so the faces are built again as one of those comes, and not as each of the pieces' pictures does.
   */
  private readonly builtFaces = computed(() => {
    this.objectChange.collectionOf(TableBackgroundLayer.aliasName)();
    this.objectChange.collectionOf(Terrain.aliasName)();
    this.objectChange.trackMyCursor();
    const table = this.tabletop.currentTableMembers();
    for (const layer of table.backgroundLayers) this.objectChange.versionOf(layer.identifier)();
    const modelled = new Set(this.joinedWalls.modelled().map(({ terrain }) => terrain.identifier));
    const terrains = this.tabletop.terrains.filter((terrain) => {
      this.objectChange.versionOf(terrain.identifier)();
      return this.pieces.isBlockShown(terrain) && !modelled.has(terrain.identifier);
    });
    return tableWorldOf(
      table,
      (identifier) => this.images.urlOf(identifier),
      terrains,
      (terrain) => this.vision.terrainFogCover(terrain),
      this.ground.surface(),
      this.standing.surface()
    );
  });

  /**
   * The scene of the table in view: its board and blocks, and the pieces on it. A piece being moved
   * builds the pieces again and leaves the blocks as they were. For an eye standing among the pieces,
   * the piece it looks out of is left out and the ceilings over it put in. A light hung on a wall goes
   * with the wall where it is drawn low.
   */
  readonly world = computed<TableWorld>(
    () => {
      const faces = this.faces();
      const faint = this.faintFaces();
      const eye = this.eyes.scene();
      const gone = this.joinedWalls.goneLights();
      const seen = <T extends { readonly owner: string }>(parts: readonly T[]) =>
        eye || gone.size > 0 ? parts.filter(({ owner }) => owner !== eye?.without && !gone.has(owner)) : parts;
      const ceilings = [...(eye?.ceilings ?? []), ...this.eyes.overhead()];
      return {
        ...faces,
        walls: withFaint(faces.walls, faint.walls),
        caps: withFaint(ceilings.length ? [...faces.caps, ...ceilings] : faces.caps, faint.caps),
        sprites: seen(withFaint(this.pieces.sprites(), this.pieces.faintSprites())),
        coins: withFaint(this.pieces.coins(), this.pieces.faintCoins()),
        layers: this.layers(),
        floorPictures: withFaint(this.floorPictures(), this.faintFloorPictures()),
        water: this.water(),
        backdrops: this.backdrops(),
        models: seen([
          ...this.pieces.models(),
          ...this.terrainModelsSeen(),
          ...this.pieces.faintModels(),
          ...this.faintTerrainModels(),
        ]),
        solids: this.solidRanges.solids(),
        guides: [...this.solidRanges.guides(), ...this.ruler.guides(), ...this.placedRulers.guides()],
      };
    },
    { equal: sameTableWorld }
  );

  /** Whether any effect is drawn in the scene, which changes only as the first begins and the last ends. */
  private readonly drawingEffects = computed(() => this.effectFrames.frame() !== EMPTY_EFFECT_FRAME);

  /** How large the board is, which tells only as it grows or shrinks, not as anything on the table changes. */
  private readonly boardSize = computed(
    () => {
      const table = this.tabletop.currentTableFields();
      const gridSize = table.gridSize > 0 ? table.gridSize : 50;
      return { widthPx: table.width * gridSize, depthPx: table.height * gridSize, gridSize };
    },
    { equal: (a, b) => a.widthPx === b.widthPx && a.depthPx === b.depthPx && a.gridSize === b.gridSize }
  );

  /** The heights of the ground under the board, for the marks effects leave on the floor to lie over. */
  private readonly effectGround = computed(() => {
    const board = this.boardSize();
    return effectGroundOf(this.standing.surface(), board.widthPx, board.depthPx, board.gridSize);
  });

  /**
   * The blocks this seat may see that are drawn as 3D models held here in full: each stood on the
   * middle of its box, at the foot of the block, as wide as the box is wide or deep, and a block drawn
   * as a model made as a joined wall with the arms it reaches out to the walls and doors beside it with,
   * or, for a door or an arch drawn out of such a wall's parts, with the gap it fills.
   */
  private readonly terrainModels = computed<readonly TableWorldModel[]>(() => {
    const table = this.tabletop.currentTableMembers();
    const gridSize = table.gridSize;
    const ground = this.standing.surface();
    const walls = this.joinedWalls.joined();
    const joins = walls ? wallJoinsOf(walls.grid, walls.blocks) : new Map<string, WallJoinCell[]>();
    return this.joinedWalls.modelled().map((drawn) => {
      const { terrain, model, url } = drawn;
      const gap = this.joinedWalls.gapOf(drawn);
      const placed = this.terrainModelOf(terrain, model, url, gridSize, ground, joins.get(terrain.identifier));
      return gap ? { ...placed, gap } : placed;
    });
  });

  /**
   * A block drawn as a model held here in full: stood on the middle of its box, at the foot of the
   * block, as wide as the box is wide or deep, and, for one made as a joined wall, with the arms it
   * reaches out to the walls and doors beside it with.
   */
  private terrainModelOf(
    terrain: Terrain,
    model: PieceModel,
    url: string,
    gridSize: number,
    ground: GroundSurface,
    joined: WallJoinCell[] | undefined
  ): TableWorldModel {
    const box = terrainBoxOf(terrain, gridSize);
    const door = openDoorMotion(terrain, gridSize);
    const swung = doorSwungMiddle(terrain, gridSize, door);
    return {
      owner: terrain.identifier,
      kind: Terrain.aliasName,
      url,
      model,
      motions: this.pieces.motionsOf(model.identifier),
      foot: {
        x: (box.minX + box.maxX) / 2,
        y: (box.minY + box.maxY) / 2,
        z: terrain.posZ + groundLiftOfBlock(ground, gridSize, terrain),
      },
      footprintPx: Math.max(terrain.width, terrain.depth) * gridSize,
      heightPx: Math.max(0, terrain.height) * gridSize,
      boxPx: { widthPx: terrain.width * gridSize, depthPx: terrain.depth * gridSize, cellPx: gridSize },
      rotateDeg: terrain.rotate,
      rollDeg: 0,
      pivotPx: 0,
      altitudePx: terrain.altitude * gridSize,
      walking: false,
      ...(joined ? { joins: joined } : {}),
      ...(terrain.doorStyle !== DoorStyle.NONE
        ? {
            door: {
              open: door !== null,
              shiftX: swung.x,
              shiftY: swung.y,
              turnDeg: door?.turnDeg ?? 0,
              liftPx: door?.lift ?? 0,
            },
          }
        : {}),
    };
  }

  /**
   * The blocks put out of sight on the table in view that this seat draws faint where they stood (see
   * `FaintConcealedService`), those it is shown (`TablePiecesService.isBlockShown`): those drawn as a
   * model held here, each with its model and where it is fetched from, and those drawn by their faces.
   */
  private readonly faintBlocks = computed(() => {
    const faces: Terrain[] = [];
    const models: { terrain: Terrain; model: PieceModel; url: string }[] = [];
    for (const terrain of this.faint.terrains()) {
      this.objectChange.versionOf(terrain.identifier)();
      if (!this.pieces.isBlockShown(terrain)) continue;
      const model = pieceModelOf(terrain);
      const url = model ? this.pieces.modelUrlOf(model.identifier) : '';
      if (model && url) models.push({ terrain, model, url });
      else faces.push(terrain);
    }
    return { faces, models };
  });

  /** The faces of the blocks put out of sight this seat draws faint by their faces; see {@link faintBlocks}. */
  private readonly faintFaces = computed(() => {
    const { faces } = this.faintBlocks();
    const table = this.tabletop.currentTableMembers();
    if (faces.length === 0 || !table) return NO_FAINT_FACES;
    return faintFaces(
      blockFacesOn(
        table,
        faces,
        (identifier) => this.images.urlOf(identifier),
        (terrain) => this.vision.terrainFogCover(terrain),
        this.standing.surface()
      )
    );
  });

  /**
   * The models of the blocks put out of sight this seat draws faint as their models, standing alone:
   * a wall made to be joined reaches out to nothing beside it. See {@link faintBlocks}.
   */
  private readonly faintTerrainModels = computed<readonly TableWorldModel[]>(() => {
    const { models } = this.faintBlocks();
    if (models.length === 0) return [];
    const gridSize = this.tabletop.currentTableMembers().gridSize;
    const ground = this.standing.surface();
    return models.map(({ terrain, model, url }) =>
      faintModel(this.terrainModelOf(terrain, model, url, gridSize, ground, undefined))
    );
  });

  /**
   * The pictures laid on the floor that were put out of sight on the table in view, which this seat
   * draws faint where they lay (see `FaintConcealedService`): those it is shown, as the pictures laid
   * on the floor are.
   */
  private readonly faintFloorPictures = computed(
    () => {
      const shown = this.faint.floorPictures().filter((picture) => {
        this.objectChange.versionOf(picture.identifier)();
        return this.pieces.isShown(picture);
      });
      if (shown.length === 0) return [];
      const gridSize = this.tabletop.currentTableMembers().gridSize;
      return floorPicturesOf(
        shown,
        gridSize > 0 ? gridSize : 50,
        (identifier) => this.images.getEmptyOr(identifier).url,
        () => null
      ).map(faintFloorPicture);
    },
    { equal: sameEntries }
  );

  /**
   * The current read under each block drawn as a model, kept for the water it was read from by where
   * the block stood then, so a block that has not moved over water that has not changed is not read
   * again as another block opens or changes. Only the blocks drawn as models now are kept.
   */
  private readonly currentsRead = new WeakMap<
    ReadonlyMap<number, WaterCell>,
    Map<string, { at: string; current: WaterCurrent | null }>
  >();

  /**
   * The blocks drawn as models, each standing in flowing water handed the current in the cells under
   * it, which turns the parts of its model that dip into it. Worked out again as the water changes,
   * without the blocks' models being worked out again with it.
   */
  private readonly terrainModelsInWater = computed<readonly TableWorldModel[]>(() => {
    const models = this.terrainModels();
    const grid = this.waterCells.grid();
    const cells = this.waterCells.everyCell();
    if (!grid || cells.size < 1 || models.length < 1) return models;
    const currents = new Map<string, WaterCurrent>();
    const read = this.currentsRead.get(cells);
    const kept = new Map<string, { at: string; current: WaterCurrent | null }>();
    for (const { terrain } of this.joinedWalls.modelled()) {
      const at = `${terrain.location.x},${terrain.location.y},${terrain.width},${terrain.depth},${terrain.rotate}`;
      let known = read?.get(terrain.identifier);
      if (known?.at !== at) {
        const under: WaterCell[] = [];
        forEachCellUnder(grid, terrain, (index) => {
          const cell = cells.get(index);
          if (cell) under.push(cell);
        });
        known = { at, current: currentOf(under) };
      }
      kept.set(terrain.identifier, known);
      if (known.current) currents.set(terrain.identifier, known.current);
    }
    this.currentsRead.set(cells, kept);
    if (currents.size < 1) return models;
    return models.map((model) => {
      const current = currents.get(model.owner);
      return current ? { ...model, current } : model;
    });
  });

  /**
   * The blocks drawn as models, those standing in front of a piece in a hand faint while it is carried
   * (see `JoinedWallsService.seenThrough`): worked out again as those change, without the blocks' models
   * being worked out again with them.
   */
  private readonly terrainModelsSeen = computed<readonly TableWorldModel[]>(() => {
    const models = this.terrainModelsInWater();
    const through = this.joinedWalls.seenThrough();
    if (through.size < 1) return models;
    return models.map((model) =>
      through.has(model.owner) ? { ...model, opacity: (model.opacity ?? 1) * SEEN_PAST_OPACITY } : model
    );
  });

  /**
   * Where the spouts of the models drawn on the table stand, the mouths water pours from, as the
   * engine last told of them once it had read the models and placed them.
   */
  private readonly spouts = signal<readonly WaterSpout[]>([], {
    equal: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  });

  /**
   * The water on the table in view, as this seat sees it, with the floor of a map the weather puts
   * under water and the water falling over its edges and from the spouts, moving where things may move.
   */
  private readonly water = computed(() => {
    const grid = this.waterCells.grid();
    const cells = this.waterCells.cells();
    const weather = this.ambience.weather();
    const underwater = weather?.kind === 'underwater' ? weather : null;
    const moving = this.motion.enabled();
    const columns = this.spoutColumns();
    if (!grid || (cells.size < 1 && columns.length < 1)) return tableWaterOf(grid, cells, [], [], moving, underwater);
    return tableWaterOf(
      grid,
      cells,
      waterSidesOf(grid, cells, this.waterCells.groundAt),
      waterShoreOf(grid, cells, this.waterCells.bankGroundOf, this.waterCells.bankAt),
      moving,
      underwater,
      { falls: waterFallsOf(grid, cells), columns }
    );
  });

  /**
   * The water pouring from the spouts, down to what it lands on. What it lands on is read from the
   * blocks over each point, which follows every block of the table; worked out apart and told on only
   * where a column changes, a block moved anywhere else leaves the rest of the water as it was drawn.
   */
  private readonly spoutColumns = computed<readonly WaterColumn[]>(
    () => {
      const grid = this.waterCells.grid();
      const spouts = this.spouts();
      if (!grid || spouts.length < 1) return [];
      const cells = this.waterCells.cells();
      return waterColumnsOf(grid, cells, spouts, (x, y, belowPx) => this.pieces.landingPxAt(x, y, belowPx));
    },
    { equal: sameEntries }
  );

  /** The looks laid over parts of the table in view that this seat sees, where each is or is being dragged to. Water is drawn as water. */
  private readonly areas = computed<readonly Table3dArea[]>(
    () => {
      this.transient.version();
      const cellPx = this.boardSize().gridSize;
      return this.ambiences
        .shown()
        .filter((look) => look.kind !== 'water')
        .map((look) => {
          const at = this.transient.placementOf(look.identifier) ?? look.location;
          return {
            identifier: look.identifier,
            kind: look.kind,
            colour: look.ambienceColor.trim() || null,
            density: look.density,
            left: at.x,
            top: at.y,
            width: Math.max(look.width, 1) * cellPx,
            height: Math.max(look.height, 1) * cellPx,
            seed: look.phaseOffset,
          };
        });
    },
    { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) }
  );

  /**
   * The weather over the table in view, up to its walls or ten cells, whichever is higher, holding
   * still where nothing may move.
   */
  private readonly weather = computed<Table3dWeather | null>(
    () => {
      const weather = this.ambience.weather();
      if (!weather) return null;
      const table = this.tabletop.currentTableFields();
      return {
        kind: weather.kind,
        density: weather.density,
        ground: weather.ground,
        wind: weather.wind,
        tint: tintOf(weather),
        ceilingPx: Math.max(table.wallHeight, WEATHER_CEILING_CELLS) * table.gridSize,
        still: !this.motion.enabled(),
      };
    },
    { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) }
  );

  /** The pictures the table in view lays under and over its board, drifting where things may move. */
  private readonly layers = computed(() =>
    tableLayersOf(this.layeredTable(), (identifier) => this.images.getEmptyOr(identifier).url, this.motion.enabled())
  );

  /**
   * The pictures laid on the floor of the table in view that this seat is shown (see
   * `TablePiecesService.isShown`), back to front, each with its picture read from where this browser
   * keeps it, and one this seat is dragging where it is held. One put out of sight hangs under its
   * table no more, and is not among them.
   */
  private readonly floorPictures = computed(
    () => {
      this.transient.version();
      const { shown, gridSize } = this.shownFloorPictures();
      return floorPicturesOf(
        shown,
        gridSize,
        (identifier) => this.images.getEmptyOr(identifier).url,
        (picture) => this.transient.placementOf(picture.identifier)
      );
    },
    { equal: sameEntries }
  );

  /**
   * The pictures laid on the floor of the table in view that this seat is shown, and how large a cell
   * of the table is, read again as any of them or their pictures change; apart from where a dragged
   * one is held, which changes far more often and asks nothing of what this seat is shown.
   */
  private readonly shownFloorPictures = computed(() => {
    this.objectChange.fileVersion();
    this.objectChange.collectionOf(FloorPicture.aliasName)();
    const table = this.tabletop.currentTableMembers();
    const shown = this.tabletop.floorPictures.filter((picture) => {
      this.objectChange.versionOf(picture.identifier)();
      return this.pieces.isShown(picture);
    });
    return { shown, gridSize: table.gridSize > 0 ? table.gridSize : 50 };
  });

  /** The pictures the table in view lays behind everything, drifting where things may move. */
  private readonly backdrops = computed(() =>
    tableBackdropsOf(this.layeredTable(), (identifier) => this.images.getEmptyOr(identifier).url, this.motion.enabled())
  );

  /** The table in view, read again as its pictures, its layers or what any of them says changes. */
  private readonly layeredTable = computed(
    () => {
      this.objectChange.fileVersion();
      this.objectChange.collectionOf(TableBackgroundLayer.aliasName)();
      const table = this.tabletop.currentTableMembers();
      for (const layer of table?.backgroundLayers ?? []) this.objectChange.versionOf(layer.identifier)();
      return table;
    },
    { equal: () => false }
  );

  /** Whether the canvas is asked for but not drawing yet, which the table covers until it is. */
  readonly preparing = computed(() => this.backend() === null && !this.unavailable() && this.renderer() !== 'none');

  private frame: number | null = null;
  private canvas: HTMLCanvasElement | null = null;
  /** How to let go each canvas the table draws on now, as its handle would. */
  private readonly attached = new Set<() => void>();
  /** Where the table keeps its canvas, to put it back once a view has done with it. */
  private canvasHome: { readonly parent: Node; readonly next: Node | null } | null = null;
  private lentTo: HTMLElement | null = null;
  private diceThrows: readonly Table3dDiceThrow[] = [];
  private readonly diceWarmed = new Set<DiceMaterial>();
  private frameForMotion = false;
  /** The moment before which the frame asked for is not drawn, while only slow motion asked for it. */
  private notBefore = 0;
  private engine: Table3dEngine | null = null;
  /** The scene the engine was last told, which the table is not settled until it stands as. */
  private laidWorld: TableWorld | null = null;
  /** The page's grid, laid over the board on the canvas, or null while the page draws none. */
  private readonly grid = signal<Table3dGrid | null>(null);
  private starting: Promise<unknown> | null = null;
  /** Whether the engine is to ready what nobody has asked for yet; see {@link readyTheRest}. */
  private restWanted = false;
  /** Those waiting for the canvas to settle, each with whether it waits for the models still to come too. */
  private readonly idleWaiters: { readonly settle: () => void; readonly forModels: boolean }[] = [];
  /** What the browser can draw through, asked before the first canvas is given; a canvas made after asks again. */
  private graphicsAhead: Promise<TableGraphics> | null = null;
  /** The reading of the bundled models the table's pieces are drawn as, once the table is to be drawn at all. */
  private modelReading: EffectRef | null = null;
  /** The while the models about to come are waited for before the table is first shown, which is spent once. */
  private modelsGrace: Promise<void> | null = null;
  /** Whether what moves by itself is drawn only as the frame waited for is drawn at once. */
  private motionHeld = false;
  private sceneHeldAt: number | null = null;

  constructor() {
    if (untracked(this.renderer) !== 'none') this.loadAhead();
    this.modelFits.onRead(() => setTimeout(() => this.settleIfIdle(), 0));
    this.bundledModels.onRead(() => setTimeout(() => this.settleIfIdle(), 0));
    this.destroyRef.onDestroy(() => {
      for (const letGo of [...this.attached]) letGo();
    });
  }

  /**
   * Hands the canvas the grid the page draws on a canvas of its own, to lay over the board where
   * the page lays it, or takes it away with null.
   */
  showGrid(grid: Table3dGrid | null): void {
    this.grid.set(grid);
  }

  /**
   * Hands the canvas the pictures of the table's grid the page lays over faces of the table, as over
   * its walls and the fronts of the beams standing out from them, each by the face it goes on as the
   * scene names it.
   */
  showFaceGrids(grids: ReadonlyMap<string, string>): void {
    this.faceGrids.set(grids);
  }

  /** Draws the table the way given from now on, and remembers it in this browser. */
  choose(renderer: TableRenderer): void {
    this.renderer.set(renderer);
    writeLocal(STORAGE_KEYS.tableRenderer, renderer);
  }

  /**
   * Draws the table on a canvas until the function answered is called, which lets the canvas go, or
   * until the table itself goes. A browser that can draw it through neither interface is left alone
   * and said to be so.
   */
  attach(canvas: HTMLCanvasElement): () => void {
    let engine: Table3dEngine | null = null;
    let detached = false;
    this.canvas = canvas;
    this.canvasHome = canvas.parentNode ? { parent: canvas.parentNode, next: canvas.nextSibling } : null;
    this.placeCanvas();
    const effects: EffectRef[] = [];
    const started = this.start(canvas).then((made) => {
      if (detached) {
        made?.dispose();
        return;
      }
      engine = made;
      if (!made) return;
      this.engine = made;
      made.setDice(this.diceThrows);
      made.warmDice([...this.diceWarmed]);
      if (this.restWanted) made.readyTheRest();
      made.onNeedsFrame(() => this.drawSoon(made));
      effects.push(...this.follow(made));
      made.onLost(() => this.restart());
    });
    this.starting = started;
    void started.finally(() => {
      if (this.starting === started) this.starting = null;
      this.settleIfIdle();
    });
    const letGo = () => {
      if (detached) return;
      detached = true;
      this.attached.delete(letGo);
      if (this.canvas === canvas) {
        this.canvas = null;
        this.canvasHome = null;
      }
      for (const watching of effects) watching.destroy();
      if (this.frame !== null) cancelAnimationFrame(this.frame);
      this.frame = null;
      engine?.dispose();
      if (this.engine === engine) this.engine = null;
      this.backend.set(null);
      this.settleIfIdle();
    };
    this.attached.add(letGo);
    return letGo;
  }

  /**
   * Puts the dice of the rolls thrown on the table into the scene, each as far into its throw as
   * given, to be drawn on the next frame; an engine started later is handed them too.
   */
  showDice(throws: readonly Table3dDiceThrow[]): void {
    this.diceThrows = throws;
    const engine = this.engine;
    if (!engine) return;
    engine.setDice(throws);
    this.drawSoon(engine);
  }

  /**
   * How long, in milliseconds all told, the scene on the canvas has stood still on the screen while
   * the graphics card was readied for something new in it or a frame took long: what is handed to
   * it meanwhile is not seen to move.
   */
  heldMs(): number {
    return this.engine?.heldMs() ?? 0;
  }

  /**
   * The face of a model drawn as a copy of its own a point of the page lands on first, as the engine
   * finds it; null where it lands on none, or before the engine has started.
   */
  modelFaceAt(pageX: number, pageY: number): { owner: string; mesh: number; triangle: number } | null {
    return this.engine?.modelFaceAt(pageX, pageY) ?? null;
  }

  /** Has the shaders of the dice of these materials built ahead, now or once the engine has started. */
  warmDice(materials: readonly DiceMaterial[]): void {
    const fresh = materials.filter((material) => !this.diceWarmed.has(material));
    if (fresh.length < 1) return;
    for (const material of fresh) this.diceWarmed.add(material);
    this.engine?.warmDice(fresh);
  }

  /** Has the graphics card readied for what nobody has asked for yet, now or once the engine has started; see {@link Table3dEngine.readyTheRest}. */
  readyTheRest(): void {
    this.restWanted = true;
    this.engine?.readyTheRest();
  }

  /**
   * Lends the canvas to a view that stands an eye among the pieces and shows the table's scene in
   * place of the table, until the function answered is called and the canvas goes back to the table.
   * A canvas made afresh while it is lent is lent as well.
   */
  lend(host: HTMLElement): () => void {
    this.lentTo = host;
    this.placeCanvas();
    return () => {
      if (this.lentTo !== host) return;
      this.lentTo = null;
      this.placeCanvas();
    };
  }

  /** Puts the canvas where it is shown: in the view it is lent to, or back where the table keeps it. */
  private placeCanvas(): void {
    const canvas = this.canvas;
    if (!canvas) return;
    if (this.lentTo) {
      if (canvas.parentNode !== this.lentTo) this.lentTo.appendChild(canvas);
      return;
    }
    const home = this.canvasHome;
    if (!home || canvas.parentNode === home.parent) return;
    home.parent.insertBefore(canvas, home.next?.parentNode === home.parent ? home.next : null);
  }

  /**
   * Sends for what the first canvas will want before there is one: the engine's code, what the browser
   * can draw through and, where it can draw at all, the bundled models the pieces are drawn as. Each
   * takes a while to come and none waits on another, nor on the page being laid out meanwhile.
   */
  private loadAhead(): void {
    void this.loadEngines().catch(() => undefined);
    const graphics = this.askGraphics();
    this.graphicsAhead = graphics;
    void graphics.then((given) => {
      if (canDraw(given)) this.readBundledModels();
    });
  }

  /** Reads the bundled models the pieces on the table in view are drawn as from now on, as each comes to be wanted. */
  private readBundledModels(): void {
    if (this.modelReading || this.destroyRef.destroyed) return;
    this.modelReading = effect(
      () => {
        for (const identifier of this.pieces.missingModels()) this.bundledModels.read(identifier);
      },
      { injector: this.injector }
    );
  }

  /** Has a fresh canvas made, a few times at most, for one whose drawing the graphics card let go. */
  private restart(): void {
    this.backend.set(null);
    if (this.restarts >= RESTARTS) return;
    this.restarts++;
    this.canvasGeneration.update((generation) => generation + 1);
  }

  /** What the engine holds, counted, or null while there is no engine. */
  stats(): Table3dStats | null {
    return this.engine?.stats() ?? null;
  }

  /**
   * Holds every flickering light of the table as it is at one moment, those the scene lights itself
   * and those the page's darkness adds the glow of, or lets them flicker by the clock again given
   * null: for pictures of the table that must come out the same however long the page took to get
   * there.
   */
  holdFlicker(timeMs: number | null): void {
    this.flickerClock.hold(timeMs);
  }

  /**
   * Has the lights that throw shadows of their own chosen again from where the camera looks now, as
   * though none did yet, rather than kept on the way the camera came: for pictures of the table that
   * must come out the same however the page got there.
   */
  chooseLightsAfresh(): void {
    this.lightSlots.chooseAfresh();
  }

  /**
   * Draws at once the frame the canvas waits for to draw what it was told, with what the engine
   * holds back to draw a moment later, and answers whether it has drawn everything: nothing left to
   * draw, nothing loading, not starting, and none of the pictures the page draws the darkness with
   * still to come. What moves by itself is drawn too, at the moment the clock stands at, but not
   * waited for: a frame asked for only for it, and every time while motion is held. For a page whose
   * clock is held, where no frame comes until the clock is moved on, so what moves is drawn as it
   * stands at that moment however late the rest arrived.
   */
  drawDueNow(): boolean {
    const engine = this.engine;
    if (engine?.isLoading()) {
      engine.stopHoldingBack();
      this.drawSoon(engine);
    }
    if (engine && (this.frame !== null || this.motionHeld)) {
      if (this.frame !== null) cancelAnimationFrame(this.frame);
      this.drawFrame(engine, performance.now());
    }
    return this.isSettled() && this.tableVeil.loadingPictures() === 0;
  }

  /**
   * Has every scene ready the graphics card for a new kind of thing before drawing it, as it does unless
   * told otherwise, or build it on the frame that draws it: for a page whose clock is held, which holds
   * the readying up with it. The table and the small stages of the previews alike (see `readiesAhead`).
   */
  readyBeforeDrawing(on: boolean): void {
    readyAhead(on);
  }

  /**
   * Has what moves by itself, as water and a tumbling die, drawn only as the frame waited for is
   * drawn at once, or by the clock again given false: for a page whose clock is held, which would
   * otherwise draw the whole scene again for every frame the clock is run through.
   */
  holdMotion(held: boolean): void {
    this.motionHeld = held;
  }

  /**
   * Holds what moves by itself on the canvas, as water flowing and the sails of a windmill turning,
   * where it stands at one moment, in milliseconds, whenever a frame is drawn, or moves it by the
   * clock again given null: for a picture that has to come out the same however long the page took
   * to get to it.
   */
  holdSceneAt(timeMs: number | null): void {
    this.sceneHeldAt = timeMs;
  }

  /** Settles once the canvas has drawn everything it was told, or at once while it has nothing to draw. */
  whenIdle(): Promise<void> {
    return this.whenSettled(true);
  }

  /**
   * Settles once the table is fit to be shown first: everything the canvas was told drawn, and every
   * model that has come. The models still on their way are waited for only where they are likely to
   * come within {@link MODELS_GRACE_MS}, and no longer than that; past it their pieces are shown as
   * their pictures and turn into the models as those come. They are many times larger than all the
   * rest, and on a slow line the table would be kept from its reader for many times as long.
   */
  async whenFitToShow(): Promise<void> {
    await this.whenSettled(false);
    if (this.modelsToCome().length > 0 && this.bundledModels.remainingMs() <= MODELS_GRACE_MS) {
      this.modelsGrace ??= new Promise<void>((resolve) => setTimeout(resolve, MODELS_GRACE_MS));
      await Promise.race([this.whenIdle(), this.modelsGrace]);
    }
    await this.whenSettled(false);
  }

  /** Settles once the canvas has drawn everything it was told, the models still to come included or left out. */
  private whenSettled(forModels: boolean): Promise<void> {
    return new Promise((settle) => {
      this.idleWaiters.push({ settle, forModels });
      this.settleIfIdle();
    });
  }

  /** Settles once the graphics card has drawn every frame handed to it, or at once while there is no canvas; see {@link Table3dEngine.whenDrawn}. */
  whenDrawn(): Promise<void> {
    return this.engine?.whenDrawn() ?? Promise.resolve();
  }

  private async start(canvas: HTMLCanvasElement): Promise<Table3dEngine | null> {
    if (untracked(this.renderer) === 'none') return null;
    const asked = this.graphicsAhead ?? this.askGraphics();
    this.graphicsAhead = null;
    const graphics = await asked;
    this.quality.knowGraphicsCard(graphics.hardware === true);
    if (!canDraw(graphics)) {
      this.unavailable.set(true);
      return null;
    }
    this.readBundledModels();
    this.unavailable.set(false);
    const forceWebGL = untracked(this.renderer) === 'three-webgl2' || !graphics.webgpu;
    const engine =
      (await this.makeEngine(canvas, forceWebGL)) ??
      (!forceWebGL && graphics.webgl2 ? await this.makeEngine(canvas, true) : null);
    if (!engine) {
      this.unavailable.set(true);
      return null;
    }
    this.backend.set(engine.backend);
    return engine;
  }

  /**
   * Makes the engine for a canvas, through WebGL2 alone where asked, or answers null where it cannot be
   * made: a graphics card that offered an interface can still refuse it once asked, and the engine's
   * own code can fail to come.
   */
  private async makeEngine(canvas: HTMLCanvasElement, forceWebGL: boolean): Promise<Table3dEngine | null> {
    try {
      const engines = await this.loadEngines();
      return await engines.createTable3dEngine(canvas, { forceWebGL });
    } catch {
      return null;
    }
  }

  /** Tells the engine the scene and the camera whenever either changes. */
  private follow(engine: Table3dEngine): EffectRef[] {
    let size = '';
    const { injector } = this;
    // One effect for each thing the engine is told, drawn again once it is told.
    const told = (tell: () => void): EffectRef =>
      effect(
        () => {
          tell();
          this.drawSoon(engine);
        },
        { injector }
      );
    engine.onSpouts((spouts) => queueMicrotask(() => this.spouts.set(spouts)));
    return [
      told(() => {
        const world = this.world();
        engine.setWorld(world);
        this.laidWorld = world;
      }),
      told(() => engine.setGrid(this.eyes.scene() ? null : this.grid())),
      told(() => engine.setFloorCanvases(this.floorCanvases.all())),
      told(() => engine.setVeil(this.tableVeil.veil())),
      told(() => engine.setLightMap(this.tableVeil.lightMap())),
      told(() => engine.setQuality(this.quality.plan())),
      effect(
        (onCleanup) => {
          const lights = this.lightSlots.lights();
          engine.setShadowLights(lights);
          this.drawSoon(engine);
          if (!lights.some((light) => flickers(light.animation))) return;
          const timer = setInterval(() => {
            if (untracked(this.cover.covered)) return;
            engine.flicker(this.flickerClock.now());
            this.drawSoon(engine);
          }, FLICKER_INTERVAL_MS);
          onCleanup(() => clearInterval(timer));
        },
        { injector }
      ),
      told(() => {
        this.flickerClock.held();
        engine.flicker(untracked(() => this.flickerClock.now()));
      }),
      told(() => engine.setGlow(this.tableVeil.glow())),
      told(() => engine.setEffectLights(this.effectLights.lights())),
      told(() => engine.setEffects(this.effectFrames.frame())),
      effect(
        () => {
          // Read only while an effect is drawn, as the heights are read over the whole board, which
          // shaping the ground with the brush would have done at every dab; and handed over once as
          // effects begin to be drawn, not with every frame of them.
          if (!this.drawingEffects()) return;
          engine.setEffectGround(this.effectGround());
        },
        { injector }
      ),
      told(() => engine.setLowWalls(this.joinedWalls.low())),
      told(() => engine.setFogAir(this.tableVeil.fogAir(), this.motion.enabled())),
      told(() => {
        const walls = this.spellWalls.all();
        const cellPx = walls.length > 0 ? this.tabletop.currentTable.gridSize : 0;
        engine.setSpellWalls(walls, cellPx, this.motion.enabled());
      }),
      told(() => engine.setModelMotion(this.motion.enabled())),
      told(() => engine.setWeather(this.weather())),
      told(() => engine.setAreas(this.areas(), this.motion.enabled())),
      told(() => engine.setSkyLight(this.skyLight())),
      told(() => engine.setSky(this.sky())),
      told(() => this.cover.covered()),
      effect(
        () => {
          this.camera.version();
          this.eyes.eye();
          const camera = untracked(() => this.cameraNow());
          if (!camera) return;
          const shown = `${camera.width}x${camera.height}x${devicePixelRatio}`;
          if (shown !== size) {
            size = shown;
            engine.resize(camera.width, camera.height, devicePixelRatio);
          }
          engine.setCamera(camera);
          this.drawSoon(engine);
        },
        { injector }
      ),
    ];
  }

  private cameraNow(): Table3dCamera | null {
    const standing = this.eyes.eye();
    if (standing) return standing.camera;
    const view = this.camera.view;
    const layout = this.camera.layout;
    if (!view || !layout) return null;
    const eye = tableEyeMatrix(view, layout);
    return {
      eye: matrixColumns(eye),
      axes: eyeAxesOf(eye),
      orthographic: view.orthographic,
      width: layout.width,
      height: layout.height,
      ...(view.perspectivePx ? { focalPx: view.perspectivePx, nearPx: FOLLOWING_NEAR_PX } : {}),
    };
  }

  /**
   * Draws on the next frame whatever changed, and goes on drawing frame after frame while anything
   * moves by itself. A frame asked for only because something moves by itself is not waited for:
   * the table is idle once all it was told is drawn.
   */
  private drawSoon(engine: Table3dEngine, forMotion = false, notBefore = 0): void {
    if (!forMotion) {
      this.frameForMotion = false;
      this.notBefore = 0;
    }
    if (this.frame !== null) return;
    this.frameForMotion = forMotion;
    this.notBefore = notBefore;
    this.frame = requestAnimationFrame((time) => this.onFrame(engine, time));
  }

  /**
   * Draws on a frame, or waits for a later one where only slow motion asked for it and its moment is not
   * come, or where the graphics card is still at work on the frames before it. Handed more than it keeps up
   * with, a slow card shows what is done on the table later and later; one that keeps up is never waited for.
   */
  private onFrame(engine: Table3dEngine, time: number): void {
    const isBehind = !this.motionHeld && engine.framesInHand() >= FRAMES_IN_HAND;
    if (isBehind || time < this.notBefore - FRAME_SLACK_MS) {
      this.frame = requestAnimationFrame((later) => this.onFrame(engine, later));
      return;
    }
    this.drawFrame(engine, time);
  }

  /**
   * Draws a frame, and asks for the next where anything moves by itself: at once for what moves fast,
   * and a while on where all that moves drifts slowly, as water does, so a table with nothing else
   * moving on it is drawn thirty times a second rather than as often as the screen shows. Nothing
   * is asked for while something lies over the table, and once nothing does it goes on from there.
   */
  private drawFrame(engine: Table3dEngine, time: number): void {
    this.frame = null;
    const moving = engine.advance(this.sceneHeldAt ?? time);
    engine.renderIfChanged();
    if (moving !== false && !this.motionHeld && !untracked(this.cover.covered)) {
      this.drawSoon(engine, true, moving === 'slowly' ? time + SLOW_MOTION_FRAME_MS : moving === true ? 0 : moving);
    }
    this.settleIfIdle();
  }

  private settleIfIdle(): void {
    if (this.idleWaiters.length === 0 || this.drawingWith().length > 0) return;
    const coming = this.modelsToCome().length > 0;
    const kept = coming ? this.idleWaiters.filter(({ forModels }) => forModels) : [];
    const settled = this.idleWaiters.filter((waiter) => !kept.includes(waiter));
    this.idleWaiters.splice(0, this.idleWaiters.length, ...kept);
    for (const { settle } of settled) settle();
  }

  /**
   * What a frame drawn at once, as {@link drawDueNow} draws one, still waits for before it shows all the
   * canvas was told, each by what it is, none once it shows it all: what keeps the canvas from being
   * idle, and the pictures the page draws the darkness with still to come.
   */
  busyWith(): string[] {
    const busy = this.settlingWith();
    const veil = this.tableVeil.loadingPictures();
    if (veil > 0) busy.push(`${veil} pictures of the darkness to come`);
    return busy;
  }

  /** Whether the canvas has drawn everything it was told, but for what moves by itself; see {@link settlingWith}. */
  private isSettled(): boolean {
    return this.settlingWith().length === 0;
  }

  /**
   * What keeps the canvas from having drawn everything it was told, but for what moves by itself: a
   * frame left to draw, something loading, starting, a model's file still being read, a model bundled
   * with the app that a piece is drawn as still to come from beside the page, or the engine not told
   * the scene as it now stands, so a model read to be a joined wall has not been laid joined yet.
   */
  private settlingWith(): string[] {
    const coming = this.modelsToCome();
    return [...this.drawingWith(), ...(coming.length > 0 ? [`bundled models to come: ${coming.join(', ')}`] : [])];
  }

  /** The models bundled with the app that pieces are drawn as and that are still to come, none before the engine is there to draw them. */
  private modelsToCome(): string[] {
    if (this.engine === null) return [];
    return untracked(() => this.pieces.missingModels()).filter((model) => this.bundledModels.isComing(model));
  }

  /** The part of {@link settlingWith} the canvas has at hand: all of it but the bundled models still to come. */
  private drawingWith(): string[] {
    const busy: string[] = [];
    if (this.frame !== null && !this.frameForMotion) busy.push('a frame to draw');
    if (this.starting !== null) busy.push('starting');
    if (this.engine?.isLoading()) busy.push('the engine loading, or holding something back');
    if (this.modelFits.isReading) busy.push("models' files being read");
    if (this.engine === null) return busy;
    if (untracked(() => this.world()) !== this.laidWorld) busy.push('the scene not laid yet');
    return busy;
  }
}

/** The colour of the weather's own kind, and the one chosen in its place. */
function tintOf(weather: WeatherAmbience): WeatherTint {
  return { own: ambiencePalette(weather.kind).primary, chosen: weather.chosenColor };
}

/** How many frames the graphics card may have in hand: the one it draws, and one more, so that it never stands idle between them. */
const FRAMES_IN_HAND = 2;

/** How high the weather falls from over a table with lower walls or none, in cells, so that it still has a sky. */
const WEATHER_CEILING_CELLS = 10;

/** How near the camera that follows a piece about still draws, in table pixels: a few cells off it, a wall may stand close. */
const FOLLOWING_NEAR_PX = 4;

/** How opaque a block standing in front of a piece in a hand is drawn while the piece is carried, as a share of how opaque it is otherwise. */
const SEEN_PAST_OPACITY = 0.35;

/** No faces, the same every time, as a table holding no block out of sight draws faint. */
const NO_FAINT_FACES: { readonly walls: readonly TableWorldWall[]; readonly caps: readonly TableWorldCap[] } = {
  walls: [],
  caps: [],
};

/** The parts of the table with those drawn faint after them, or the parts as they are where none are. */
function withFaint<T>(parts: readonly T[], faint: readonly T[]): readonly T[] {
  return faint.length > 0 ? [...parts, ...faint] : parts;
}

/**
 * The way of drawing asked for in the address (`?renderer=`), which is then remembered, or the one
 * remembered, or else through WebGPU where it can be had. A way no longer offered, as the page's own
 * table once was, is let go of.
 */
function chosenRenderer(): TableRenderer {
  const asked = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('renderer');
  if (isRenderer(asked)) {
    writeLocal(STORAGE_KEYS.tableRenderer, asked);
    return asked;
  }
  const kept = readLocal(STORAGE_KEYS.tableRenderer);
  return isRenderer(kept) ? kept : 'three';
}

function isRenderer(value: string | null): value is TableRenderer {
  return value !== null && (RENDERERS as readonly string[]).includes(value);
}
