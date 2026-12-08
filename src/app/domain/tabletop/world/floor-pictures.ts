import { FloorPicture, floorPictureBoxOf } from '@axe/domain/tabletop/floor-picture';
import { floorPicturesBackToFront } from '@axe/domain/tabletop/floor-picture-look';

export { floorPicturesBackToFront } from '@axe/domain/tabletop/floor-picture-look';

/**
 * A picture laid on the floor, as the scene lays it over the board: its middle, its size before it is
 * turned and its turn about the middle, in table pixels and degrees clockwise on the table, and how
 * opaque it is.
 */
export interface TableWorldFloorPicture {
  readonly id: string;
  readonly pictureUrl: string;
  readonly x: number;
  readonly y: number;
  readonly widthPx: number;
  readonly depthPx: number;
  readonly rotateDeg: number;
  readonly opacity: number;
}

/**
 * The pictures laid on a table's floor, back to front: in the order they say they lie in, those that
 * say the same in the order of their identifiers, so every seat lays them alike whatever order the room
 * holds them in. Those off the table, those with no picture to show and those seen wholly through are
 * left out.
 *
 * Only those the table lays (`laidFloorPicturesOf`, no more than `MAX_FLOOR_PICTURES`) that the seat
 * may see are to be given. A picture this seat holds somewhere ahead of where it says it lies, as
 * one being dragged, lies where `heldAt` says.
 */
export function floorPicturesOf(
  pictures: readonly FloorPicture[],
  gridSize: number,
  pictureOf: (identifier: string) => string,
  heldAt: (picture: FloorPicture) => { readonly x: number; readonly y: number } | null = () => null
): TableWorldFloorPicture[] {
  const laid: TableWorldFloorPicture[] = [];
  for (const picture of floorPicturesBackToFront(pictures)) {
    if (picture.location?.name !== 'table') continue;
    const pictureUrl = pictureOf(picture.imageIdentifier);
    const opacity = picture.opacity;
    if (pictureUrl === '' || !(opacity > 0)) continue;
    const held = heldAt(picture);
    const box = { ...floorPictureBoxOf(picture, gridSize), ...(held ? { x: held.x, y: held.y } : {}) };
    laid.push({
      id: picture.identifier,
      pictureUrl,
      x: box.x + box.width / 2,
      y: box.y + box.height / 2,
      widthPx: box.width,
      depthPx: box.height,
      rotateDeg: finiteOr(picture.rotate, 0),
      opacity,
    });
  }
  return laid;
}

/** A number as written, or the fallback for anything that is not one: an empty value, nothing at all. */
function finiteOr(value: unknown, fallback: number): number {
  if (value === '' || value === null || value === undefined) return fallback;
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}
