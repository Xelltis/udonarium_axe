/** How many points along each side of a picture are read to tell whether it is half clear. */
const READ_SIDE = 48;

/** How opaque a point of a picture is at least to count as solid, and at least to count as there at all, from 0 to 1. */
export const SOLID_OPACITY = 0.95;
const FAINTEST_OPACITY = 0.05;

/**
 * How much of a picture is to be neither solid nor clear, from 0 to 1, for it to count as half clear: a
 * pane or a tinted sheet, rather than a picture cut out, which is so along its edges alone.
 */
const HALF_CLEAR_SHARE = 0.05;

/**
 * Whether what is behind a picture is meant to be seen through it: whether a good part of the pixels it was
 * read into is neither solid nor wholly clear. One whose pixels may not be read counts as solid.
 */
export function isHalfClear(read: unknown): boolean {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = READ_SIDE;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context || !read) return false;
  // Each point is one of the picture's own rather than several run together, which would make the
  // edge of a cut out one half clear all along.
  context.imageSmoothingEnabled = false;
  try {
    context.drawImage(read as CanvasImageSource, 0, 0, READ_SIDE, READ_SIDE);
    const { data } = context.getImageData(0, 0, READ_SIDE, READ_SIDE);
    let halfClear = 0;
    for (let at = 3; at < data.length; at += 4) {
      if (data[at] > FAINTEST_OPACITY * 255 && data[at] < SOLID_OPACITY * 255) halfClear++;
    }
    return halfClear >= HALF_CLEAR_SHARE * READ_SIDE * READ_SIDE;
  } catch {
    return false;
  }
}
