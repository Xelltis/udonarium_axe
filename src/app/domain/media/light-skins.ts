import { BUNDLED_LIGHT_MODELS, type BundledLightModel } from '@axe/core/storage/bundled-models';

export const LIGHT_IMAGE_TAG = '光源';

export const LIGHT_SKIN_IDS = [
  'light_campfire',
  'light_torch',
  'light_sconce',
  'light_lamp',
  'light_stand',
  'light_brazier',
  'light_lantern',
  'light_candle',
  'light_chandelier',
  'light_neon',
  'light_streetlamp',
  'light_fluorescent',
  'light_neon_pole',
] as const;

export type LightSkinId = (typeof LIGHT_SKIN_IDS)[number];

export const LIGHT_SKIN_ASSET_URLS: Record<LightSkinId, string> = {
  light_campfire: 'assets/images/lights/light_campfire.webp',
  light_torch: 'assets/images/lights/light_torch.webp',
  light_sconce: 'assets/images/lights/light_sconce.webp',
  light_lamp: 'assets/images/lights/light_lamp.webp',
  light_stand: 'assets/images/lights/light_stand.webp',
  light_brazier: 'assets/images/lights/light_brazier.webp',
  light_lantern: 'assets/images/lights/light_lantern.webp',
  light_candle: 'assets/images/lights/light_candle.webp',
  light_chandelier: 'assets/images/lights/light_chandelier.webp',
  light_neon: 'assets/images/lights/light_neon.webp',
  light_streetlamp: 'assets/images/lights/light_streetlamp.webp',
  light_fluorescent: 'assets/images/lights/light_fluorescent.webp',
  light_neon_pole: 'assets/images/lights/light_neon_pole.webp',
};

/**
 * How tall each light burning with a fire stands as a 3D model, its flame left out, in cells: as tall
 * as it is made, a unit of it a cell.
 */
const LIGHT_MODEL_HEIGHTS: Record<BundledLightModel, number> = {
  light_brazier: 0.529,
  light_campfire: 0.286,
  light_sconce: 0.709,
  light_torch: 0.719,
};

/** How far behind its middle the flat back of a light made to hang on a wall is, in cells; none for one that has no back. */
const LIGHT_MODEL_BACKS: Partial<Record<BundledLightModel, number>> = { light_sconce: 0.172 };

/** A 3D model a light is drawn as, and how tall it stands without its flame, in cells. */
export interface LightModel {
  readonly identifier: string;
  readonly heightCells: number;
  /** For one made to hang on a wall, how far behind its middle its flat back is, in cells. */
  readonly backCells?: number;
}

const MODEL_OF_PICTURE: ReadonlyMap<string, LightModel> = new Map(
  (Object.keys(BUNDLED_LIGHT_MODELS) as BundledLightModel[]).map((skin) => [
    LIGHT_SKIN_ASSET_URLS[skin],
    {
      identifier: BUNDLED_LIGHT_MODELS[skin],
      heightCells: LIGHT_MODEL_HEIGHTS[skin],
      ...(LIGHT_MODEL_BACKS[skin] === undefined ? {} : { backCells: LIGHT_MODEL_BACKS[skin] }),
    },
  ])
);

/**
 * The 3D model made after a picture a light wears, by the picture's identifier, or null for a picture
 * none is made after: one of a room's own, or of a light that burns with no fire.
 */
export function lightModelOf(pictureIdentifier: string): LightModel | null {
  return MODEL_OF_PICTURE.get(pictureIdentifier) ?? null;
}
