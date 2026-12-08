import { clamp } from '@axe/core/util/clamp';
import { isHtmlTag } from '@axe/core/util/dom-node';
import { LONGEST_PICTURE_PX } from '@axe/infrastructure/table-3d/table-3d-port';
import { closeReadPixels } from '@axe/infrastructure/three-kit/read-pictures';
import type { Texture } from 'three/webgpu';

/** The names a picture keeps, among its own data, the canvas it is drawn from and what it last sent of it. */
const SOURCE = 'canvasSource';
const COPY = 'canvasCopy';
const TAKEN_SIZE = 'takenFromSize';

/** The canvas a picture is drawn from, as {@link retakeCanvasPicture} was last given it. */
export function canvasOfPicture(picture: Texture): HTMLCanvasElement {
  return (picture.userData[SOURCE] as HTMLCanvasElement | undefined) ?? (picture.image as HTMLCanvasElement);
}

/**
 * Has a picture drawn from a canvas taken again from the canvas as it is drawn now. A canvas longer
 * than the card takes, as the page draws the grid of a board of a great many large cells, is sent as
 * a copy brought down to the longest side the card takes, which the picture stretches over the same
 * box. The card holds a picture at the size it was first sent at and copies what is sent again into
 * it, so a picture to be sent at another size, as for a table made wider, is first let go of on the
 * card, to be made there afresh.
 */
export function retakeCanvasPicture(picture: Texture, canvas: HTMLCanvasElement = canvasOfPicture(picture)): void {
  picture.userData[SOURCE] = canvas;
  const sent = sentOf(picture, canvas);
  const size = `${sent.width}x${sent.height}`;
  const taken = picture.userData[TAKEN_SIZE] as string | undefined;
  if (taken !== undefined && taken !== size) picture.dispose();
  picture.userData[TAKEN_SIZE] = size;
  picture.image = sent;
  picture.needsUpdate = true;
}

/** The canvas itself where the card takes it whole, or a copy of it brought down to the longest side it takes. */
function sentOf(picture: Texture, canvas: HTMLCanvasElement): HTMLCanvasElement {
  const scale = Math.min(1, LONGEST_PICTURE_PX / Math.max(1, canvas.width, canvas.height));
  if (scale === 1) return canvas;
  const copy = (picture.userData[COPY] as HTMLCanvasElement | undefined) ?? document.createElement('canvas');
  picture.userData[COPY] = copy;
  copy.width = clamp(Math.round(canvas.width * scale), 1, LONGEST_PICTURE_PX);
  copy.height = clamp(Math.round(canvas.height * scale), 1, LONGEST_PICTURE_PX);
  copy.getContext('2d')?.drawImage(canvas, 0, 0, copy.width, copy.height);
  return copy;
}

/**
 * Brings a picture read from a file, as the page's picture of a piece or a board's picture, down to
 * the longest side the card takes, or to a shorter side given, where it is longer: a white board as
 * wide as a table of large cells, pictured at the screen's pixel ratio, is read larger than the card
 * takes, and refused there with every frame after. The pixels it was read into are closed where they
 * can be, as a decoded bitmap's, once the copy stands in for them. One read whole, or not read at
 * all, is left as it is.
 */
export function fitReadPicture(picture: Texture, longestPx = LONGEST_PICTURE_PX): void {
  const image = picture.image as { width?: number; height?: number } | null | undefined;
  const copy = fittedCopyOf(image, longestPx);
  if (!copy) return;
  picture.image = copy;
  picture.needsUpdate = true;
  closeReadPixels(image);
}

/**
 * Lets go of the pixels a picture read from a file holds, once the card has been sent them, for a
 * picture nothing sends the card again: a canvas it was brought down onto is emptied, and a decoded
 * bitmap closed, as the card keeps its own copy and nothing reads them after. An image element is
 * left to the browser, which lets go of its decoded pixels itself. Pixels the picture has gone on
 * from by the time it is sent, as to the frames of a moving picture, are left as they are.
 */
export function letGoOfPixelsOnceSent(picture: Texture): void {
  const read = picture.image as unknown;
  const before = picture.onUpdate;
  picture.onUpdate = (sent) => {
    before?.(sent);
    picture.onUpdate = before;
    if (picture.image !== read) return;
    if (isHtmlTag(read, 'canvas')) {
      read.width = 0;
      read.height = 0;
    } else {
      closeReadPixels(read);
    }
  };
}

/**
 * Has a picture wear a frame of a moving picture, brought down to a longest side where it is longer,
 * on a canvas of the picture's own kept for every frame after; the frame itself where it is not.
 */
export function wearFittedFrame(picture: Texture, frame: HTMLCanvasElement, longestPx: number): void {
  const scale = Math.min(1, longestPx / Math.max(1, frame.width, frame.height));
  if (scale === 1) {
    picture.image = frame;
    return;
  }
  const copy = (picture.userData[COPY] as HTMLCanvasElement | undefined) ?? document.createElement('canvas');
  picture.userData[COPY] = copy;
  copy.width = clamp(Math.round(frame.width * scale), 1, longestPx);
  copy.height = clamp(Math.round(frame.height * scale), 1, longestPx);
  copy.getContext('2d')?.drawImage(frame, 0, 0, copy.width, copy.height);
  picture.image = copy;
}

/** A copy of a picture brought down to a longest side, or null for one no longer than that, or not read at all. */
function fittedCopyOf(
  image: { width?: number; height?: number } | null | undefined,
  longestPx: number
): HTMLCanvasElement | null {
  const width = image?.width ?? 0;
  const height = image?.height ?? 0;
  const scale = Math.min(1, longestPx / Math.max(1, width, height));
  if (scale === 1) return null;
  const copy = document.createElement('canvas');
  copy.width = clamp(Math.round(width * scale), 1, longestPx);
  copy.height = clamp(Math.round(height * scale), 1, longestPx);
  copy.getContext('2d')?.drawImage(image as CanvasImageSource, 0, 0, copy.width, copy.height);
  return copy;
}
