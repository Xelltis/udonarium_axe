import { LONGEST_PICTURE_PX } from '@axe/infrastructure/table-3d/table-3d-port';

/** The kinds of file that are a still picture: any other may move, and is drawn frame by frame out of its element. */
const STILL: ReadonlySet<string> = new Set(['image/webp', 'image/jpeg']);

/**
 * The pixels of a still picture read from an address, worked out apart from the page, so that the page is not held up
 * by it at the moment the graphics card is sent them; upside down, as a texture that is not turned over takes them. Null
 * where the picture may move, is too large for the card, or cannot be read so.
 */
export async function decodedAhead(url: string): Promise<ImageBitmap | null> {
  try {
    const blob = await (await fetch(url)).blob();
    if (!STILL.has(blob.type)) return null;
    const pixels = await createImageBitmap(blob, {
      imageOrientation: 'flipY',
      premultiplyAlpha: 'none',
      colorSpaceConversion: 'none',
    });
    if (Math.max(pixels.width, pixels.height) <= LONGEST_PICTURE_PX) return pixels;
    pixels.close();
    return null;
  } catch {
    return null;
  }
}
