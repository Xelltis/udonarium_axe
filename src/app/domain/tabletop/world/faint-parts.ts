import type { TableWorldFloorPicture } from '@axe/domain/tabletop/world/floor-pictures';
import type { TableWorldCoin } from '@axe/domain/tabletop/world/table-coins';
import type { TableWorldModel } from '@axe/domain/tabletop/world/table-models';
import type { TableWorldSprite } from '@axe/domain/tabletop/world/table-sprites';
import type { TableWorldCap, TableWorldWall } from '@axe/domain/tabletop/world/table-world';

/**
 * How opaque a thing the master has put out of sight is drawn where it stood, for a seat that knows of
 * it, as a share of how opaque it is drawn otherwise.
 */
export const FAINT_OPACITY = 0.35;

/** A sprite of a thing put out of sight: as faint as such a thing is drawn, throwing no shadow. */
export function faintSprite(sprite: TableWorldSprite): TableWorldSprite {
  return { ...sprite, opacity: (sprite.opacity ?? 1) * FAINT_OPACITY, throwsNoShadow: true };
}

/** A model of a thing put out of sight: as faint as such a thing is drawn, throwing no shadow. */
export function faintModel(model: TableWorldModel): TableWorldModel {
  return { ...model, opacity: (model.opacity ?? 1) * FAINT_OPACITY, throwsNoShadow: true };
}

/** A coin put out of sight, which the canvas draws faint. */
export function faintCoin(coin: TableWorldCoin): TableWorldCoin {
  return { ...coin, faint: true };
}

/** A picture laid on the floor that was put out of sight: as faint as such a thing is drawn. */
export function faintFloorPicture(picture: TableWorldFloorPicture): TableWorldFloorPicture {
  return { ...picture, opacity: picture.opacity * FAINT_OPACITY };
}

/** The faces of blocks put out of sight, which the canvas draws faint, throwing no shadow. */
export function faintFaces(faces: {
  readonly walls: readonly TableWorldWall[];
  readonly caps: readonly TableWorldCap[];
}): {
  walls: TableWorldWall[];
  caps: TableWorldCap[];
} {
  return {
    walls: faces.walls.map((wall) => ({ ...wall, faint: true })),
    caps: faces.caps.map((cap) => ({ ...cap, faint: true })),
  };
}
