import { inject, Injectable } from '@angular/core';
import { AssetRemovalService } from '@axe/application/file/asset-removal.service';
import { SCENE_IMAGE_EXPORTER } from '@axe/application/file/scene-image-exporter';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PartyService } from '@axe/application/party/party.service';
import { DUNGEON_GRID_SIZE, DungeonBuildService } from '@axe/application/tabletop/dungeon-build.service';
import { GameTableService } from '@axe/application/tabletop/game-table.service';
import { describeBattlefield } from '@axe/application/tabletop/map-generation/battlefield-notes';
import { describeDungeon } from '@axe/application/tabletop/map-generation/dungeon-notes';
import { describeField } from '@axe/application/tabletop/map-generation/field-notes';
import { buildGroundScene } from '@axe/application/tabletop/map-generation/ground-scene';
import {
  type BattlefieldMap,
  type DungeonPlan,
  mapFloorOf,
  type MapPlan,
  mapPlanOf,
  type MapSettings,
  mapWallHeightOf,
  mapWallOf,
} from '@axe/application/tabletop/map-generation/map-settings';
import { emitSelectGameTable } from '@axe/core/event/domain-events';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { GameObject } from '@axe/core/sync/game-object';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { drawnOut, seenOver, thingsOfMap } from '@axe/domain/map-editor/flat-map';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import {
  DUNGEON_PROP_ASSET_URLS,
  TEXTURE_ASSET_URLS,
  WALL_TEXTURE_ASSET_URLS,
} from '@axe/domain/media/texture-catalog';
import { battlefieldCompositionOf } from '@axe/domain/tabletop/battlefield/battlefield-request';
import type { DungeonPoint } from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { musterCells } from '@axe/domain/tabletop/dungeon/entrance-muster';
import type { FieldPlan } from '@axe/domain/tabletop/field/field-generator';
import type { GameTable } from '@axe/domain/tabletop/game-table';
import type { MapMaterial } from '@axe/domain/tabletop/map-blocks';
import { MAP_MAX_TERRAINS } from '@axe/domain/tabletop/map-blocks';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import type { GeneratedLightMotion } from '@axe/domain/tabletop/vision-types';

/**
 * How a floor seen between walls drawn as models is painted: half as many pixels again to a cell, as a
 * table of them is looked at from close by, and a little lighter to send, which stone does not show.
 */
const FINE_FLOOR_SIZE = DUNGEON_GRID_SIZE * 1.5;
const FINE_FLOOR_QUALITY = 0.8;

/** What a map is built with besides its settings: its name, whether fog covers it, who walks in, how its lights move. */
export interface MapBuildOptions {
  readonly name: string;
  readonly fogEnabled: boolean;
  /** The party whose pieces are stood at the way in of a dungeon, or empty for nobody. */
  readonly musterParty: string;
  readonly lightMotion: GeneratedLightMotion;
}

/** A map built: its table, the picture its floor was painted as, and what the master needs to run it. */
export interface GeneratedMap {
  readonly table: GameTable;
  readonly floorImage: string;
  readonly summary: string;
}

/**
 * Building a map from its settings, for the generator panel and the AI link alike: laid out, its floor
 * painted, written up for the master, built as a table of its own with the party stood at the way in,
 * and taken away again, painted floor and all, where it is not wanted. The table is not switched to;
 * whoever built it says whether it is.
 */
@Injectable({ providedIn: 'root' })
export class MapGenerationService {
  private readonly dungeonBuild = inject(DungeonBuildService);
  private readonly partyService = inject(PartyService);
  private readonly imageStorage = inject(ImageStorage);
  private readonly tables = inject(GameTableService);
  private readonly assetRemoval = inject(AssetRemovalService);
  private readonly exportScene = inject(SCENE_IMAGE_EXPORTER);
  private readonly t = inject(TRANSLATE_FN);

  /**
   * The name a map is given: the one typed, else its atmosphere's own, or a battlefield's by what it is
   * made up of, one that is none of the named ones going by its kind.
   */
  nameOf(settings: Pick<MapSettings, 'kind' | 'atmosphere' | 'fieldAtmosphere' | 'makeup'>, typed = ''): string {
    if (typed.trim().length > 0) return typed.trim();
    if (settings.kind === 'battlefield') {
      const composition = battlefieldCompositionOf(settings.makeup);
      return this.t(
        composition
          ? `feature.tabletop.dungeonGenerator.battlefield.composition.${composition}`
          : 'feature.tabletop.dungeonGenerator.kind.battlefield'
      );
    }
    if (settings.kind === 'field') return this.t(`feature.tabletop.dungeonGenerator.field.${settings.fieldAtmosphere}`);
    return this.t(`feature.tabletop.dungeonGenerator.atmosphere.${settings.atmosphere}`);
  }

  /**
   * Builds the map the settings make, answering what was built, or null for one with more terrain than
   * a table may hold (`MAP_MAX_TERRAINS`), and for a flat one that cannot be drawn, of which nothing is built.
   */
  async build(
    settings: MapSettings,
    options: MapBuildOptions,
    onProgress?: (done: number, total: number) => void
  ): Promise<GeneratedMap | null> {
    const plan = mapPlanOf(settings);
    const isFlat = settings.isFlat === true;
    if (!isFlat && plan.blocks.blocks.length > MAP_MAX_TERRAINS) return null;
    const outdoors = settings.kind !== 'dungeon';
    const summary = this.describe(settings, plan, options.name);
    const floorImage = await this.paintFloor(plan, settings, isFlat);
    if (isFlat && !floorImage) return null;
    const built = await this.dungeonBuild.build(
      plan.layout,
      plan.atmosphere,
      isFlat ? drawnOut(plan.blocks) : plan.blocks,
      {
        name: options.name,
        wall: mapWallOf(settings),
        wallHeight: mapWallHeightOf(settings),
        floorImage,
        summary,
        gridType: settings.gridType,
        fogEnabled: options.fogEnabled,
        muster: this.musterStands(settings, plan, options.musterParty),
        ground: isFlat ? null : (plan.layout.relief ?? null),
        skyKind: outdoors ? 'clock' : ((plan as DungeonPlan).atmosphere.skyKind ?? ''),
        lightMotion: options.lightMotion,
      },
      onProgress
    );
    SoundEffect.play(PresetSound.blockPut);
    return { table: built.table, floorImage, summary: built.summary };
  }

