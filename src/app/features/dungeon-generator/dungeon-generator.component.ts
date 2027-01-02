import { ChangeDetectionStrategy, Component, computed, inject, signal, ViewContainerRef } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LanguageService } from '@axe/application/i18n/language.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PartyService } from '@axe/application/party/party.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { DungeonMaterial } from '@axe/application/tabletop/dungeon-build.service';
import {
  type GeneratedMap,
  MapGenerationService,
} from '@axe/application/tabletop/map-generation/map-generation.service';
import {
  battlefieldMapOf,
  battlefieldPlanOf,
  DEFAULT_MAP_SETTINGS,
  dungeonPlanOf,
  fieldPlanOf,
  fieldShapeOf,
  MAP_KINDS,
  MAP_SEED_LIMIT,
  mapCorridorWidthOf,
  mapDoorWidthOf,
  mapDoubleDoorsOf,
  mapEntranceOf,
  mapFloorOf,
  type MapKind,
  type MapPlan,
  type MapSettings,
  mapWallHeightOf,
  mapWallOf,
} from '@axe/application/tabletop/map-generation/map-settings';
import { ClipboardService } from '@axe/application/ui/clipboard.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { emitSelectGameTable } from '@axe/core/event/domain-events';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ObjectStore } from '@axe/core/sync/object-store';
import {
  TEXTURE_ASSET_URLS,
  TEXTURE_IDS,
  WALL_TEXTURE_ASSET_URLS,
  WALL_TEXTURE_IDS,
} from '@axe/domain/media/texture-catalog';
import type { BattlefieldTownStyleId } from '@axe/domain/tabletop/battlefield/battlefield-ground';
import type { BattlefieldMakeup } from '@axe/domain/tabletop/battlefield/battlefield-request';
import {
  clampDoorWidth,
  clampDoubleDoorPercent,
  DoorWidths,
  MAX_DOOR_WIDTH,
  MAX_DOUBLE_DOOR_PERCENT,
  MIN_DOOR_WIDTH,
  MIN_DOUBLE_DOOR_PERCENT,
} from '@axe/domain/tabletop/dungeon/door-hanging';
import {
  atmosphereById,
  DUNGEON_ATMOSPHERE_IDS,
  DUNGEON_ENTRANCE_STYLES,
  DungeonAtmosphereId,
  DungeonEntranceStyle,
  MAX_WALL_HEIGHT,
  MIN_WALL_HEIGHT,
} from '@axe/domain/tabletop/dungeon/dungeon-atmosphere';
import { roleFloorsOf, wallKitOf } from '@axe/domain/tabletop/dungeon/dungeon-blocks';
import {
  clampRoomCount,
  CorridorWidths,
  cutsCorridors,
  hangsDoorPairs,
  MAX_ROOM_COUNT,
  MIN_ROOM_COUNT,
} from '@axe/domain/tabletop/dungeon/dungeon-generator';
import {
  clampCorridorWidth,
  type DungeonRoomRoleValue,
  MAX_CORRIDOR_WIDTH,
  MIN_CORRIDOR_WIDTH,
} from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { dungeonKitPictureUrl } from '@axe/domain/tabletop/dungeon/dungeon-models';
import { type DoorKind, WALL_DOOR_KINDS } from '@axe/domain/tabletop/dungeon/furnishing-models';
import { MAX_DUNGEON_TRAPS } from '@axe/domain/tabletop/dungeon/trap-placing';
import {
  clampFieldDensity,
  clampFieldRelief,
  clampFieldSize,
  DEFAULT_FIELD_RELIEF,
  FIELD_ATMOSPHERE_IDS,
  fieldAtmosphereById,
  FieldAtmosphereId,
  MAX_FIELD_DENSITY,
  MAX_FIELD_RELIEF,
  MAX_FIELD_SIZE,
  MIN_FIELD_DENSITY,
  MIN_FIELD_SIZE,
} from '@axe/domain/tabletop/field/field-atmosphere';
import { FieldPlan } from '@axe/domain/tabletop/field/field-generator';
import { FIELD_SEASONS, type FieldSeason } from '@axe/domain/tabletop/field/field-models';
import { GridType } from '@axe/domain/tabletop/game-table';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { MAP_HEAVY_TERRAINS, MAP_MAX_TERRAINS, syncObjectCount } from '@axe/domain/tabletop/map-blocks';
import { MAP_CLIMBS, type MapClimb } from '@axe/domain/tabletop/map-climb';
import {
  GENERATED_LIGHT_MOTIONS,
  type GeneratedLightMotion,
  generatedLightMotionOf,
} from '@axe/domain/tabletop/vision-types';
import { BattlefieldKeyComponent } from '@axe/features/dungeon-generator/battlefield-key.component';
import { BattlefieldMakeupComponent } from '@axe/features/dungeon-generator/battlefield-makeup.component';
import { buildBattlefieldPreview } from '@axe/features/dungeon-generator/battlefield-preview';
import {
  DungeonMaterialPickerComponent,
  type DungeonOwnMaterial,
} from '@axe/features/dungeon-generator/dungeon-material-picker.component';
import { buildMapPreview, previewColors } from '@axe/features/dungeon-generator/map-preview';
import { TranslocoModule } from '@jsverse/transloco';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'dungeon-generator',
  templateUrl: './dungeon-generator.component.html',
  imports: [
    FormsModule,
    TranslocoModule,
    DungeonMaterialPickerComponent,
    BattlefieldMakeupComponent,
    BattlefieldKeyComponent,
  ],
})
export class DungeonGeneratorComponent {
  private readonly viewContainerRef = inject(ViewContainerRef);
  private readonly panelService = inject(PanelService);
  private readonly clipboard = inject(ClipboardService);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly mapGeneration = inject(MapGenerationService);
  private readonly partyService = inject(PartyService);
  private readonly objectStore = inject(ObjectStore);
  private readonly t = inject(TRANSLATE_FN);
  private readonly language = inject(LanguageService);

