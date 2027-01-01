import { GROUND_PAINT_LAYERS } from '@axe/domain/tabletop/ground/ground-chunk-data';
import { GROUND_FACES, type GroundFace } from '@axe/domain/tabletop/ground/ground-treads';

/** Where the pictures of what levelled ground drops by are read from, one to a kind. */
export const GROUND_FACE_PICTURES: Readonly<Record<GroundFace, string>> = Object.fromEntries(
  GROUND_FACES.map((face) => [face, `assets/images/ground/face_${face}.webp`])
) as Record<GroundFace, string>;

/** The pictures the kinds of ground are painted with, in the order of `GROUND_PAINT_LAYERS`. */
export const GROUND_PAINT_PICTURES: readonly string[] = GROUND_PAINT_LAYERS.map(
  (kind) => `assets/images/ground/${kind}.webp`
);

/** How many cells across a tile of a painted kind of ground runs, so its pattern is not seen to repeat cell by cell. */
export const GROUND_PAINT_TILE_CELLS = 2;
