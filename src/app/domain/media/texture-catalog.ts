/** The tag on an image used as a pattern, which is how it is picked out of the pictures in storage. */
export const TEXTURE_IMAGE_TAG = 'テクスチャ';

/** Where the pictures of a folder are served from beside the page, each named by its file. */
function servedFrom<T extends string>(folder: string, ids: readonly T[]): Record<T, string> {
  return Object.fromEntries(ids.map((id) => [id, `assets/images/${folder}/${id}.webp`])) as Record<T, string>;
}

export const TEXTURE_IDS = [
  'black_soil',
  'brick',
  'desert',
  'floor',
  'forest',
  'gravel',
  'lava',
  'rock',
  'rock_moss',
  'sand',
  'sea',
  'shallows',
  'steppe',
  'stone_paving_big',
  'stone_paving_small',
  'stone_tile',
  'blood_stone',
  'bone_floor',
  'ice',
  'marble',
  'metal_grate',
  'moss_stone_floor',
  'obsidian',
  'packed_earth',
  'rubble_floor',
  'sandstone_floor',
  'stone_mosaic',
  'stone_paving_wet',
  'swamp_mud',
  'wood_plank',
  'poison_pool',
  'asphalt',
  'sidewalk',
  'concrete_floor',
  'neon_floor',
  'rooftop',
  'slum_ground',
  'felt',
  'warehouse_floor',
  'sf_road',
  'sf_walkway',
  'sf_rooftop',
  'tar_roof',
  'bar_terrazzo',
  'flagstone_worn',
  'flagstone_inlaid',
  'burial_cobbles',
  'grave_slabs',
  'basalt_floor',
  'mine_planks',
  'lava_crust',
  'black_slabs',
  'cave_floor',
  'blue_ice',
  'tomb_slabs',
  'mossy_flags',
  'crypt_slabs',
  'cracked_concrete',
  'sewer_bricks',
  'oak_parquet',
  'dock_concrete',
  'neon_deck',
  'meadow',
  'forest_litter',
  'dirt_track',
  'cobble_street',
] as const;

export type TextureId = (typeof TEXTURE_IDS)[number];

export const TEXTURE_ASSET_URLS: Record<TextureId, string> = servedFrom('tiles', TEXTURE_IDS);

/** How many cells of a map one tile of a floor covers where its fill is at its own size, and the floors drawn over more. */
const TILE_CELLS = 2;
const WIDE_TILE_CELLS = 8;
const WIDE_TILES: readonly TextureId[] = [
  'flagstone_worn',
  'flagstone_inlaid',
  'burial_cobbles',
  'grave_slabs',
  'basalt_floor',
  'mine_planks',
  'lava_crust',
  'black_slabs',
  'cave_floor',
  'blue_ice',
  'tomb_slabs',
  'mossy_flags',
  'crypt_slabs',
  'cracked_concrete',
  'sewer_bricks',
  'oak_parquet',
  'dock_concrete',
  'neon_deck',
  'meadow',
  'forest_litter',
  'dirt_track',
  'cobble_street',
];

/**
 * How many cells one tile of a floor covers at its own size: two, or as many as it was drawn over, for
 * one drawn wide so that it is long in coming round again.
 */
export function tileCellsOf(id: string): number {
  return (WIDE_TILES as readonly string[]).includes(id) ? WIDE_TILE_CELLS : TILE_CELLS;
}