  protected readonly atmosphereIds = DUNGEON_ATMOSPHERE_IDS;
  protected readonly wallIds = WALL_TEXTURE_IDS;
  protected readonly floorIds = TEXTURE_IDS;
  protected readonly wallUrls = WALL_TEXTURE_ASSET_URLS;
  protected readonly floorUrls = TEXTURE_ASSET_URLS;
  protected readonly minRooms = MIN_ROOM_COUNT;
  protected readonly maxRooms = MAX_ROOM_COUNT;
  protected readonly heavyLimit = MAP_HEAVY_TERRAINS;
  protected readonly maxTerrains = MAP_MAX_TERRAINS;
  protected readonly entranceStyles = DUNGEON_ENTRANCE_STYLES;
  protected readonly kinds = MAP_KINDS;
  protected readonly fieldAtmosphereIds = FIELD_ATMOSPHERE_IDS;
  protected readonly minFieldSize = MIN_FIELD_SIZE;
  protected readonly maxFieldSize = MAX_FIELD_SIZE;
  protected readonly minDensity = MIN_FIELD_DENSITY;
  protected readonly maxDensity = MAX_FIELD_DENSITY;
  protected readonly maxRelief = MAX_FIELD_RELIEF;
  protected readonly minWallHeight = MIN_WALL_HEIGHT;
  protected readonly maxWallHeight = MAX_WALL_HEIGHT;
  protected readonly minCorridorWidth = MIN_CORRIDOR_WIDTH;
  protected readonly maxCorridorWidth = MAX_CORRIDOR_WIDTH;
  protected readonly minDoorWidth = MIN_DOOR_WIDTH;
  protected readonly maxDoorWidth = MAX_DOOR_WIDTH;
  protected readonly maxTraps = MAX_DUNGEON_TRAPS;
  protected readonly minDoubleDoors = MIN_DOUBLE_DOOR_PERCENT;
  protected readonly maxDoubleDoors = MAX_DOUBLE_DOOR_PERCENT;

