import type { DungeonMaterial } from '@axe/application/tabletop/dungeon-build.service';
import { withFieldMaterials } from '@axe/application/tabletop/map-generation/field-materials';
import { buildBattlefield } from '@axe/domain/tabletop/battlefield/battlefield-blocks';
import { battlefieldTexture, type BattlefieldTownStyleId } from '@axe/domain/tabletop/battlefield/battlefield-ground';
import { BATTLEFIELD_BUILDING_LOOKS } from '@axe/domain/tabletop/battlefield/battlefield-models';
import { type BattlefieldPlan, planBattlefield } from '@axe/domain/tabletop/battlefield/battlefield-plan';
import { BATTLEFIELD_COMPOSITIONS, type BattlefieldMakeup } from '@axe/domain/tabletop/battlefield/battlefield-request';
import { clampDoubleDoorPercent, type DoorWidths, doorWidthsFor } from '@axe/domain/tabletop/dungeon/door-hanging';
import {
  atmosphereById,
  clampWallHeight,
  type DungeonAtmosphereId,
  type DungeonEntranceStyle,
} from '@axe/domain/tabletop/dungeon/dungeon-atmosphere';
import { type CorridorWidths, corridorWidthsFor, planDungeon } from '@axe/domain/tabletop/dungeon/dungeon-generator';
import type { DoorKind } from '@axe/domain/tabletop/dungeon/furnishing-models';
import {
  DEFAULT_FIELD_RELIEF,
  fieldAtmosphereById,
  type FieldAtmosphereId,
  isOwnGround,
} from '@axe/domain/tabletop/field/field-atmosphere';
import { type FieldPlan, planField } from '@axe/domain/tabletop/field/field-generator';
import { withoutPaintOn } from '@axe/domain/tabletop/field/field-layout';
import type { FieldSeason } from '@axe/domain/tabletop/field/field-models';
import { GridType } from '@axe/domain/tabletop/game-table';
import type { GroundRaster } from '@axe/domain/tabletop/ground/ground-raster';
import type { MapBlocks, MapMood, MapSize } from '@axe/domain/tabletop/map-blocks';
import { type MapClimb, withClimb } from '@axe/domain/tabletop/map-climb';

/**
 * Whether a map is a dungeon of rooms and passages, open country a piece to a person, or a battlefield,
 * on whose smaller scale towns, woods and hills lie on one board.
 */
export type MapKind = 'dungeon' | 'field' | 'battlefield';

export const MAP_KINDS: readonly MapKind[] = ['dungeon', 'field', 'battlefield'];

/** A dungeon's plan, as `planDungeon` lays it out. */
export type DungeonPlan = ReturnType<typeof planDungeon>;

/**
 * Everything a map is made from, as the generator panel sets it and an AI asks for it: the kind, the
 * atmosphere, the size, the seed and the shape of the cells, and each material and measure left to
 * the atmosphere where it is null. The same settings make the same map, whoever makes it.
 */
export interface MapSettings {
  readonly kind: MapKind;
  readonly atmosphere: DungeonAtmosphereId;
  readonly fieldAtmosphere: FieldAtmosphereId;
  /** How many cells across a field or a battlefield is. */
  readonly fieldSize: number;
  readonly fieldDensity: number;
  /** How high the ground of a field rises, or the mountains of a battlefield, in cells. */
  readonly fieldRelief: number;
  /**
   * Whether what stands on the map is drawn into the picture of its floor rather than built as terrain,
   * for a table light to show.
   */
  readonly isFlat?: boolean;
  /** The season a field or a battlefield is in. */
  readonly fieldSeason: FieldSeason;
  /** What a battlefield is made up of: its land, its towns and forts, and how much of each kind of country. */
  readonly makeup: BattlefieldMakeup;
  /** What the towns of a battlefield are built as. */
  readonly townStyle: BattlefieldTownStyleId;
  /** Whether where the two sides come up is shown on the ground of a battlefield. */
  readonly sideZones: boolean;
  /** Whether what is slow to cross on a battlefield costs a piece more. */
  readonly slowGround: boolean;
  /** Whether pieces get up on top of what stands on open country or a battlefield. A dungeon has `sheerWalls`. */
  readonly climb: MapClimb;
  /** Whether trees, rocks and furniture are stood as the bundled 3D models rather than built of blocks. */
  readonly models: boolean;
  readonly roomCount: number;
  readonly trapCount: number;
  /** Whether a room of a dungeon is locked by a lever, which only an adventure has anybody to pull. */
  readonly lever?: boolean;
  readonly seed: number;
  readonly gridType: GridType;
  readonly placeDoors: boolean;
  readonly placeStairs: boolean;
  readonly sheerWalls: boolean;
  /** The kind of door hung in every doorway, or null for the one the place hangs. */
  readonly doorKind: DoorKind | null;
  readonly wall: DungeonMaterial | null;
  readonly floor: DungeonMaterial | null;
  readonly wallHeight: number | null;
  readonly entrance: DungeonEntranceStyle | null;
  readonly corridor: CorridorWidths | null;
  readonly door: DoorWidths | null;
  readonly doubleDoors: number | null;
}

