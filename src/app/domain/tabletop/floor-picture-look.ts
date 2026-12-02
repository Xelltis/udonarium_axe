/**
 * How a picture laid on the floor is laid, read from what it holds rather than from the picture itself:
 * how many cells a side runs, how opaque it is and where it lies among the pictures of its table. Kept
 * apart from the picture, which is synced, so that what lays one from a copy of it, as the video of a
 * recording does, lays it as the table does.
 */
import { clamp01 } from '@axe/core/util/clamp';

/** How many pictures one table may lay on its floor. */
export const MAX_FLOOR_PICTURES = 64;

/** What a picture's opacity counts up to where nothing says otherwise. */
export const FLOOR_PICTURE_FULL_OPACITY = 100;

/** How many cells a side of a picture runs, as written: one for anything that is not a size, as an empty value or nought. */
export function floorPictureSideOf(written: unknown): number {
  const cells = Number(written);
  return Number.isFinite(cells) && cells > 0 ? cells : 1;
}

/**
 * How opaque a picture is, from 0 to 1, read from its opacity: the current value over the maximum, held
 * to the range. A current value that is empty or no number is wholly opaque, and a maximum that is no
 * number above nought counts up to {@link FLOOR_PICTURE_FULL_OPACITY}: a picture nobody has made
 * see-through is not taken for an invisible one.
 */
export function floorPictureOpacityOf(maximum: unknown, current: unknown): number {
  const top = Number(maximum);
  const full = Number.isFinite(top) && top > 0 ? top : FLOOR_PICTURE_FULL_OPACITY;
  if (current === '' || current === null || current === undefined) return 1;
  const share = Number(current) / full;
  return Number.isFinite(share) ? clamp01(share) : 1;
}

/** A picture as its place among the pictures of its table is read: the order it says it lies in, and its identifier. */
export interface FloorPictureInOrder {
  readonly identifier: string;
  readonly zindex: unknown;
}

/**
 * Which of two pictures laid on the floor lies under the other, as every seat lays them whatever order
 * the room holds them in: the one that says it lies lower, and of two that say the same, the one whose
 * identifier comes first. Negative where `a` lies under `b`.
 */
export function floorPictureOrder(a: FloorPictureInOrder, b: FloorPictureInOrder): number {
  return finiteOr(a.zindex, 0) - finiteOr(b.zindex, 0) || compareIds(a.identifier, b.identifier);
}

/**
 * The pictures laid on a table's floor back to front, as every seat lays them whatever order the room
 * holds them in (see {@link floorPictureOrder}).
 */
export function floorPicturesBackToFront<T extends FloorPictureInOrder>(pictures: readonly T[]): T[] {
  return [...pictures].sort(floorPictureOrder);
}

/**
 * Those of the pictures on a table's floor that the table lays: every one where they are no more than
 * {@link MAX_FLOOR_PICTURES}, as the very list given, and otherwise the {@link MAX_FLOOR_PICTURES} in
 * front (see {@link floorPictureOrder}), kept in the order given. However more came to be there, every
 * seat lays the same ones, and what draws them, what a press takes hold of and what lists them all
 * answer to these alone.
 */
export function laidFloorPicturesOf<T extends FloorPictureInOrder>(pictures: T[]): T[] {
  if (pictures.length <= MAX_FLOOR_PICTURES) return pictures;
  const laid = new Set(floorPicturesBackToFront(pictures).slice(-MAX_FLOOR_PICTURES));
  return pictures.filter((picture) => laid.has(picture));
}

/** A number as written, or the fallback for anything that is not one: an empty value, nothing at all. */
function finiteOr(value: unknown, fallback: number): number {
  if (value === '' || value === null || value === undefined) return fallback;
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