  protected readonly kind = signal<MapKind>('dungeon');
  protected readonly atmosphere = signal<DungeonAtmosphereId>('stoneDungeon');
  protected readonly fieldAtmosphere = signal<FieldAtmosphereId>('woodland');
  protected readonly fieldSize = signal(40);
  protected readonly fieldDensity = signal(50);
  /** How high the ground of open country is raised, or the mountains of a battlefield, in cells. */
  protected readonly fieldRelief = signal(DEFAULT_FIELD_RELIEF);
  /** Whether there is ground to raise: a town never is, nor a battlefield without mountains. */
  protected readonly fieldRaises = computed(() =>
    this.battlefield() ? this.makeup().mountain !== 'none' : !fieldAtmosphereById(this.fieldAtmosphere()).town
  );
  /**
   * Whether the trees, bushes and rocks of open country and the furniture of a dungeon are stood as the
   * bundled 3D models, as a table drawn on a canvas draws them; a seat whose table the page draws
   * itself builds them of blocks.
   */
  protected readonly models = signal(true);
  protected readonly fieldSeasons = FIELD_SEASONS;
  /** Whether there is a season to choose: a battlefield has one in green country alone. */
  protected readonly turns = computed(() => (this.battlefield() ? this.makeup().climate === 'green' : this.models()));
  /**
   * The season the trees of open country are grown in, and a battlefield lies in; none in particular is
   * as summer.
   */
  protected readonly fieldSeason = signal<FieldSeason>('');
  /** What a battlefield is made up of, and what its towns are built as. */
  protected readonly makeup = signal<BattlefieldMakeup>(DEFAULT_MAP_SETTINGS.makeup);
  protected readonly townStyle = signal<BattlefieldTownStyleId>(DEFAULT_MAP_SETTINGS.townStyle);
  /** Whether a battlefield shows where the two sides come up, and has its slow ground cost more. */
  protected readonly sideZones = signal(DEFAULT_MAP_SETTINGS.sideZones);
  protected readonly slowGround = signal(DEFAULT_MAP_SETTINGS.slowGround);
  protected readonly climbs = MAP_CLIMBS;
  protected readonly climb = signal<MapClimb>(DEFAULT_MAP_SETTINGS.climb);
  protected readonly roomCount = signal(8);
  protected readonly trapCount = signal(0);
  protected readonly seed = signal(Math.floor(Math.random() * MAP_SEED_LIMIT));
  protected readonly tableName = signal('');
  protected readonly placeDoors = signal(true);
  protected readonly placeStairs = signal(true);
  protected readonly sheerWalls = signal(false);
  protected readonly fogEnabled = signal(false);
  protected readonly lightMotions = GENERATED_LIGHT_MOTIONS;
  /** Whether the map is made as a picture on the floor of a table, rather than built on it. */
  protected readonly isFlat = signal(false);
  /**
   * How the lights stood on the map move, kept in this browser so that a master who finds the
   * flicker too much has to say so once rather than at every map.
   */
  protected readonly lightMotion = signal<GeneratedLightMotion>(
    generatedLightMotionOf(readLocal(STORAGE_KEYS.generatedLightMotion))
  );

  private readonly wallOverride = signal<DungeonMaterial | null>(null);
  private readonly floorOverride = signal<DungeonMaterial | null>(null);
  private readonly heightOverride = signal<number | null>(null);
  private readonly entranceOverride = signal<DungeonEntranceStyle | null>(null);
  /** The kind of door hung in every doorway, or null for the one the place hangs. */
  protected readonly doorKind = signal<DoorKind | null>(null);
  protected readonly doorKinds = WALL_DOOR_KINDS;
  private readonly corridorOverride = signal<CorridorWidths | null>(null);
  private readonly doorOverride = signal<DoorWidths | null>(null);
  private readonly doubleDoorOverride = signal<number | null>(null);

  protected readonly busy = signal(false);
  protected readonly progress = signal(0);
  /** The map the panel built last, which rolling again throws away. */
  private readonly built = signal<GeneratedMap | null>(null);
  protected readonly builtTable = computed<GameTable | null>(() => this.built()?.table ?? null);
  protected readonly summary = signal('');
  protected readonly copied = signal(false);