/** The settings the generator starts on, but for its seed, which each map rolls afresh. */
export const DEFAULT_MAP_SETTINGS: Omit<MapSettings, 'seed'> = {
  kind: 'dungeon',
  atmosphere: 'stoneDungeon',
  fieldAtmosphere: 'woodland',
  fieldSize: 40,
  fieldDensity: 50,
  fieldRelief: DEFAULT_FIELD_RELIEF,
  fieldSeason: '',
  makeup: BATTLEFIELD_COMPOSITIONS.coast,
  townStyle: 'tiled',
  sideZones: true,
  slowGround: true,
  climb: 'own',
  models: true,
  roomCount: 8,
  trapCount: 0,
  gridType: GridType.SQUARE,
  placeDoors: true,
  placeStairs: true,
  sheerWalls: false,
  doorKind: null,
  wall: null,
  floor: null,
  wallHeight: null,
  entrance: null,
  corridor: null,
  door: null,
  doubleDoors: null,
};

/** The most a seed rolled afresh may be. */
export const MAP_SEED_LIMIT = 2 ** 31;

/**
 * The material the walls are made of, or of a field the obstacles: the one chosen, else the atmosphere's
 * own. A battlefield is made of what each of its grounds is made of, whatever is chosen, and this is the
 * wall of its houses.
 */
export function mapWallOf(
  settings: Pick<MapSettings, 'kind' | 'atmosphere' | 'fieldAtmosphere' | 'wall'>
): DungeonMaterial {
  if (settings.kind === 'battlefield') return { kind: 'texture', id: BATTLEFIELD_BUILDING_LOOKS.houseSmall.side };
  if (settings.wall) return settings.wall;
  const id =
    settings.kind === 'field'
      ? fieldAtmosphereById(settings.fieldAtmosphere).defaultProp
      : atmosphereById(settings.atmosphere).defaultWall;
  return { kind: 'texture', id };
}

/**
 * The material the floor is painted with: the one chosen, else the atmosphere's own, and of a battlefield
 * that of its plain, whatever is chosen.
 */
export function mapFloorOf(
  settings: Pick<MapSettings, 'kind' | 'atmosphere' | 'fieldAtmosphere' | 'floor'>
): DungeonMaterial {
  if (settings.kind === 'battlefield') return { kind: 'texture', id: battlefieldTexture('plain', 'tiled') };
  if (settings.floor) return settings.floor;
  const id =
    settings.kind === 'field'
      ? fieldAtmosphereById(settings.fieldAtmosphere).defaultGround
      : atmosphereById(settings.atmosphere).defaultFloor;
  return { kind: 'texture', id };
}

/** How tall the walls stand, in cells: the height chosen, else the atmosphere's, held to the bounds. */
export function mapWallHeightOf(settings: Pick<MapSettings, 'atmosphere' | 'wallHeight'>): number {
  return clampWallHeight(settings.wallHeight ?? atmosphereById(settings.atmosphere).wallHeight);
}

/** How the way in is made: the style chosen, else the atmosphere's. */
export function mapEntranceOf(settings: Pick<MapSettings, 'atmosphere' | 'entrance'>): DungeonEntranceStyle {
  return settings.entrance ?? atmosphereById(settings.atmosphere).entrance;
}

/** How wide the passages are cut, which each atmosphere has its own idea of. */
export function mapCorridorWidthOf(settings: Pick<MapSettings, 'atmosphere' | 'corridor'>): CorridorWidths {
  return corridorWidthsFor(atmosphereById(settings.atmosphere), settings.corridor ?? undefined);
}

/** How wide the doors are hung. */
export function mapDoorWidthOf(settings: Pick<MapSettings, 'door'>): DoorWidths {
  return doorWidthsFor(settings.door ?? undefined);
}

/** How many of the doors in a hundred part in the middle rather than swing whole. */
export function mapDoubleDoorsOf(settings: Pick<MapSettings, 'doubleDoors'>): number {
  return clampDoubleDoorPercent(settings.doubleDoors ?? undefined);
}

/**
 * The settings that shape a dungeon. Its materials do not, so a new swatch does not roll it again; whether
 * one is chosen at all does say whether a place with walls of its own is built out of them.
 */
export type DungeonShapeSettings = Pick<
  MapSettings,
  | 'atmosphere'
  | 'roomCount'
  | 'seed'
  | 'entrance'
  | 'corridor'
  | 'door'
  | 'doubleDoors'
  | 'trapCount'
  | 'lever'
  | 'gridType'
  | 'placeDoors'
  | 'placeStairs'
  | 'sheerWalls'
  | 'models'
  | 'doorKind'
