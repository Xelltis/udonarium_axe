import type { TextureId } from '@axe/domain/media/texture-catalog';

/** The kinds the floors a map is painted with are offered by, in the order they are. */
export type FloorShelf = 'ground' | 'water' | 'stone' | 'indoor' | 'modern' | 'space';

/** Every floor on the shelf it is offered on, the finest drawn first. */
export const FLOOR_SHELVES: readonly (readonly [FloorShelf, readonly TextureId[]])[] = [
  [
    'ground',
    [
      ...(['meadow', 'forest_litter', 'dirt_track', 'rocky_ground', 'marsh_ground'] as const),
      ...(['snow_field', 'packed_snow', 'deep_snow', 'coral_sand'] as const),
      ...(['sand_ripples', 'fine_gravel', 'cave_floor', 'steppe', 'forest', 'packed_earth'] as const),
      ...(['black_soil', 'swamp_mud', 'gravel', 'desert', 'sand', 'rock', 'rock_moss', 'rubble_floor'] as const),
      ...([
        'school_yard',
        'raked_gravel',
        'moss_ground',
        'black_pebbles',
        'slum_ground',
        'jungle_soil',
        'root_litter',
      ] as const),
    ],
  ],
  ['water', ['sea', 'shallows', 'blue_ice', 'ice', 'lava_crust', 'lava', 'poison_pool']],
  [
    'stone',
    [
      ...([
        'castle_flags',
        'cobble_street',
        'flagstone_worn',
        'flagstone_inlaid',
        'mossy_flags',
        'crypt_slabs',
      ] as const),
      ...(['tomb_slabs', 'burial_cobbles', 'grave_slabs', 'black_slabs', 'basalt_floor', 'sewer_bricks'] as const),
      ...(['stone_paving_big', 'stone_paving_small', 'stone_paving_wet', 'stone_tile', 'moss_stone_floor'] as const),
      ...(['shrine_paving', 'garden_gutter', 'shop_flags', 'temple_paving'] as const),
      ...([
        'sandstone_floor',
        'terracotta_tiles',
        'stone_mosaic',
        'marble',
        'brick',
        'blood_stone',
        'bone_floor',
        'obsidian',
      ] as const),
    ],
  ],
  [
    'indoor',
    [
      ...([
        'home_planks',
        'oak_parquet',
        'lozenge_parquet',
        'crimson_carpet',
        'rotten_planks',
        'worn_tatami',
        'chipped_checker',
        'great_hall',
        'checker_tiles',
        'office_carpet',
        'ward_tiles',
        'star_mosaic',
      ] as const),
      ...([
        'tatami',
        'veranda_boards',
        'ship_planks',
        'deck_planks',
        'raw_planks',
        'split_bamboo',
        'earth_floor',
        'sooty_floor',
        'gym_floor',
        'school_corridor',
      ] as const),
      ...(['mine_planks', 'wood_plank', 'floor', 'felt', 'bar_terrazzo', 'neon_deck'] as const),
    ],
  ],
  [
    'modern',
    [
      ...([
        'asphalt_road',
        'city_pavement',
        'cracked_concrete',
        'dock_concrete',
        'asphalt',
        'sidewalk',
        'concrete_floor',
        'white_shopfloor',
      ] as const),
      ...(['warehouse_floor', 'rooftop', 'tar_roof', 'metal_grate', 'neon_floor'] as const),
    ],
  ],
  [
    'space',
    [
      ...(['ship_deck', 'hex_deck', 'grate_deck', 'clean_floor', 'lunar_dust', 'red_desert'] as const),
      ...(['sf_road', 'sf_walkway', 'sf_rooftop'] as const),
    ],
  ],
];

const STONE_FLOORS: ReadonlySet<string> = new Set(FLOOR_SHELVES.find(([shelf]) => shelf === 'stone')![1]);

/** Whether a floor is one of stone, by what it is laid with. */
export function isStoneFloor(textureId: string): boolean {
  return STONE_FLOORS.has(textureId);
}
