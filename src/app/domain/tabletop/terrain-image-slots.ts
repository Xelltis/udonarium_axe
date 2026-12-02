export type TerrainFace = 'top' | 'bottom' | 'north' | 'south' | 'east' | 'west';

/** Every picture a terrain holds: its faces, the two that stand in for them, and its own. */
export type TerrainImageSlot = TerrainFace | 'wall' | 'floor' | 'imageIdentifier';

export const TERRAIN_FACES: readonly TerrainFace[] = ['top', 'bottom', 'north', 'south', 'east', 'west'] as const;

/**
 * Every slot a picture can be put in, the two that stand in for the faces first.
 *
 * What makes a block glass is that none of these holds anything, so whatever asks the question
 * and whatever answers it have to walk the same list.
 */
export const TERRAIN_IMAGE_SLOTS: readonly TerrainImageSlot[] = ['wall', 'floor', ...TERRAIN_FACES] as const;

/**
 * Whether any face of a block has been given a picture, read through what each slot names: a block,
 * or a recording's copy of one. A block given none is glass.
 */
export function hasTerrainFaceImage(faceImageOf: (slot: TerrainImageSlot) => string): boolean {
  return TERRAIN_IMAGE_SLOTS.some((slot) => faceImageOf(slot).length > 0);
}