> & { readonly wallChosen: boolean; readonly floorChosen: boolean };

/** A dungeon laid out from its settings. */
export function dungeonPlanOf(settings: DungeonShapeSettings): DungeonPlan {
  return planDungeon(
    {
      atmosphere: settings.atmosphere,
      roomCount: settings.roomCount,
      seed: settings.seed,
      entrance: mapEntranceOf(settings),
      corridorWidth: mapCorridorWidthOf(settings),
      doorWidth: mapDoorWidthOf(settings),
      doubleDoorPercent: mapDoubleDoorsOf(settings),
      trapCount: settings.trapCount,
      lever: settings.lever,
      gridType: settings.gridType,
    },
    {
      placeDoors: settings.placeDoors,
      placeStairs: settings.placeStairs,
      sheerWalls: settings.sheerWalls,
      models: settings.models,
      wallChosen: settings.wallChosen,
      floorChosen: settings.floorChosen,
      ...(settings.doorKind ? { door: settings.doorKind } : {}),
    }
  );
}

/** The settings that shape open country; its materials do not, so a new swatch does not roll it again either. */
export type FieldShapeSettings = Pick<
  MapSettings,
  'fieldAtmosphere' | 'fieldSize' | 'fieldDensity' | 'seed' | 'gridType' | 'fieldRelief' | 'models' | 'fieldSeason'
>;

/** Open country laid out from its settings, before its materials are chosen. */
export function fieldShapeOf(settings: FieldShapeSettings): FieldPlan {
  return planField({
    atmosphere: settings.fieldAtmosphere,
    size: settings.fieldSize,
    density: settings.fieldDensity,
    seed: settings.seed,
    gridType: settings.gridType,
    relief: settings.fieldRelief,
    models: settings.models,
    season: settings.fieldSeason,
  });
}

/**
 * Open country as laid out, wearing the floor chosen and the obstacles' material where one was. Nothing is
 * painted over ground a floor was chosen for, which is chosen to be seen.
 */
export function fieldPlanOf(
  shape: FieldPlan,
  settings: Pick<MapSettings, 'kind' | 'atmosphere' | 'fieldAtmosphere' | 'floor' | 'wall' | 'gridType' | 'climb'>
): FieldPlan {
  const { layout, atmosphere } = shape;
  const { floor, wall } = settings;
  const blocks = withClimb(withFieldMaterials(shape.blocks, floor, wall), settings.climb);
  if (!floor) return { ...shape, blocks };
  const chosen = Array.from(atmosphere.bands.keys()).filter((band) => isOwnGround(atmosphere, band));
  return { ...shape, blocks, layout: withoutPaintOn(layout, chosen, settings.gridType) };
}

/** The settings that shape a battlefield. */
export type BattlefieldShapeSettings = Pick<
  MapSettings,
  'makeup' | 'townStyle' | 'fieldSize' | 'fieldRelief' | 'fieldSeason' | 'seed' | 'gridType'
>;

/** A battlefield laid out from its settings, before anything is stood on it. */
export function battlefieldPlanOf(settings: BattlefieldShapeSettings): BattlefieldPlan {
  return planBattlefield({
    makeup: settings.makeup,
    townStyle: settings.townStyle,
    season: settings.fieldSeason,
    size: settings.fieldSize,
    relief: settings.fieldRelief,
    gridType: settings.gridType,
    seed: settings.seed,
  });
}

/** A battlefield with what stands on it, in the shape the other maps are built from. */
export interface BattlefieldMap {
  readonly plan: BattlefieldPlan;
  readonly layout: MapSize & { readonly relief: GroundRaster | null };
  readonly atmosphere: MapMood;
  readonly blocks: MapBlocks;
}

/** A battlefield as laid out, with what stands on it stood as the settings say. */
export function battlefieldMapOf(
  plan: BattlefieldPlan,
  settings: Pick<MapSettings, 'models' | 'sideZones' | 'slowGround' | 'climb'>
): BattlefieldMap {
  const { size, mood, blocks, ground } = buildBattlefield(plan, {
    models: settings.models,
    zones: settings.sideZones,
    costs: settings.slowGround,
  });
  return { plan, layout: { ...size, relief: ground }, atmosphere: mood, blocks: withClimb(blocks, settings.climb) };
}

/** A map laid out, whichever kind it is. */
export type MapPlan = DungeonPlan | FieldPlan | BattlefieldMap;

/** The map its settings make: a dungeon, open country or a battlefield. */
export function mapPlanOf(settings: MapSettings): MapPlan {
  if (settings.kind === 'battlefield') return battlefieldMapOf(battlefieldPlanOf(settings), settings);
  if (settings.kind === 'field') return fieldPlanOf(fieldShapeOf(settings), settings);
  return dungeonPlanOf({ ...settings, wallChosen: settings.wall !== null, floorChosen: settings.floor !== null });
}
