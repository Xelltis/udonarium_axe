import { inject, Injectable } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { BundledModelIntakeService } from '@axe/application/tabletop/bundled-model-intake.service';
import { PartySetOutService, type PartySpot } from '@axe/application/tabletop/party-set-out.service';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { GameObject } from '@axe/core/sync/game-object';
import { delay } from '@axe/core/util/delay';
import { GameCharacter } from '@axe/domain/character/game-character';
import { AmbienceKind } from '@axe/domain/effect/ambience/ambience-kind';
import { fileUntaggedImage } from '@axe/domain/media/image-tagging';
import { LIGHT_SKIN_ASSET_URLS, LightSkinId } from '@axe/domain/media/light-skins';
import {
  DUNGEON_PROP_ASSET_URLS,
  TEXTURE_ASSET_URLS,
  WALL_TEXTURE_ASSET_URLS,
  WALL_TOP_TEXTURE,
  WallTextureId,
} from '@axe/domain/media/texture-catalog';
import { DungeonPoint } from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { cellCenterOf, cellGridOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GameTable, GridType } from '@axe/domain/tabletop/game-table';
import { ensureGroundFieldOn } from '@axe/domain/tabletop/ground/ground-field';
import { groundChunksOfRaster, GroundRaster } from '@axe/domain/tabletop/ground/ground-raster';
import { DEFAULT_HAZARD_ELEMENT, hazardPresetOf } from '@axe/domain/tabletop/hazard-presets';
import { LightSource } from '@axe/domain/tabletop/light-source';
import {
  MapAmbience,
  MapBlock,
  MapBlocks,
  MapHarm,
  MapLight,
  MapLightKind,
  MapMaterial,
  MapMood,
  MapPaint,
  MapRect,
  MapSize,
  MapSlowGround,
  MapTrap,
  STEADY_LIGHTS,
} from '@axe/domain/tabletop/map-blocks';
import { blockCorner, blockOrigin, MapGrid, tableSizeFor } from '@axe/domain/tabletop/map-grid';
import { cornerShiftOf } from '@axe/domain/tabletop/move/piece-on-grid';
import { encodeTerrainPassage } from '@axe/domain/tabletop/move/terrain-passage';
import { isBundledModelName } from '@axe/domain/tabletop/placeable-models';
import { TableAmbience } from '@axe/domain/tabletop/table-ambience';
import { TableMoveCost } from '@axe/domain/tabletop/table-move-cost';
import { TableSkyKind } from '@axe/domain/tabletop/table-sky';
import { TableTrigger } from '@axe/domain/tabletop/table-trigger';
import { DoorStyle, Terrain, TerrainViewState } from '@axe/domain/tabletop/terrain';
import { trapPresetOf } from '@axe/domain/tabletop/trap-presets';
import { EYE_HEIGHT_CELLS } from '@axe/domain/tabletop/vision-scene';
import {
  applyLightPresetWith,
  type GeneratedLightMotion,
  LightAnimation,
  LightPreset,
} from '@axe/domain/tabletop/vision-types';

const TERRAIN_IMAGE_TAG = '地形';
/** What dangerous ground and traps take from, which is what most sheets call it. */
const HAZARD_RESOURCE = DEFAULT_HAZARD_ELEMENT;
/** A generated dungeon is drawn on fifty pixel squares, painted ground and terrain alike. */
export const DUNGEON_GRID_SIZE = 50;
const GRID_SIZE = DUNGEON_GRID_SIZE;
/** How thick a stair reads on the ground it is drawn on. */
const STAIR_HEIGHT = 0.05;
/** How tall, at the least, what goes up to the top of the walls from where it hangs is made, in cells. */
const LEAST_ARCH = 0.5;
/** How deep a door slab is, so it reads as a door in the passage rather than a block filling it. */
const DOOR_THICKNESS = 0.25;

