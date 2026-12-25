import type { TextureId, WallTextureId } from '@axe/domain/media/texture-catalog';
import type { RoofThingId } from '@axe/domain/tabletop/field/town-buildings';

/**
 * The 3D models bundled with the app that a town can be built of: a kit for each facade, whose parts, each
 * a cell wide and a storey tall, the table lays round and up a building of any size; and what stands on a roof.
 */
export const TOWN_MODEL_IDS = [
  'town_office',
  'town_concrete',
  'town_roundGlass',
  'town_tile',
  'town_mansion',
  'town_stone',
  'town_sfGlass',
  'town_sfPanel',
  'town_sfNeon',
  'town_brick',
  'town_brownstone',
  'town_shack',
  'roof_plant',
  'roof_tank',
  'roof_stair',
  'roof_cistern',
  'roof_antenna',
  'roof_chiller',
  'roof_solar',
  'roof_billboard',
  'roof_billboardCoffee',
  'roof_hologram',
  'roof_helipad',
  'roof_garden',
] as const;

export type TownModelId = (typeof TOWN_MODEL_IDS)[number];

/** Whether a bundled model's name is one of a town's. */
export function isTownModel(id: string): id is TownModelId {
  return (TOWN_MODEL_IDS as readonly string[]).includes(id);
}

/** Where a bundled piece of a town's bytes are served from, beside the page. */
export function townModelUrl(id: TownModelId): string {
  return `assets/models/town/${id}.glb`;
}

/** The kit a building is built of, by the facade it wears: the same picture, with what it shows built out of it. */
export const TOWN_KITS: Readonly<Partial<Record<WallTextureId, TownModelId>>> = {
  wall_tower_glass: 'town_office',
  wall_tower_banded: 'town_roundGlass',
  wall_tower_concrete: 'town_concrete',
  wall_tower_stone: 'town_stone',
  wall_tower_tile: 'town_tile',
  wall_tower_flats: 'town_mansion',
  wall_facade: 'town_office',
  wall_facade_concrete: 'town_concrete',
  wall_sf_glass: 'town_sfGlass',
  wall_sf_panel: 'town_sfPanel',
  wall_sf_neon: 'town_sfNeon',
  wall_brick_tenement: 'town_brick',
  wall_brownstone: 'town_brownstone',
  wall_corrugated: 'town_shack',
};

/** What a thing on a roof is drawn as: the models there are of it, how tall it stands in cells, and what it is dressed in as a block. */
export interface RoofThingLook {
  readonly models: readonly TownModelId[];
  readonly height: number;
  /** How tall it is as a block, where that is lower than its model: a garden is its beds, without what grows in them. */
  readonly asBlock?: number;
  /** How much of its cells it covers as a block, from 0 to 1; its model is laid over the whole of them. */
  readonly fill: number;
  readonly skin: TextureId;
}

/** Steel off the ground shelf, so a building material chosen for the town leaves it alone. */
const STEEL = 'metal_grate';

export const ROOF_THING_LOOKS: Readonly<Record<RoofThingId, RoofThingLook>> = {
  plant: { models: ['roof_plant'], height: 0.56, fill: 0.7, skin: STEEL },
  stair: { models: ['roof_stair'], height: 0.82, fill: 0.76, skin: 'concrete_floor' },
  tank: { models: ['roof_cistern'], height: 0.95, fill: 0.76, skin: STEEL },
  tub: { models: ['roof_tank'], height: 0.7, fill: 0.58, skin: 'wood_plank' },
  antenna: { models: ['roof_antenna'], height: 1.8, fill: 0.2, skin: STEEL },
  chiller: { models: ['roof_chiller'], height: 0.5, fill: 0.8, skin: STEEL },
  solar: { models: ['roof_solar'], height: 0.5, asBlock: 0.16, fill: 0.9, skin: STEEL },
  billboard: { models: ['roof_billboard', 'roof_billboardCoffee'], height: 1.32, fill: 0.94, skin: STEEL },
  hologram: { models: ['roof_hologram'], height: 1.32, fill: 0.94, skin: STEEL },
  helipad: { models: ['roof_helipad'], height: 0.33, fill: 0.94, skin: STEEL },
  garden: { models: ['roof_garden'], height: 0.9, asBlock: 0.12, fill: 0.94, skin: 'steppe' },
};
