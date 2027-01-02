import { animationOfHead } from '@axe/core/storage/animated-image';
import { LONGEST_PICTURE_PX } from '@axe/infrastructure/table-3d/table-3d-port';

/** The kinds of file read so: any other is drawn out of its element. */
const READ_SO: ReadonlySet<string> = new Set(['image/webp', 'image/jpeg']);
/** How much of a file is read for whether its picture moves, which one of these kinds says at its very head. */
const HEAD_BYTES = 64;

/**
 * The pixels of a still picture read from an address, worked out apart from the page, so that the page is not held up
 * by it at the moment the graphics card is sent them; upside down, as a texture that is not turned over takes them. Null
 * where the picture moves, as a WebP may, and is drawn frame by frame, is too large for the card, or cannot be read so.
 */
export async function decodedAhead(url: string): Promise<ImageBitmap | null> {
  try {
    const blob = await (await fetch(url)).blob();
    if (!READ_SO.has(blob.type)) return null;
    if (animationOfHead(await blob.slice(0, HEAD_BYTES).arrayBuffer()) !== false) return null;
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