  constructor() {
    queueMicrotask(() => (this.panelService.title = this.t('feature.tabletop.dungeonGenerator.title')));
  }

  protected get canEdit(): boolean {
    return this.rolePermission.canEditTabletop();
  }

  protected readonly field = computed(() => this.kind() === 'field');
  protected readonly battlefield = computed(() => this.kind() === 'battlefield');
  protected readonly dungeon = computed(() => this.kind() === 'dungeon');

  protected readonly wall = computed<DungeonMaterial>(() =>
    mapWallOf({
      kind: this.kind(),
      atmosphere: this.atmosphere(),
      fieldAtmosphere: this.fieldAtmosphere(),
      wall: this.wallOverride(),
    })
  );
  protected readonly floor = computed<DungeonMaterial>(() =>
    mapFloorOf({
      kind: this.kind(),
      atmosphere: this.atmosphere(),
      fieldAtmosphere: this.fieldAtmosphere(),
      floor: this.floorOverride(),
    })
  );
  protected readonly wallHeight = computed(() =>
    mapWallHeightOf({ atmosphere: this.atmosphere(), wallHeight: this.heightOverride() })
  );
  protected readonly entrance = computed<DungeonEntranceStyle>(() =>
    mapEntranceOf({ atmosphere: this.atmosphere(), entrance: this.entranceOverride() })
  );
  /** How wide the passages are cut, which each atmosphere has its own idea of. */
  protected readonly corridorWidth = computed(() =>
    mapCorridorWidthOf({ atmosphere: this.atmosphere(), corridor: this.corridorOverride() })
  );
  /** How wide the doors are hung, and how many of them part in the middle rather than swing whole. */
  protected readonly doorWidth = computed(() => mapDoorWidthOf({ door: this.doorOverride() }));
  protected readonly doubleDoors = computed(() => mapDoubleDoorsOf({ doubleDoors: this.doubleDoorOverride() }));
  protected readonly usingDefaults = computed(
    () =>
      this.wallOverride() === null &&
      this.floorOverride() === null &&
      this.heightOverride() === null &&
      this.entranceOverride() === null &&
      this.doorKind() === null &&
      this.corridorOverride() === null &&
      this.doorOverride() === null &&
      this.doubleDoorOverride() === null
  );

  /**
   * What shape the cells are.
   *
   * Hexes cannot be gathered into rectangles, so a hex board pays a block for every cell and
   * is made smaller to afford it. The shape is part of the plan rather than of the building,
   * since it changes how much of a board there is to draw.
   */
  readonly gridType = signal<GridType>(GridType.SQUARE);
  readonly gridChoices: readonly GridType[] = [GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL];

  protected readonly wallChosen = computed(() => this.wallOverride() !== null);
  protected readonly floorChosen = computed(() => this.floorOverride() !== null);

  /**
   * The walls the place stands of its own kit, offered ahead of the materials where it would stand them,
   * so that the walls marked are the walls built.
   */
  protected readonly ownWall = computed<DungeonOwnMaterial | null>(() => {
    this.language.currentLang();
    if (!this.dungeon()) return null;
    const kit = wallKitOf(atmosphereById(this.atmosphere()), { models: this.models() });
    if (!kit) return null;
    return {
      pictures: [dungeonKitPictureUrl(kit)],
      name: this.t('feature.tabletop.dungeonGenerator.own.wall', { place: this.placeName() }),
      note: this.t('feature.tabletop.dungeonGenerator.own.wallNote'),
    };
  });