export const TEXTURE_BASE_COLOR: Record<TextureId, string> = {
  black_soil: '#30261c',
  brick: '#9a5a40',
  desert: '#f7cc6c',
  floor: '#ba6d2b',
  forest: '#326e23',
  gravel: '#5a5959',
  lava: '#693d2d',
  rock: '#677072',
  rock_moss: '#5c6651',
  sand: '#e9b647',
  sea: '#1ec6cf',
  shallows: '#19bcbc',
  steppe: '#9bc00c',
  stone_paving_big: '#727679',
  stone_paving_small: '#676864',
  stone_tile: '#adb1ad',
  blood_stone: '#3c2c35',
  bone_floor: '#f5ede0',
  ice: '#32f7fc',
  marble: '#e5d5b0',
  metal_grate: '#343538',
  moss_stone_floor: '#5e633e',
  obsidian: '#09121e',
  packed_earth: '#9e5415',
  rubble_floor: '#787e82',
  sandstone_floor: '#eacb9d',
  stone_mosaic: '#8f755d',
  stone_paving_wet: '#4e728c',
  swamp_mud: '#4f1f06',
  wood_plank: '#ae5a07',
  poison_pool: '#107d0e',
  asphalt: '#393c44',
  sidewalk: '#b1adae',
  concrete_floor: '#808380',
  neon_floor: '#1d2236',
  rooftop: '#686b6b',
  slum_ground: '#7e603c',
  felt: '#006f2a',
  warehouse_floor: '#888e8e',
  sf_road: '#242a39',
  sf_walkway: '#7c8999',
  sf_rooftop: '#474e59',
  tar_roof: '#424446',
  bar_terrazzo: '#312f34',
  flagstone_worn: '#5d4f3d',
  flagstone_inlaid: '#4d4537',
  burial_cobbles: '#433c2f',
  grave_slabs: '#514f45',
  basalt_floor: '#2a211d',
  mine_planks: '#352417',
  lava_crust: '#68240c',
  black_slabs: '#231a1c',
  cave_floor: '#7a6a55',
  blue_ice: '#6fa6c4',
  tomb_slabs: '#ac8248',
  mossy_flags: '#62684e',
  crypt_slabs: '#7d7b75',
  cracked_concrete: '#6b6a63',
  sewer_bricks: '#4a453d',
  oak_parquet: '#6b4a32',
  dock_concrete: '#5c5d5c',
  neon_deck: '#292431',
  meadow: '#6c7a35',
  forest_litter: '#634d2f',
  dirt_track: '#6c5538',
  cobble_street: '#625e4c',
};

/** Whether a stored value names one of the bundled floor textures. */
export function isTextureId(value: string): value is TextureId {
  return (TEXTURE_IDS as readonly string[]).includes(value);
}

export const WALL_TEXTURE_IDS = [
  'wall_ashlar',
  'wall_bone',
  'wall_brick',
  'wall_cave_rock',
  'wall_earth',
  'wall_ice',
  'wall_metal',
  'wall_mossy_stone',
  'wall_obsidian',
  'wall_rubble',
  'wall_sandstone',
  'wall_timber',
  'wall_concrete',
  'wall_neon',
  'wall_corrugated',
  'wall_facade',
  'wall_facade_concrete',
  'wall_sf_glass',
  'wall_sf_panel',
  'wall_brick_tenement',
  'wall_brownstone',
  'wall_warehouse',
  'container_red',
  'container_blue',
  'container_green',
  'cactus_skin',
  'wall_sewer_brick',
  'wall_bar_brick',
  'wall_tower_glass',
  'wall_tower_banded',
  'wall_tower_concrete',
  'wall_tower_stone',
  'wall_tower_tile',
  'wall_tower_flats',
  'wall_sf_neon',
  'wall_neon_bar',
] as const;

export type WallTextureId = (typeof WALL_TEXTURE_IDS)[number];

export const WALL_TEXTURE_ASSET_URLS: Record<WallTextureId, string> = servedFrom('walls', WALL_TEXTURE_IDS);

/** The floor tile a wall shows on its top and bottom, seen from above. */
export const WALL_TOP_TEXTURE: Record<WallTextureId, TextureId> = {
  wall_ashlar: 'stone_paving_big',
  wall_bone: 'bone_floor',
  wall_brick: 'brick',
  wall_cave_rock: 'rock',
  wall_earth: 'black_soil',
  wall_ice: 'ice',
  wall_metal: 'metal_grate',
  wall_mossy_stone: 'moss_stone_floor',
  wall_obsidian: 'obsidian',
  wall_rubble: 'gravel',
  wall_sandstone: 'sandstone_floor',
  wall_timber: 'floor',
  wall_concrete: 'concrete_floor',
  wall_neon: 'metal_grate',
  wall_corrugated: 'metal_grate',
  wall_facade: 'rooftop',
  wall_facade_concrete: 'rooftop',
  wall_sf_glass: 'sf_rooftop',
  wall_sf_panel: 'sf_rooftop',
  wall_brick_tenement: 'tar_roof',
  wall_brownstone: 'tar_roof',
  wall_warehouse: 'rooftop',
  container_red: 'metal_grate',
  container_blue: 'metal_grate',
  container_green: 'metal_grate',
  cactus_skin: 'steppe',
  wall_sewer_brick: 'moss_stone_floor',
  wall_bar_brick: 'metal_grate',
  wall_tower_glass: 'rooftop',
  wall_tower_banded: 'rooftop',
  wall_tower_concrete: 'rooftop',
  wall_tower_stone: 'rooftop',
  wall_tower_tile: 'rooftop',
  wall_tower_flats: 'rooftop',
  wall_sf_neon: 'sf_rooftop',
  wall_neon_bar: 'tar_roof',
};

