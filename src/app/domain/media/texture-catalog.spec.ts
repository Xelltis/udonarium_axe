import { existsSync } from 'node:fs';

import {
  DUNGEON_PROP_ASSET_URLS,
  DUNGEON_PROP_BASE_COLOR,
  DUNGEON_PROP_IDS,
  isTextureId,
  isWallTextureId,
  TEXTURE_ASSET_URLS,
  TEXTURE_BASE_COLOR,
  TEXTURE_IDS,
  TEXTURE_IMAGE_TAG,
  tileCellsOf,
  WALL_TEXTURE_ASSET_URLS,
  WALL_TEXTURE_BASE_COLOR,
  WALL_TEXTURE_IDS,
  WALL_TOP_TEXTURE,
} from '@axe/domain/media/texture-catalog';
import { describe, expect, it } from 'vitest';

const ALL_URLS = [
  ...Object.values(TEXTURE_ASSET_URLS),
  ...Object.values(WALL_TEXTURE_ASSET_URLS),
  ...Object.values(DUNGEON_PROP_ASSET_URLS),
];

describe('isTextureId', () => {
  it('accepts every built-in id and rejects others', () => {
    for (const id of TEXTURE_IDS) expect(isTextureId(id)).toBe(true);
    expect(isTextureId('image:abc')).toBe(false);
    expect(isTextureId('nope')).toBe(false);
    expect(isTextureId('grass')).toBe(false);
  });
});

describe('the texture catalog', () => {
  it('keeps the original sixteen at the head of the list', () => {
    expect(TEXTURE_IDS.slice(0, 16)).toEqual([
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
    ]);
  });

  it('has a base color for every id', () => {
    for (const id of TEXTURE_IDS) {
      expect(TEXTURE_BASE_COLOR[id]).toMatch(/^#[0-9a-fA-F]{6}$/);
    }
  });

  it('lays a tile over two cells, and one drawn wide over the cells it was drawn over', () => {
    expect(TEXTURE_IDS.filter((id) => tileCellsOf(id) !== 2)).toEqual([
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
      'asphalt_road',
      'city_pavement',
      'ward_tiles',
      'office_carpet',
      'home_planks',
      'checker_tiles',
      'fine_gravel',
      'snow_field',
      'sand_ripples',
      'marsh_ground',
      'rocky_ground',
      'castle_flags',
      'great_hall',
      'ship_deck',
      'hex_deck',
      'grate_deck',
      'clean_floor',
      'lunar_dust',
      'red_desert',
      'tatami',
      'raked_gravel',
      'gym_floor',
      'school_corridor',
      'school_yard',
      'veranda_boards',
      'moss_ground',
      'black_pebbles',
      'garden_gutter',
      'shrine_paving',
      'ship_planks',
      'deck_planks',
      'terracotta_tiles',
      'earth_floor',
      'packed_snow',
      'deep_snow',
      'raw_planks',
      'split_bamboo',
      'coral_sand',
      'shop_flags',
      'sooty_floor',
      'lozenge_parquet',
      'white_shopfloor',
      'star_mosaic',
      'crimson_carpet',
      'rotten_planks',
      'worn_tatami',
      'chipped_checker',
      'temple_paving',
      'jungle_soil',
      'root_litter',
    ]);
    expect(tileCellsOf('flagstone_worn')).toBe(8);
    expect(tileCellsOf('nope')).toBe(2);
  });

  it('maps every id to its webp asset url', () => {
    for (const id of TEXTURE_IDS) {
      expect(TEXTURE_ASSET_URLS[id]).toBe(`assets/images/tiles/${id}.webp`);
    }
  });

  it('leaves the leading dot off every url', () => {
    // ImageStorage keys a bundled picture by its url, so './x' and 'x' would become two entries for one file.
    for (const url of ALL_URLS) {
      expect(url.startsWith('.')).toBe(false);
    }
  });

  it('points every url at a file that is really there', () => {
    for (const url of ALL_URLS) {
      expect(existsSync(`src/${url}`)).toBe(true);
    }
  });

  it('names the tag that marks a picture as a pattern', () => {
    expect(TEXTURE_IMAGE_TAG).toBe('テクスチャ');
  });
});

describe('the wall catalog', () => {
  it('has a url, a colour and a top for every wall', () => {
    for (const id of WALL_TEXTURE_IDS) {
      expect(WALL_TEXTURE_ASSET_URLS[id]).toBe(`assets/images/walls/${id}.webp`);
      expect(WALL_TEXTURE_BASE_COLOR[id]).toMatch(/^#[0-9a-fA-F]{6}$/);
      expect(TEXTURE_IDS).toContain(WALL_TOP_TEXTURE[id]);
    }
  });

  it('tells a wall from a floor', () => {
    for (const id of WALL_TEXTURE_IDS) expect(isWallTextureId(id)).toBe(true);
    for (const id of TEXTURE_IDS) expect(isWallTextureId(id)).toBe(false);
    expect(isWallTextureId('nope')).toBe(false);
  });
});

describe('the dungeon props', () => {
  it('has a url and a colour for every door and stair', () => {
    for (const id of DUNGEON_PROP_IDS) {
      expect(DUNGEON_PROP_ASSET_URLS[id]).toBe(`assets/images/dungeon/${id}.webp`);
      expect(DUNGEON_PROP_BASE_COLOR[id]).toMatch(/^#[0-9a-fA-F]{6}$/);
    }
  });
});
