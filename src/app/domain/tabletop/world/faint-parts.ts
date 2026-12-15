import { type FootprintInput, rangeFootprint } from '@axe/domain/tabletop/solid/range-footprint';
import type { TableWorldFloorPicture } from '@axe/domain/tabletop/world/floor-pictures';
import type { TableWorldCoin } from '@axe/domain/tabletop/world/table-coins';
import type { TableWorldModel } from '@axe/domain/tabletop/world/table-models';
import type { PagePicture, TableWorldSprite } from '@axe/domain/tabletop/world/table-sprites';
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

/**
 * The colours the kinds the table draws from a picture the page takes of them are drawn in as plates
 * where they were put out of sight, as there is then nothing on the page to take a picture of: a
 * note, a map mask, a range lying flat, a light with no picture of its own, a white board, and the
 * pedestal a character stands on.
 */
export const FAINT_PLATE_COLOURS = {
  note: '#e6cf7a',
  mask: '#4b5563',
  range: '#3b82f6',
  light: '#f59e0b',
  board: '#e5e7eb',
  pedestal: '#8b5cf6',
} as const;

/**
 * A plate of one colour as wide and as deep as given, in table pixels, drawn in place of the picture
 * the page takes of a thing put out of sight, its corner as far off the thing's as given.
 */
export function faintPlate(
  widthPx: number,
  heightPx: number,
  colour: string,
  offset: { readonly x: number; readonly y: number } = { x: 0, y: 0 }
): PagePicture {
  return { url: '', colour, widthPx, heightPx, offsetX: offset.x, offsetY: offset.y };
}

/**
 * The plate a range lying flat is drawn as where it was put out of sight: as wide and as deep as the
 * ground it covers (`rangeFootprint`), its corner as far off where the range stands as that ground's,
 * as the page lays the picture of a range off its corner.
 */
export function faintRangePlate(range: FootprintInput): PagePicture {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const take = (x: number, y: number, reach = 0) => {
    minX = Math.min(minX, x - reach - range.origin.x);
    minY = Math.min(minY, y - reach - range.origin.y);
    maxX = Math.max(maxX, x + reach - range.origin.x);
    maxY = Math.max(maxY, y + reach - range.origin.y);
  };
  for (const part of rangeFootprint(range)) {
    if (part.kind === 'circle') take(part.centre.x, part.centre.y, part.radius);
    else for (const corner of part.corners) take(corner.x, corner.y);
  }
  if (!(maxX > minX) || !(maxY > minY)) return faintPlate(range.squarePx, range.squarePx, FAINT_PLATE_COLOURS.range);
  return faintPlate(maxX - minX, maxY - minY, FAINT_PLATE_COLOURS.range, { x: minX, y: minY });
}
