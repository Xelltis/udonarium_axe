import type { TextureId, WallTextureId } from '@axe/domain/media/texture-catalog';

/**
 * The 3D models a battlefield is stood with beyond those the fields and settlements already bundle.
 * Each is looked for by this name when a board is built, and what has no model yet is built of blocks.
 */
export const BATTLEFIELD_MODEL_IDS = [
  'house_small',
  'house_long',
  'house_large',
  'shop_front',
  'inn_house',
  'church_steeple',
  'grove_single',
  'grove_quad',
  'bridge_wood',
  'pier_wood',
  'mount_crag',
  'mount_low',
  'mount_high',
  'mount_great',
] as const;

export type BattlefieldModelId = (typeof BATTLEFIELD_MODEL_IDS)[number];

/** How a model is made to be drawn on the block that stands for it. */
export type BattlefieldModelFit =
  /** Stretched to its block, as a building is to its lot. */
  | 'stretch'
  /** One copy to each cell of its block at the size it was made, however thin the block. */
  | 'tile';

/** How large a model is made, in cells, and which way it is made to lie. */
export interface BattlefieldModelMade {
  readonly wide: number;
  readonly deep: number;
  readonly tall: number;
  readonly fit: BattlefieldModelFit;
  /**
   * Which way it is made: with its front to the south, as every bundled building is, or lying from west
   * to east, as a run of something laid along a row is.
   */
  readonly lies: 'facesSouth' | 'westToEast';
}

/**
 * The measures each model is made to, which its block is laid to in turn. The groves of a season, where
 * there are any, are made to those of the ordinary ones (see `battlefieldGroves`).
 */
export const BATTLEFIELD_MODEL_SIZES: Readonly<Record<BattlefieldModelId, BattlefieldModelMade>> = {
  house_small: { wide: 2, deep: 2, tall: 1.9, fit: 'stretch', lies: 'facesSouth' },
  house_long: { wide: 3, deep: 2, tall: 1.9, fit: 'stretch', lies: 'facesSouth' },
  house_large: { wide: 3, deep: 3, tall: 2.4, fit: 'stretch', lies: 'facesSouth' },
  shop_front: { wide: 2, deep: 2, tall: 2, fit: 'stretch', lies: 'facesSouth' },
  inn_house: { wide: 3, deep: 3, tall: 2.8, fit: 'stretch', lies: 'facesSouth' },
  church_steeple: { wide: 3, deep: 3, tall: 3.8, fit: 'stretch', lies: 'facesSouth' },
  grove_single: { wide: 1, deep: 1, tall: 1.3, fit: 'tile', lies: 'facesSouth' },
  grove_quad: { wide: 2, deep: 2, tall: 1.4, fit: 'tile', lies: 'facesSouth' },
  bridge_wood: { wide: 1, deep: 1, tall: 0.35, fit: 'tile', lies: 'westToEast' },
  pier_wood: { wide: 1, deep: 1, tall: 0.3, fit: 'tile', lies: 'westToEast' },
  mount_crag: { wide: 1, deep: 1, tall: 0.95, fit: 'stretch', lies: 'facesSouth' },
  mount_low: { wide: 2, deep: 2, tall: 1.6, fit: 'stretch', lies: 'facesSouth' },
  mount_high: { wide: 3, deep: 3, tall: 2.5, fit: 'stretch', lies: 'facesSouth' },
  mount_great: { wide: 4, deep: 4, tall: 3.4, fit: 'stretch', lies: 'facesSouth' },
};

/** What a building of a town may be. A cottage is a house of one cell, which only a board of hexes has. */
export const BATTLEFIELD_BUILDING_KINDS = [
  'houseSmall',
  'houseLong',
  'houseLarge',
  'cottage',
  'shop',
  'inn',
  'church',
] as const;

export type BattlefieldBuildingKind = (typeof BATTLEFIELD_BUILDING_KINDS)[number];

/** What a building is drawn as, and what it is built of where it has no model: a box the colour of its roof. */
export interface BattlefieldBuildingLook {
  readonly model: BattlefieldModelId;
  /** How tall it stands, in cells. */
  readonly tall: number;
  readonly side: WallTextureId;
  readonly roof: TextureId;
  /** The colour of its roof, which a plan of the board shows it in. */
  readonly color: string;
}

/** The look of each building of a tiled town. */
export const BATTLEFIELD_BUILDING_LOOKS: Readonly<Record<BattlefieldBuildingKind, BattlefieldBuildingLook>> = {
  houseSmall: lookOf('house_small', 'wall_timber', 'brick', '#b5493a'),
  houseLong: lookOf('house_long', 'wall_timber', 'brick', '#b5493a'),
  houseLarge: lookOf('house_large', 'wall_timber', 'brick', '#b5493a'),
  cottage: { ...lookOf('house_small', 'wall_timber', 'brick', '#b5493a'), tall: 1.2 },
  shop: lookOf('shop_front', 'wall_timber', 'wood_plank', '#c98a2b'),
  inn: lookOf('inn_house', 'wall_brick', 'floor', '#a8632f'),
  church: lookOf('church_steeple', 'wall_ashlar', 'stone_tile', '#6a63b5'),
};

function lookOf(
  model: BattlefieldModelId,
  side: WallTextureId,
  roof: TextureId,
  color: string
): BattlefieldBuildingLook {
  return { model, tall: BATTLEFIELD_MODEL_SIZES[model].tall, side, roof, color };
}
