import type { TextureId } from '@axe/domain/media/texture-catalog';

/** The kinds the floors a map is painted with are offered by, in the order they are. */
export type FloorShelf = 'ground' | 'water' | 'stone' | 'indoor' | 'modern';

/** Every floor on the shelf it is offered on, the finest drawn first. */
export const FLOOR_SHELVES: readonly (readonly [FloorShelf, readonly TextureId[]])[] = [
  [
    'ground',
    [
      ...(['meadow', 'forest_litter', 'dirt_track', 'cave_floor', 'steppe', 'forest', 'packed_earth'] as const),
      ...(['black_soil', 'swamp_mud', 'gravel', 'desert', 'sand', 'rock', 'rock_moss', 'rubble_floor'] as const),
      ...(['slum_ground'] as const),
    ],
  ],
  ['water', ['sea', 'shallows', 'blue_ice', 'ice', 'lava_crust', 'lava', 'poison_pool']],
  [
    'stone',
    [
      ...(['cobble_street', 'flagstone_worn', 'flagstone_inlaid', 'mossy_flags', 'crypt_slabs'] as const),
      ...(['tomb_slabs', 'burial_cobbles', 'grave_slabs', 'black_slabs', 'basalt_floor', 'sewer_bricks'] as const),
      ...(['stone_paving_big', 'stone_paving_small', 'stone_paving_wet', 'stone_tile', 'moss_stone_floor'] as const),
      ...(['sandstone_floor', 'stone_mosaic', 'marble', 'brick', 'blood_stone', 'bone_floor', 'obsidian'] as const),
    ],
  ],
  ['indoor', ['oak_parquet', 'mine_planks', 'wood_plank', 'floor', 'felt', 'bar_terrazzo', 'neon_deck']],
  [
    'modern',
    [
      ...(['cracked_concrete', 'dock_concrete', 'asphalt', 'sidewalk', 'concrete_floor'] as const),
      ...(['warehouse_floor', 'rooftop', 'tar_roof', 'metal_grate', 'neon_floor', 'sf_road'] as const),
      ...(['sf_walkway', 'sf_rooftop'] as const),
    ],
  ],
];
