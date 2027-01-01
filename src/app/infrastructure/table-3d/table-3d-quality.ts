/** How much a seat's screen spends on drawing the table. */
export type Table3dQuality = 'high' | 'standard' | 'light';

/** A seat's own choice: one of the qualities, or left to the screen. */
export type Table3dQualitySetting = Table3dQuality | 'auto';

/** The choices a seat has, in the order they are offered. */
export const TABLE_3D_QUALITY_SETTINGS: readonly Table3dQualitySetting[] = ['auto', 'high', 'standard', 'light'];

/** What each quality draws. */
export interface Table3dQualityPlan {
  /** How many lights at most cast shadows; the rest light without them. */
  readonly shadowedLights: number;
  /** Whether the sun and the moon throw shadows. */
  readonly skyShadows: boolean;
  /**
   * Whether the corners are shaded from the scene's depths. Off at every quality: worked out at the
   * table's scale, the shading darkened a flat board from a distance on, in a band across it.
   */
  readonly ambientOcclusion: boolean;
  readonly bloom: boolean;
  /**
   * How much of what a model's materials were made of is drawn: their metal, their roughness and their
   * bumps, or their colour and picture alone, lit evenly.
   */
  readonly modelDetail: 'full' | 'plain';
  /**
   * The longest side a picture a model wears is drawn at, in pixels: one larger is brought down to it as the model is
   * read, its file left as it is. A figure's alone takes 16 MB of the graphics card at the size they are commonly made.
   */
  readonly modelPicturePx: number;
  /** Whether a model plays the motion it stands in, rather than holds its first pose. */
  readonly standingMotion: boolean;
  /**
   * The longest side a picture laid on the floor is drawn at, in pixels: one larger is drawn brought
   * down to it, its file left as it is.
   */
  readonly floorPicturePx: number;
  /**
   * How the effects laid on the pieces' pictures are drawn, on the pictures and on the pieces' models:
   * moving with every frame, an edge glowing round a picture read from twelve points round each point
   * of it, or moving thirty times a second, the edge read from four and fainter.
   */
  readonly pictureEffects: 'full' | 'light';
  /**
   * How much of the weather is drawn: all of it, or half of what is in the air, two sheets of fog at
   * the most, no splashes where the rain lands and nothing shown in the puddles.
   */
  readonly weather: 'full' | 'light';
}

export const TABLE_3D_QUALITY: Readonly<Record<Table3dQuality, Table3dQualityPlan>> = {
  high: {
    shadowedLights: 4,
    skyShadows: true,
    ambientOcclusion: false,
    bloom: true,
    modelDetail: 'full',
    modelPicturePx: Infinity,
    standingMotion: true,
    floorPicturePx: 4096,
    pictureEffects: 'full',
    weather: 'full',
  },
  standard: {
    shadowedLights: 2,
    skyShadows: true,
    ambientOcclusion: false,
    bloom: true,
    modelDetail: 'full',
    modelPicturePx: Infinity,
    standingMotion: true,
    floorPicturePx: 4096,
    pictureEffects: 'full',
    weather: 'full',
  },
  light: {
    shadowedLights: 0,
    skyShadows: false,
    ambientOcclusion: false,
    bloom: false,
    modelDetail: 'plain',
    modelPicturePx: 1024,
    standingMotion: false,
    floorPicturePx: 2048,
    pictureEffects: 'light',
    weather: 'light',
  },
};

/**
 * The quality a seat's table is drawn at: the one chosen, or left to the screen, light where the
 * seat has asked the table to be drawn lightly, high where a graphics card draws it, and standard
 * elsewhere. A screen found to have no graphics card is not turned down below standard by itself.
 */
export function table3dQualityOf(
  setting: Table3dQualitySetting,
  drawnLightly: boolean,
  graphicsCard = false
): Table3dQuality {
  if (setting !== 'auto') return setting;
  if (drawnLightly) return 'light';
  return graphicsCard ? 'high' : 'standard';
}