  /**
   * The floor of a place that paves the rooms playing a part otherwise than the rest, offered ahead of the
   * materials, which pave every room alike: the floor of the rest is shown beside that of those rooms.
   */
  protected readonly ownFloor = computed<DungeonOwnMaterial | null>(() => {
    this.language.currentLang();
    if (!this.dungeon()) return null;
    const atmosphere = atmosphereById(this.atmosphere());
    const floors = roleFloorsOf(atmosphere, {});
    if (!floors) return null;
    const roles = Object.keys(floors) as DungeonRoomRoleValue[];
    const textures = new Set([atmosphere.defaultFloor, ...roles.flatMap((role) => floors[role] ?? [])]);
    const naming = atmosphere.roleNames
      ? `feature.tabletop.dungeonGenerator.roleIn.${atmosphere.roleNames}`
      : 'feature.tabletop.dungeonGenerator.role';
    const rooms = roles.map((role) => this.t(`${naming}.${role}`));
    return {
      pictures: [...textures].map((id) => TEXTURE_ASSET_URLS[id]),
      name: this.t('feature.tabletop.dungeonGenerator.own.floor', { place: this.placeName() }),
      note: this.t('feature.tabletop.dungeonGenerator.own.floorNote', {
        rooms: rooms.join(this.t('feature.tabletop.dungeonGenerator.own.joiner')),
      }),
    };
  });
  /** Whether the place has passages whose width is there to be set. */
  protected readonly hasCorridors = computed(() => cutsCorridors(atmosphereById(this.atmosphere())));
  /** Whether how often its doors are hung in pairs is there to be set. */
  protected readonly hasDoorPairs = computed(() => hangsDoorPairs(atmosphereById(this.atmosphere())));

  /** Materials do not change the shape, so a new swatch must not roll the dungeon again. */
  protected readonly plan = computed(() =>
    dungeonPlanOf({
      atmosphere: this.atmosphere(),
      roomCount: this.roomCount(),
      seed: this.seed(),
      entrance: this.entranceOverride(),
      corridor: this.corridorOverride(),
      door: this.doorOverride(),
      doubleDoors: this.doubleDoorOverride(),
      trapCount: this.trapCount(),
      gridType: this.gridType(),
      placeDoors: this.placeDoors(),
      placeStairs: this.placeStairs(),
      sheerWalls: this.sheerWalls(),
      models: this.models(),
      doorKind: this.doorKind(),
      wallChosen: this.wallChosen(),
      floorChosen: this.floorChosen(),
    })
  );

  /** Rolled from the shape alone, so a new swatch does not roll the field again either. */
  private readonly fieldShape = computed(() =>
    fieldShapeOf({
      fieldAtmosphere: this.fieldAtmosphere(),
      fieldSize: this.fieldSize(),
      fieldDensity: this.fieldDensity(),
      seed: this.seed(),
      gridType: this.gridType(),
      fieldRelief: this.fieldRelief(),
      models: this.models(),
      fieldSeason: this.fieldSeason(),
    })
  );

  protected readonly fieldPlan = computed<FieldPlan>(() => fieldPlanOf(this.fieldShape(), this.settings()));

  /** Laid out apart from what is stood on it, so that how it is built does not lay it out again. */
  protected readonly battlefieldPlan = computed(() =>
    battlefieldPlanOf({
      makeup: this.makeup(),
      townStyle: this.townStyle(),
      fieldSize: this.fieldSize(),
      fieldRelief: this.fieldRelief(),
      fieldSeason: this.fieldSeason(),
      seed: this.seed(),
      gridType: this.gridType(),
    })
  );

  /** The map the panel is set to, whichever kind it is. */
  private readonly laidOut = computed<MapPlan>(() => {
    if (this.battlefield()) return battlefieldMapOf(this.battlefieldPlan(), this.settings());
    return this.field() ? this.fieldPlan() : this.plan();
  });

