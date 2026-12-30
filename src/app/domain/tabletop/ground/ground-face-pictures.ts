import { GROUND_FACES, type GroundFace } from '@axe/domain/tabletop/ground/ground-treads';

/** Where the pictures of what levelled ground drops by are read from, one to a kind. */
export const GROUND_FACE_PICTURES: Readonly<Record<GroundFace, string>> = Object.fromEntries(
  GROUND_FACES.map((face) => [face, `assets/images/ground/face_${face}.webp`])
) as Record<GroundFace, string>;