  /** What the master is told of a map, in the reader's language. */
  private describe(settings: MapSettings, plan: MapPlan, name: string): string {
    if (settings.kind === 'battlefield') return describeBattlefield((plan as BattlefieldMap).plan, name, this.t);
    if (settings.kind === 'field') return describeField(plan as FieldPlan, name, settings.seed, this.t);
    const { layout, blocks, atmosphere } = plan as DungeonPlan;
    return describeDungeon(layout, blocks, name, this.t, atmosphere.roleNames);
  }

  /**
   * Takes a map built here away as any table is taken away (`GameTableService.remove`): only a table
   * still in the room and not its last, with everything on it, on a seat that may change the table.
   * Its painted floor, a child of nothing, goes with it only where nothing left in the room uses the
   * picture, as a map made again from the same seed, or a room loaded since, may. Answers whether the
   * table was taken away.
   */
  discard(map: GeneratedMap | null): boolean {
    if (!map) return false;
    const removed = GameObject.unwatched(() => this.tables.remove(map.table));
    if (map.floorImage && this.assetRemoval.countUses([map.floorImage]) === 0) this.imageStorage.delete(map.floorImage);
    return removed;
  }

  /**
   * Takes away the map another was made in place of (see {@link discard}), and where everyone was
   * looking at it, shows everyone the one made in its place instead, before it goes, rather than
   * whichever table is left first; answers whether it did.
   */
  replace(previous: GeneratedMap | null, made: GeneratedMap): boolean {
    const shownInstead =
      previous !== null &&
      this.tables.mayRemove(previous.table) &&
      TableSelecter.instance.tableInView === previous.table;
    if (shownInstead) emitSelectGameTable({ identifier: made.table.identifier });
    this.discard(previous);
    return shownInstead;
  }

  /**
   * Where each of the party stands once the map is built, or nobody where none was picked. The way in
   * is the break in the outer wall where the dungeon has one, else its stair; open country and a
   * battlefield have no way in to speak of, so nobody is gathered onto one. A member the master has put
   * out of sight stays where the master left it (`PartyService.membersToSetOut`).
   */
  private musterStands(
    settings: MapSettings,
    plan: MapPlan,
    party: string
  ): { piece: GameCharacter; cell: DungeonPoint }[] {
    if (!party || settings.kind !== 'dungeon') return [];
    const layout = (plan as DungeonPlan).layout;
    const members = this.partyService.membersToSetOut(party);
    if (members.length < 1) return [];
    return musterCells(layout, layout.mouth ?? layout.entrance, members.length).map((cell, index) => ({
      piece: members[index],
      cell,
    }));
  }

  /** What would stand on a map, to be drawn from above rather than built. */
  private standingOn(plan: MapPlan, settings: MapSettings): SceneThing[] {
    const wall = mapWallOf(settings);
    const material = (one: MapMaterial) =>
      this.dungeonBuild.resolveMaterial(one, { ...WALL_TEXTURE_ASSET_URLS, ...TEXTURE_ASSET_URLS });
    return thingsOfMap(plan.blocks.blocks, settings.gridType, mapWallHeightOf(settings), {
      wall: { side: material(wall), top: material(wall) },
      door: (prop) => this.dungeonBuild.registerAsset(DUNGEON_PROP_ASSET_URLS[prop]),
      material,
    });
  }

  /**
   * Paints the ground and hands back the picture the table wears. Nothing is left of the map if the
   * canvas will not draw, so a failure costs the floor rather than the table. A map that is flat has all
   * that would stand on it drawn in as well.
   */
  private async paintFloor(plan: MapPlan, settings: MapSettings, isFlat: boolean): Promise<string> {
    const floor = mapFloorOf(settings);
    const hazardId = (plan.atmosphere as { hazard?: { floor: string } }).hazard?.floor ?? '';
    const fine = isFlat || plan.blocks.wallGround !== undefined;
    const scene = buildGroundScene(
      plan.layout,
      plan.blocks.paint,
      { floor, hazard: hazardId ? { kind: 'texture', id: hazardId } : floor },
      fine ? FINE_FLOOR_SIZE : DUNGEON_GRID_SIZE,
      settings.gridType,
      plan.blocks.wallGround,
      plan.blocks.tints,
      plan.blocks.inlays
    );
    if (isFlat) {
      scene.things = this.standingOn(plan, settings);
      scene.layers.push(...seenOver(plan.layout.relief ?? null, plan.blocks.ambiences));
    }
    try {
      const blob = await this.exportScene(scene, [], {
        drawGrid: false,
        asSeen: isFlat,
        ...(fine ? { quality: FINE_FLOOR_QUALITY } : {}),
        resolveImageUrl: (id) => this.imageStorage.get(id)?.url ?? null,
      });
      return (await this.imageStorage.addAsync(blob, { putBack: true }))?.identifier ?? '';
    } catch {
      return '';
    }
  }
}
