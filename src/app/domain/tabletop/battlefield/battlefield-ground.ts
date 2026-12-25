import type { TextureId } from '@axe/domain/media/texture-catalog';

/** Every kind of ground a cell of a battlefield may be, one to a cell. */
export const BATTLEFIELD_GROUND_IDS = [
  'plain',
  'road',
  'street',
  'plaza',
  'court',
  'gate',
  'bridge',
  'pier',
  'sand',
  'forest',
  'hill',
  'mountain',
  'peak',
  'shallows',
  'river',
  'lake',
  'sea',
  'house',
  'rampart',
  'fixture',
] as const;

export type BattlefieldGroundId = (typeof BATTLEFIELD_GROUND_IDS)[number];

/** What a kind of ground is to cross, and the colour a plan of the board shows it in. */
export interface BattlefieldGroundRule {
  /** What entering a cell of it costs over plain footing. */
  readonly extraCost: number;
  /** Whether nothing may enter it at all, as a house or the top of a mountain. */
  readonly barred: boolean;
  /** The colour a plan of the board and its legend show it in. */
  readonly color: string;
}

/** What water too deep to wade costs over plain footing: as dear as a table lets ground be. */
const DEEP_WATER_COST = 9;

/** The rules of every kind of ground, the one place any of them is looked up. */
export const BATTLEFIELD_GROUNDS: Readonly<Record<BattlefieldGroundId, BattlefieldGroundRule>> = {
  plain: { extraCost: 0, barred: false, color: '#8fbf5a' },
  road: { extraCost: 0, barred: false, color: '#cfa873' },
  street: { extraCost: 0, barred: false, color: '#b9b4a8' },
  plaza: { extraCost: 0, barred: false, color: '#d8cfba' },
  court: { extraCost: 0, barred: false, color: '#c9c2b0' },
  gate: { extraCost: 0, barred: false, color: '#9a6b3c' },
  bridge: { extraCost: 0, barred: false, color: '#9a6b3c' },
  pier: { extraCost: 0, barred: false, color: '#b07d48' },
  sand: { extraCost: 0, barred: false, color: '#ead9a0' },
  forest: { extraCost: 1, barred: false, color: '#3f7d3c' },
  hill: { extraCost: 1, barred: false, color: '#b7a45c' },
  mountain: { extraCost: 2, barred: false, color: '#8b7b6b' },
  peak: { extraCost: 0, barred: true, color: '#5f554c' },
  shallows: { extraCost: 1, barred: false, color: '#7cc7d6' },
  river: { extraCost: DEEP_WATER_COST, barred: false, color: '#3f8fc4' },
  lake: { extraCost: DEEP_WATER_COST, barred: false, color: '#3583bd' },
  sea: { extraCost: DEEP_WATER_COST, barred: false, color: '#2f77b5' },
  house: { extraCost: 0, barred: true, color: '#b5493a' },
  rampart: { extraCost: 0, barred: true, color: '#6d7178' },
  fixture: { extraCost: 0, barred: true, color: '#5fb3d4' },
};

/** Whether a piece walks over the ground as an army does: neither shut out of it nor left to swim. */
export function isWalkedGround(ground: BattlefieldGroundId): boolean {
  const rule = BATTLEFIELD_GROUNDS[ground];
  return !rule.barred && rule.extraCost < DEEP_WATER_COST;
}

/** The towns a battlefield may be built with, the first unless asked otherwise. */
export const BATTLEFIELD_TOWN_STYLE_IDS = ['tiled', 'modern', 'sf'] as const;

export type BattlefieldTownStyleId = (typeof BATTLEFIELD_TOWN_STYLE_IDS)[number];

/**
 * The picture each kind of ground of green country is painted with. What stands on a cell is painted as the
 * ground round it, and what is worn into the plain, a road or the floor of a wood, as the plain under it.
 */
const TEXTURES: Readonly<Record<BattlefieldGroundId, TextureId>> = {
  plain: 'steppe',
  road: 'steppe',
  street: 'stone_paving_small',
  plaza: 'stone_tile',
  court: 'flagstone_worn',
  gate: 'wood_plank',
  bridge: 'wood_plank',
  pier: 'wood_plank',
  sand: 'sand',
  forest: 'steppe',
  hill: 'steppe',
  mountain: 'gravel',
  peak: 'gravel',
  shallows: 'shallows',
  river: 'gravel',
  lake: 'sea',
  sea: 'sea',
  house: 'stone_paving_small',
  rampart: 'flagstone_worn',
  fixture: 'stone_tile',
};

/** What a town of tarmac or of the future paves its own ground with, in place of the stone of a tiled one. */
const TOWN_TEXTURES: Readonly<
  Record<BattlefieldTownStyleId, Readonly<Partial<Record<BattlefieldGroundId, TextureId>>>>
> = {
  tiled: {},
  modern: { road: 'asphalt', street: 'asphalt', house: 'sidewalk', plaza: 'sidewalk', fixture: 'sidewalk' },
  sf: { road: 'sf_road', street: 'sf_road', house: 'sf_walkway', plaza: 'sf_walkway', fixture: 'sf_walkway' },
};

/** The picture a kind of ground is painted with where the towns are of a style, on land with pictures of its own. */
export function battlefieldTexture(
  ground: BattlefieldGroundId,
  style: BattlefieldTownStyleId,
  land: Readonly<Partial<Record<BattlefieldGroundId, TextureId>>> = {}
): TextureId {
  return TOWN_TEXTURES[style][ground] ?? land[ground] ?? TEXTURES[ground];
}