  /**
   * Everything the map is made from as the panel is set now, which the plans above are laid out from
   * and the build is handed, so the map previewed is the map built.
   */
  private readonly settings = computed<MapSettings>(() => ({
    kind: this.kind(),
    atmosphere: this.atmosphere(),
    fieldAtmosphere: this.fieldAtmosphere(),
    fieldSize: this.fieldSize(),
    fieldDensity: this.fieldDensity(),
    fieldRelief: this.fieldRelief(),
    isFlat: this.isFlat(),
    fieldSeason: this.fieldSeason(),
    makeup: this.makeup(),
    townStyle: this.townStyle(),
    sideZones: this.sideZones(),
    slowGround: this.slowGround(),
    climb: this.climb(),
    models: this.models(),
    roomCount: this.roomCount(),
    trapCount: this.trapCount(),
    seed: this.seed(),
    gridType: this.gridType(),
    placeDoors: this.placeDoors(),
    placeStairs: this.placeStairs(),
    sheerWalls: this.sheerWalls(),
    doorKind: this.doorKind(),
    wall: this.wallOverride(),
    floor: this.floorOverride(),
    wallHeight: this.heightOverride(),
    entrance: this.entranceOverride(),
    corridor: this.corridorOverride(),
    door: this.doorOverride(),
    doubleDoors: this.doubleDoorOverride(),
  }));

  protected readonly blocks = computed(() => this.laidOut().blocks);
  /** The blocks that would be built as terrain: none of them where the map is made flat, all of it being drawn. */
  private readonly standing = computed(() => (this.isFlat() ? [] : this.blocks().blocks));
  protected readonly terrainCount = computed(() => this.standing().length);
  protected readonly lightCount = computed(() => this.blocks().lights.length);
  protected readonly paintCount = computed(() => this.blocks().paint.length);
  protected readonly syncCount = computed(() => syncObjectCount(this.standing()));
  protected readonly tooMany = computed(() => this.terrainCount() > MAP_MAX_TERRAINS);
  protected readonly heavy = computed(() => this.terrainCount() > MAP_HEAVY_TERRAINS && !this.tooMany());

  protected readonly preview = computed(() => {
    if (this.battlefield()) return buildBattlefieldPreview(this.battlefieldPlan(), this.sideZones());
    const wall = this.wall();
    const floor = this.floor();
    const colors = previewColors(
      wall.kind === 'texture' ? wall.id : '',
      floor.kind === 'texture' ? floor.id : '',
      this.field() ? '' : (this.plan().atmosphere.hazard?.floor ?? '')
    );
    return buildMapPreview(this.laidOut().layout, this.blocks(), colors, this.gridType());
  });

  protected readonly roomsFound = computed(() => this.plan().layout.rooms.length);
  protected readonly roomsDiffer = computed(
    () => this.dungeon() && this.roomsFound() !== clampRoomCount(this.roomCount())
  );
  protected readonly boardSize = computed(() => {
    const { layout } = this.laidOut();
    return `${layout.width} x ${layout.height}`;
  });

  protected chooseKind(kind: MapKind): void {
    this.kind.set(kind);
  }

  protected chooseAtmosphere(id: DungeonAtmosphereId): void {
    this.atmosphere.set(id);
  }

  protected chooseFieldAtmosphere(id: FieldAtmosphereId): void {
    this.fieldAtmosphere.set(id);
  }

  protected setFieldSize(size: number): void {
    this.fieldSize.set(clampFieldSize(size));
  }

  protected setFieldDensity(density: number): void {
    this.fieldDensity.set(clampFieldDensity(density));
  }

  protected setFieldRelief(relief: number): void {
    this.fieldRelief.set(clampFieldRelief(relief));
  }

  protected setWall(material: DungeonMaterial): void {
    this.wallOverride.set(material);
  }

  protected setFloor(material: DungeonMaterial): void {
    this.floorOverride.set(material);
  }

  /** Builds the walls as the place has them again, setting aside the material chosen for them. */
  protected keepOwnWall(): void {
    this.wallOverride.set(null);
  }

  /** Paves the floor as the place has it again, setting aside the material chosen for it. */
  protected keepOwnFloor(): void {
    this.floorOverride.set(null);
  }

  private placeName(): string {
    return this.t(`feature.tabletop.dungeonGenerator.atmosphere.${this.atmosphere()}`);
  }

  protected setWallHeight(height: number): void {
    this.heightOverride.set(height);
  }