const LIGHT_PRESET: Record<MapLightKind, LightPreset> = {
  sconce: LightPreset.SCONCE,
  campfire: LightPreset.CAMPFIRE,
  brazier: LightPreset.BRAZIER,
  stand: LightPreset.LANTERN,
  lantern: LightPreset.LANTERN,
  neon: LightPreset.NEON,
  streetlamp: LightPreset.LANTERN,
  fluorescent: LightPreset.NEON,
  neonpole: LightPreset.NEON,
};

/** A stand and a lantern burn alike but do not look alike, so the picture follows the kind. */
const LIGHT_SKIN: Record<MapLightKind, LightSkinId> = {
  sconce: 'light_sconce',
  campfire: 'light_campfire',
  brazier: 'light_brazier',
  stand: 'light_stand',
  lantern: 'light_lantern',
  neon: 'light_neon',
  streetlamp: 'light_streetlamp',
  fluorescent: 'light_fluorescent',
  neonpole: 'light_neon_pole',
};
const WALL_MOUNTED: readonly MapLightKind[] = ['sconce', 'lantern', 'neon', 'fluorescent'];
/** What is fixed flat to the stone, and so set back against it rather than left hanging a half cell out. */
const WALL_FIXED: readonly MapLightKind[] = ['sconce', 'neon', 'fluorescent'];

/** How far out from its wall a sconce is meant to throw the middle of its pool. */
const SCONCE_THROW_CELLS = 2;

/**
 * How far back toward its stone a bracket is set, so it hangs on the wall rather than in the air.
 *
 * The plan picks the open cell beside the stone, and left there the torch floats a half cell
 * off the wall. It is not set the whole half: a light standing inside the stone is behind it,
 * and stone stops light.
 */
const SCONCE_WALL_INSET_CELLS = 0.4;

/** Which way to set a bracket back, given the way it throws. Facings are quarter turns. */
export function wallLightInset(facing: number, cells: number): { x: number; y: number } {
  const radians = (facing * Math.PI) / 180;
  return { x: -Math.round(Math.cos(radians)) * cells, y: -Math.round(Math.sin(radians)) * cells };
}

/**
 * How far down a lamp on a wall is turned, so that its light lands in front of it.
 *
 * A sconce comes out of the preset turned a little upward, which is how a torch stands in a
 * bracket but not where it throws anything: hung high on a wall, it would light the stone above
 * itself and leave the floor to the dark. Aiming it is a right-angled triangle — the drop is how high
 * it hangs, the run is how far out the pool should sit — so the angle follows from the two
 * rather than being guessed at.
 */
export function wallLightPitch(altitudeCells: number, throwCells: number): number {
  const drop = altitudeCells + EYE_HEIGHT_CELLS;
  if (throwCells <= 0) return -90;
  return -(Math.atan2(drop, throwCells) * 180) / Math.PI;
}

/** How many terrains go in before the thread is handed back, so the panel can move its bar. */
const CHUNK_SIZE = 32;

export type DungeonMaterial = MapMaterial;

export interface DungeonBuildOptions {
  name: string;
  wall: DungeonMaterial;
  /** How tall the walls stand, in cells. The atmosphere suggests one; the panel may override it. */
  wallHeight: number;
  /** The painted ground, already in the image storage. The table wears it as its surface. */
  floorImage: string;
  /** What the master needs to run the place. The caller writes it; the table never carries it. */
  summary: string;
  /** What shape the cells are. Left out, squares. */
  gridType?: GridType;
  /**
   * Whether the table starts with the fog of war drawn over it.
   *
   * A dungeon nobody has walked yet is the one place a blank map is worth having, so the
   * generator is where it is easiest to ask for. Left out, the table starts uncovered.
   */
  fogEnabled?: boolean;
  /**
   * Who is to be stood where, once the ground exists to stand them on.
   *
   * A party walks into a dungeon together, and finding each of them wherever they were left on
   * the last table is the first chore of every session that starts on a new one. Which cells
   * those are is worked out from the layout before the building starts.
   */
  muster?: readonly MusterStand[];
  /** How high the ground of the table is raised, where the map raises it. Left out, it lies flat. */
  ground?: GroundRaster | null;
  /**
   * What the table shows past its board where the camera looks over it: the sky that turns with the
   * story's clock over open country. Left out, the table's background picture, as under a roof of rock.
   */
  skyKind?: TableSkyKind;
  /** How the lights stood on the map move. Left out or empty, each as its kind of lamp does. */
  lightMotion?: GeneratedLightMotion;
}