export const WALL_TEXTURE_BASE_COLOR: Record<WallTextureId, string> = {
  wall_ashlar: '#746160',
  wall_bone: '#f2eae2',
  wall_brick: '#ca3b16',
  wall_cave_rock: '#714625',
  wall_earth: '#803b01',
  wall_ice: '#19ddf5',
  wall_metal: '#2b434a',
  wall_mossy_stone: '#4a694c',
  wall_obsidian: '#252d3d',
  wall_rubble: '#9d4623',
  wall_sandstone: '#f7cea4',
  wall_timber: '#742f07',
  wall_concrete: '#a6a7a1',
  wall_neon: '#212230',
  wall_corrugated: '#656e68',
  wall_facade: '#5c8ea8',
  wall_facade_concrete: '#888c8a',
  wall_sf_glass: '#0d1f2d',
  wall_sf_panel: '#c6c8d2',
  wall_brick_tenement: '#7d584c',
  wall_brownstone: '#5e4c3f',
  wall_warehouse: '#9299a1',
  container_red: '#a22d24',
  container_blue: '#224c90',
  container_green: '#2e7241',
  cactus_skin: '#1d6411',
  wall_sewer_brick: '#2f2110',
  wall_bar_brick: '#262026',
  wall_tower_glass: '#5f7b88',
  wall_tower_banded: '#707c7f',
  wall_tower_concrete: '#8b918f',
  wall_tower_stone: '#9e9680',
  wall_tower_tile: '#947460',
  wall_tower_flats: '#a9a9a4',
  wall_sf_neon: '#3e495c',
  wall_neon_bar: '#573e5c',
};

/** Whether a stored value names one of the bundled wall textures. */
export function isWallTextureId(value: string): value is WallTextureId {
  return (WALL_TEXTURE_IDS as readonly string[]).includes(value);
}

/**
 * Walls that belong to one thing rather than to the walls of a place.
 *
 * A cactus is green because it is a cactus, and a shipping container is red or blue because it
 * came off a ship that way. The material a map is dressed in has no business with either,
 * however the picture is shelved.
 */
export const PROP_OWN_WALL_TEXTURE_IDS: readonly WallTextureId[] = [
  'cactus_skin',
  'container_red',
  'container_blue',
  'container_green',
];

/** Whether a wall texture belongs to one kind of prop, and so is never offered as the walls of a whole map. */
export function isPropOwnWallTextureId(value: string): boolean {
  return (PROP_OWN_WALL_TEXTURE_IDS as readonly string[]).includes(value);
}

export const DUNGEON_PROP_IDS = [
  'door_iron_grate',
  'door_saloon',
  'door_shutter',
  'door_steel',
  'door_stone',
  'door_wood',
  'ladder_up',
  'stair_down',
  'stair_spiral',
  'stair_up',
] as const;

export type DungeonPropId = (typeof DUNGEON_PROP_IDS)[number];

export const DUNGEON_PROP_ASSET_URLS: Record<DungeonPropId, string> = servedFrom('dungeon', DUNGEON_PROP_IDS);

export const DUNGEON_PROP_BASE_COLOR: Record<DungeonPropId, string> = {
  door_iron_grate: '#323336',
  door_saloon: '#5a3c25',
  door_shutter: '#636567',
  door_steel: '#4a4d51',
  door_stone: '#4f4e4c',
  door_wood: '#594532',
  ladder_up: '#535150',
  stair_down: '#4c4b49',
  stair_spiral: '#5a5856',
  stair_up: '#4c4b49',
};