  protected setEntrance(style: DungeonEntranceStyle): void {
    this.entranceOverride.set(style);
  }

  /** The narrowest a passage may be cut. Asking for wider than the widest widens that too. */
  protected setCorridorLeast(width: number): void {
    const least = clampCorridorWidth(width);
    this.corridorOverride.set({ least, most: Math.max(least, this.corridorWidth().most) });
  }

  protected setCorridorMost(width: number): void {
    const most = clampCorridorWidth(width);
    this.corridorOverride.set({ least: Math.min(most, this.corridorWidth().least), most });
  }

  /** The narrowest a door may be hung. Asking for wider than the widest widens that too. */
  protected setDoorLeast(width: number): void {
    const least = clampDoorWidth(width);
    this.doorOverride.set({ least, most: Math.max(least, this.doorWidth().most) });
  }

  protected setDoorMost(width: number): void {
    const most = clampDoorWidth(width);
    this.doorOverride.set({ least: Math.min(most, this.doorWidth().least), most });
  }

  protected setDoubleDoors(percent: number): void {
    this.doubleDoorOverride.set(clampDoubleDoorPercent(percent));
  }

  /** Who walks in with the party, which is nobody until a party is picked. */
  protected readonly parties = this.partyService.parties;
  protected readonly musterParty = signal('');

  protected setMusterParty(identifier: string): void {
    this.musterParty.set(identifier);
  }

  /** Chooses how the lights stood on the map move, and remembers it in this browser. */
  protected setLightMotion(motion: GeneratedLightMotion): void {
    const chosen = generatedLightMotionOf(motion);
    this.lightMotion.set(chosen);
    writeLocal(STORAGE_KEYS.generatedLightMotion, chosen || null);
  }

  protected resetMaterials(): void {
    this.wallOverride.set(null);
    this.floorOverride.set(null);
    this.heightOverride.set(null);
    this.entranceOverride.set(null);
    this.doorKind.set(null);
    this.corridorOverride.set(null);
    this.doorOverride.set(null);
    this.doubleDoorOverride.set(null);
  }

  protected reroll(): void {
    this.seed.set(Math.floor(Math.random() * MAP_SEED_LIMIT));
  }

  protected nameFor(): string {
    return this.mapGeneration.nameOf(this.settings(), this.tableName());
  }

  /**
   * Builds the map the panel is set to, and once it is built throws the one built before away, so a
   * shelf of rejected tables never builds up; where everyone was looking at that one, everyone is shown
   * the new one instead (see `MapGenerationService.replace`). A map that fails to be built leaves the
   * one before as it was.
   */
  protected async generate(): Promise<void> {
    if (!this.canEdit || this.busy() || this.tooMany()) return;
    this.busy.set(true);
    this.progress.set(0);
    try {
      const previous = this.built();
      const built = await this.mapGeneration.build(
        this.settings(),
        {
          name: this.nameFor(),
          fogEnabled: !this.battlefield() && this.fogEnabled(),
          musterParty: this.musterParty(),
          lightMotion: this.lightMotion(),
        },
        // A map with nothing standing on it is finished the moment it starts, not NaN done.
        (done, total) => this.progress.set(total > 0 ? Math.round((done / total) * 100) : 100)
      );
      if (!built) return;
      this.mapGeneration.replace(previous, built);
      this.built.set(built);
      this.summary.set(built.summary);
      this.copied.set(false);
    } finally {
      this.busy.set(false);
    }
  }

  protected goToTable(): void {
    const table = this.builtTable();
    if (table) emitSelectGameTable({ identifier: table.identifier });
  }

  protected discardPrevious(): void {
    this.mapGeneration.discard(this.built());
    this.built.set(null);
    this.summary.set('');
  }

  protected async copySummary(): Promise<void> {
    const text = this.summary();
    if (text.length === 0) return;
    this.copied.set(await this.clipboard.copy(text));
  }

  protected close(): void {
    this.panelService.close();
  }

  protected get parentViewContainerRef(): ViewContainerRef {
    return this.viewContainerRef;
  }
}