/** One piece and the cell of the finished map it is to be standing on. */
export interface MusterStand {
  piece: GameCharacter;
  cell: DungeonPoint;
}

export interface DungeonBuildResult {
  table: GameTable;
  terrainCount: number;
  /**
   * What the master needs to run the place, as text for the panel to show.
   *
   * It is not put on the table: a shared memo is not a child of its table, so notes left
   * on one dungeon would follow the master onto every other table in the room.
   */
  summary: string;
}

@Injectable({ providedIn: 'root' })
export class DungeonBuildService {
  private readonly imageStorage = inject(ImageStorage);
  private readonly bundledModels = inject(BundledModelIntakeService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly setOut = inject(PartySetOutService);

  /** Register a bundled picture once and hand back the identifier a terrain stores. */
  registerAsset(url: string): string {
    const existing = this.imageStorage.get(url);
    if (existing) return existing.identifier;
    const image = this.imageStorage.add(url);
    fileUntaggedImage(image.identifier, TERRAIN_IMAGE_TAG);
    return image.identifier;
  }

  /**
   * The image identifier a wall material stands for.
   *
   * A picture from the image library is used as it is; a bundled texture is registered on first
   * use. An id `urls` does not know answers empty.
   */
  resolveMaterial(material: DungeonMaterial, urls: Record<string, string>): string {
    if (material.kind === 'library') return material.identifier;
    const url = urls[material.id];
    return url ? this.registerAsset(url) : '';
  }

  /**
   * Builds a new table from generated blocks: the terrain, the ground effects, the lights, and the
   * party stood on the cells it was given.
   *
   * Terrain goes in a few dozen blocks at a time, handing the thread back between batches so
   * `onProgress` can move a bar. The table is made but not switched to. A map is taken away with its
   * table, not as a hand's doing is taken back.
   */
  async build(
    size: MapSize,
    mood: MapMood,
    blocks: MapBlocks,
    options: DungeonBuildOptions,
    onProgress?: (done: number, total: number) => void
  ): Promise<DungeonBuildResult> {
    const wallSide = this.resolveMaterial(options.wall, WALL_TEXTURE_ASSET_URLS);
    const wallTop =
      options.wall.kind === 'texture'
        ? this.registerAsset(TEXTURE_ASSET_URLS[WALL_TOP_TEXTURE[options.wall.id as WallTextureId]] ?? '')
        : wallSide;

    const grid: MapGrid = { type: options.gridType ?? GridType.SQUARE, sizePx: GRID_SIZE };
    const table = GameObject.unwatched(() => {
      const made = this.createTable(size, mood, options, grid);
      if (options.ground) this.raiseGround(made, options.ground);
      return made;
    });

    const models = await this.bundledModels.identifiersOf(
      blocks.blocks.flatMap((block) => (block.model && isBundledModelName(block.model) ? [block.model] : []))
    );
    let done = 0;
    for (const block of blocks.blocks) {
      GameObject.unwatched(() => {
        const terrain = this.createTerrain(block, { wallSide, wallTop }, options.wallHeight, grid);
        table.appendChild(terrain);
        const model = block.model ? models.get(block.model) : '';
        if (model) terrain.modelIdentifier = model;
        if (block.modelTurn) terrain.modelTurn = String(block.modelTurn);
        if (block.look) terrain.wallLook = block.look;
      });
      done++;
      if (done % CHUNK_SIZE === 0) {
        onProgress?.(done, blocks.blocks.length);
        await delay();
      }
    }
    onProgress?.(blocks.blocks.length, blocks.blocks.length);

    GameObject.unwatched(() => {
      this.layAmbiences(table, blocks.ambiences, grid);
      this.layHazards(table, blocks.paint);
      this.laySlowGround(table, blocks.slows ?? []);
      this.layHarms(table, blocks.harms ?? []);
      this.setTraps(table, blocks.traps);
      this.standLights(table, blocks.lights, options.wallHeight, grid, options.lightMotion ?? '');
      this.musterParty(table, options.muster ?? []);
    });

    return { table, terrainCount: blocks.blocks.length, summary: options.summary };
  }

  private createTable(size: MapSize, mood: MapMood, options: DungeonBuildOptions, grid: MapGrid): GameTable {
    const table = new GameTable();
    const room = tableSizeFor(size, grid);
    table.name = options.name;
    table.width = room.width;
    table.height = room.height;
    table.gridSize = GRID_SIZE;
    table.gridType = options.gridType ?? GridType.SQUARE;
    table.gridShow = mood.gridShow;
    table.imageIdentifier = options.floorImage;
    table.backgroundImageIdentifier = '';
    table.darknessEnabled = mood.darkness > 0;
    if (mood.darkness > 0) table.darknessLevel = mood.darkness;
    table.ambientColor = mood.ambientColor;
    table.weatherKind = mood.weatherKind;
    table.weatherDensity = mood.weatherDensity;
    table.fogEnabled = options.fogEnabled ?? false;
    table.skyKind = options.skyKind ?? '';
    table.initialize();
    return table;
  }

  /** Raises the ground of the table as the map raises it, keeping only the chunks it raises. */
  private raiseGround(table: GameTable, raster: GroundRaster): void {
    const chunks = groundChunksOfRaster(raster);
    if (chunks.length < 1) return;
    const field = ensureGroundFieldOn(table);
    for (const chunk of chunks) field.writeChunk(chunk);
  }

  /**
   * Stands the party on the ground it was given, on the table and on the floor of it.
   *
   * Wherever a piece was before this — another table, a board, somebody's hand — it is on the
   * dungeon floor once the party has walked in, since that is what walking in means. A member walks
   * in whole, as the party gathered on a table does (see `PartySetOutService`): set down as the mount
   * it rides or the body it is a part of, on the ground given the first member set down as it, with
   * its parts, those riding it and those it holds stood on it by the dungeon's cells, as the table is
   * not yet looked at.
   */
  private musterParty(table: GameTable, party: readonly MusterStand[]): void {
    if (party.length < 1) return;
    const grid = cellGridOf(table.width, table.height, GRID_SIZE, table.gridType);
    const chains = this.setOut.chainsOf(party.map((stand) => stand.piece));
    const spots: PartySpot[] = [];
    for (const { piece, cell } of party) {
      const chain = chains.get(piece) ?? [piece];
      const carrier = chain[chain.length - 1];
      if (spots.some((spot) => spot.carrier === carrier)) continue;
      const centre = cellCenterOf(grid, cellIndexOf(grid, cell.x, cell.y));
      const corner = cornerShiftOf(carrier, GRID_SIZE);
      spots.push({ carrier, x: centre.x - corner, y: centre.y - corner });
    }
    this.setOut.setOut(spots, chains, GRID_SIZE);
  }

  private createTerrain(
    block: MapBlock,
    images: { wallSide: string; wallTop: string },
    wallHeight: number,
    grid: MapGrid
  ): Terrain {
    const { rect } = block;
    const name = this.terrainName(block);
    const terrain = this.terrainFor(block, images, name, wallHeight);

    terrain.isTiledTexture = true;
    terrain.isLocked = true;
    terrain.blocksSight = block.blocksSight;
    terrain.blocksLight = block.blocksSight;
    terrain.blocksClimb = block.blocksClimb === true;
    if (block.passage) terrain.passage = encodeTerrainPassage(block.passage);

    // A door slab is thinner than its cell, so it is set in the middle of the way it bars.
    const inset = ((1 - DOOR_THICKNESS) / 2) * GRID_SIZE;
    let offsetX = block.kind === 'door' && block.across === 'x' ? inset : 0;
    let offsetY = block.kind === 'door' && block.across === 'y' ? inset : 0;
    // A piece narrower than the ground it stands on is put in the middle of it, not the corner.
    if (block.footprint) {
      offsetX = ((rect.w - block.footprint.w) / 2) * GRID_SIZE;
      offsetY = ((rect.h - block.footprint.d) / 2) * GRID_SIZE;
    }

    // Writing the whole location goes through setAttribute, which syncs; touching location.x does not.
    const at = blockCorner(block, grid);
    terrain.location = { name: 'table', x: at.x + offsetX, y: at.y + offsetY };
    terrain.posZ = 0;
    return terrain;
  }

  private terrainFor(
    block: MapBlock,
    images: { wallSide: string; wallTop: string },
    name: string,
    wallHeight: number
  ): Terrain {
    const { rect } = block;
    switch (block.kind) {
      case 'wall': {
        const width = block.footprint?.w ?? rect.w;
        const depth = block.footprint?.d ?? rect.h;
        const height = block.height ?? wallHeight * (block.wallShare ?? 1);
        const terrain = Terrain.create(name, width, depth, height, images.wallSide, images.wallTop);
        terrain.mode = TerrainViewState.ALL;
        return terrain;
      }
      case 'door': {
        const door = block.disguised
          ? images.wallSide
          : this.registerAsset(DUNGEON_PROP_ASSET_URLS[block.prop ?? 'door_wood']);
        const acrossX = block.across === 'x';
        const width = acrossX ? DOOR_THICKNESS : rect.w;
        const depth = acrossX ? rect.h : DOOR_THICKNESS;
        const terrain = Terrain.create(
          name,
          width,
          depth,
          block.height ?? wallHeight,
          door,
          block.disguised ? images.wallTop : door
        );
        terrain.mode = TerrainViewState.ALL;
        terrain.doorStyle = block.doorStyle ?? DoorStyle.SWING;
        if (block.doorMirrored) terrain.doorMirrored = true;
        if (block.locked) terrain.isDoorLocked = true;
        return terrain;
      }
      case 'prop': {
        // A prop is not made of the walls of a place, so its pictures come from either shelf:
        // a canopy wears the same leaves on its flanks as it does on its crown.
        const shelves = { ...WALL_TEXTURE_ASSET_URLS, ...TEXTURE_ASSET_URLS };
        const side = block.skin ? this.resolveMaterial(block.skin.side, shelves) : images.wallSide;
        const top = block.skin ? this.resolveMaterial(block.skin.top, shelves) : images.wallTop;
        const width = block.footprint?.w ?? rect.w;
        const depth = block.footprint?.d ?? rect.h;
        const height = block.upToWalls ? Math.max(LEAST_ARCH, wallHeight - (block.altitude ?? 0)) : (block.height ?? 1);
        const terrain = Terrain.create(name, width, depth, height, side, top);
        terrain.mode = block.floorOnly ? TerrainViewState.FLOOR : TerrainViewState.ALL;
        if (block.altitude) terrain.altitude = block.altitude;
        if (block.rotate) terrain.rotate = block.rotate;
        return terrain;
      }
      default: {
        const image = this.registerAsset(DUNGEON_PROP_ASSET_URLS[block.prop ?? 'stair_up']);
        const terrain = Terrain.create(name, rect.w, rect.h, block.height ?? STAIR_HEIGHT, image, image);
        terrain.mode = TerrainViewState.FLOOR;
        terrain.slopeSides = [block.slopeTo ?? (block.kind === 'stairUp' ? 'n' : 's')];
        terrain.isDropShadow = false;
        return terrain;
      }
    }
  }

  private terrainName(block: MapBlock): string {
    if (block.name) return block.name;
    if (block.thing) return this.t(`feature.tabletop.dungeonGenerator.piece.${block.thing}`);
    switch (block.kind) {
      case 'wall':
        return this.t('feature.tabletop.dungeonGenerator.piece.wall');
      case 'door':
        if (block.disguised) return this.t('feature.tabletop.dungeonGenerator.piece.hiddenDoor');
        return block.locked
          ? this.t('feature.tabletop.dungeonGenerator.piece.doorLocked')
          : this.t('feature.tabletop.dungeonGenerator.piece.door');
      case 'stairUp':
        return this.t('feature.tabletop.dungeonGenerator.piece.entrance');
      default:
        return this.t('feature.tabletop.dungeonGenerator.piece.exit');
    }
  }

  /** What hangs in the air over a patch of ground, as a child of the table it hangs over. */
  private layAmbiences(table: GameTable, ambiences: readonly MapAmbience[], grid: MapGrid): void {
    for (const patch of ambiences) {
      const ambience = TableAmbience.create(
        this.t(`feature.ambience.kind.${patch.kind}`),
        patch.kind as AmbienceKind,
        patch.rect.w,
        patch.rect.h
      );
      ambience.ambienceDensity = patch.density;
      if (patch.color) ambience.ambienceColor = patch.color;
      if (patch.water) {
        ambience.surfaceHeight = patch.water.surface;
        ambience.ambienceColor = patch.water.color;
        ambience.turbidity = patch.water.turbidity;
        ambience.dirtiness = patch.water.dirt;
        ambience.floatingLeaves = patch.water.leaves;
        ambience.iceCover = patch.water.ice;
        ambience.flowSpeed = patch.water.flowSpeed ?? 0;
        ambience.flowDirection = patch.water.flowDirection ?? 0;
      }
      ambience.isLock = true;
      const at = blockOrigin(patch.rect, grid);
      ambience.location = { name: 'table', x: at.x, y: at.y };
      ambience.posZ = 0;
      table.appendChild(ambience);
      ambience.update();
    }
  }

  /** Ground slow to cross and nothing worse, as a field of wheat: dear to walk, which the table shows. */
  private laySlowGround(table: GameTable, slows: readonly MapSlowGround[]): void {
    for (const patch of slows) {
      const dear = new TableMoveCost();
      dear.col = patch.rect.x;
      dear.row = patch.rect.y;
      dear.width = patch.rect.w;
      dear.height = patch.rect.h;
      dear.extraCost = patch.extraCost;
      dear.color = patch.color;
      dear.initialize();
      table.appendChild(dear);
    }
  }

  /**
   * What a patch of dangerous ground costs to cross and does to whoever crosses it.
   *
   * The look of it is laid with the rest of the ambiences and the picture of it is painted
   * into the floor; what is left is the going and the harm, which is what tells a pool of
   * lava from a red patch of floor.
   */
  private layHazards(table: GameTable, paint: readonly MapPaint[]): void {
    for (const patch of paint) {
      if (patch.kind !== 'hazard' || !patch.hazard) continue;
      const preset = hazardPresetOf(patch.hazard);
      const name = this.t(`feature.ambience.kind.${preset.ambience}`);
      if (preset.extraCost > 0) {
        const dear = new TableMoveCost();
        dear.col = patch.rect.x;
        dear.row = patch.rect.y;
        dear.width = patch.rect.w;
        dear.height = patch.rect.h;
        dear.extraCost = preset.extraCost;
        dear.color = preset.color;
        dear.initialize();
        table.appendChild(dear);
      }
      if (preset.amount.length < 1 && preset.ailment.length < 1) continue;
      this.layOpenHarm(table, patch.rect, name, preset);
    }
  }

  /**
   * Lays ground that hurts whoever is caught in it, in the open. Nobody is meant to be surprised by a
   * lake of lava or by foul water: the room can see the ground it is laid on, which is the whole of
   * what makes it a hazard rather than a trap.
   */
  private layOpenHarm(
    table: GameTable,
    rect: MapRect,
    name: string,
    harm: {
      readonly moment: TableTrigger['moment'];
      readonly amount: string;
      readonly ailment: string;
      readonly color: string;
    }
  ): void {
    const laid = new TableTrigger();
    laid.name = name;
    laid.col = rect.x;
    laid.row = rect.y;
    laid.width = rect.w;
    laid.height = rect.h;
    laid.moment = harm.moment;
    laid.element = harm.amount.length > 0 ? HAZARD_RESOURCE : '';
    laid.amount = harm.amount;
    laid.ailment = harm.ailment;
    laid.color = harm.color;
    laid.open = true;
    laid.initialize();
    table.appendChild(laid);
  }

  /**
   * Ground that hurts whoever is caught in it and does nothing else, as the foul water of a sewer: its
   * look and its going are laid with the rest, so this is the harm, in the open where the room can see it.
   */
  private layHarms(table: GameTable, harms: readonly MapHarm[]): void {
    for (const patch of harms) {
      this.layOpenHarm(table, patch.rect, this.t(`feature.tabletop.dungeonGenerator.piece.${patch.thing}`), patch);
    }
  }

  /**
   * The traps, as ground that goes off, painted where only the master can see it.
   *
   * A trap the room could see would be no trap at all, so it goes down closed; the ones that
   * give themselves away do that by going off rather than by being drawn.
   */
  private setTraps(table: GameTable, traps: readonly MapTrap[]): void {
    for (const trap of traps) {
      const preset = trapPresetOf(trap.kind);
      const sprung = new TableTrigger();
      sprung.name = this.t(`feature.tabletop.dungeonGenerator.trap.${trap.kind}`);
      sprung.col = trap.x;
      sprung.row = trap.y;
      sprung.moment = preset.moment;
      sprung.repeat = preset.repeat;
      sprung.once = preset.repeat === 'once';
      sprung.element = preset.amount.length > 0 ? HAZARD_RESOURCE : '';
      sprung.amount = preset.amount;
      sprung.ailment = preset.ailment;
      sprung.silent = preset.silent;
      sprung.reveals = preset.reveals;
      sprung.color = preset.color;
      if (preset.asksRoll) sprung.check = this.t('feature.tabletop.dungeonGenerator.trap.roll');
      sprung.initialize();
      table.appendChild(sprung);
    }
  }

  /**
   * A light of its own for each spot, a child of the table so the table takes it away again, moving
   * as its kind of lamp does or as the motion asked for.
   */
  private standLights(
    table: GameTable,
    lights: readonly MapLight[],
    wallHeight: number,
    grid: MapGrid,
    motion: GeneratedLightMotion
  ): void {
    for (const light of lights) {
      const source = LightSource.create(this.t(`feature.light.skin.${LIGHT_SKIN[light.kind]}`));
      const moves = motion || (STEADY_LIGHTS.includes(light.kind) ? LightAnimation.NONE : '');
      applyLightPresetWith(source, LIGHT_PRESET[light.kind], {
        ...(moves ? { animation: moves } : {}),
        ...(light.color ? { color: light.color } : {}),
      });
      source.lightEnabled = true;
      source.lightDirection = light.kind === 'sconce' ? light.facing : 0;
      source.isLock = true;
      const element = source.imageDataElement?.getFirstElementByName('imageIdentifier');
      if (element) element.value = this.registerAsset(LIGHT_SKIN_ASSET_URLS[LIGHT_SKIN[light.kind]]);
      const at = blockOrigin({ x: light.x, y: light.y, w: 1, h: 1 }, grid);
      const back = WALL_FIXED.includes(light.kind)
        ? wallLightInset(light.facing, SCONCE_WALL_INSET_CELLS)
        : { x: 0, y: 0 };
      source.location = { name: 'table', x: at.x + back.x * GRID_SIZE, y: at.y + back.y * GRID_SIZE };
      source.posZ = 0;
      source.altitude = WALL_MOUNTED.includes(light.kind) ? Math.max(0, wallHeight - 1) : 0;
      if (light.kind === 'sconce') source.lightPitch = wallLightPitch(source.altitude, SCONCE_THROW_CELLS);
      table.appendChild(source);
      source.update();
    }
  }
}
