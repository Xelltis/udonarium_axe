import { blobMoves } from '@axe/core/storage/animated-image';
import { convertBlobToWebP, downscaleImageBlob, IMAGE_LOAD_TIMEOUT_MS } from '@axe/core/storage/image-downscale';
import { editedName } from '@axe/core/util/file-name';
import { canMakeImages, loadImage } from '@axe/core/util/load-image';

/** How {@link shrinkImageToFit} goes about it. */
export interface ShrinkOptions {
  /**
   * Asked before the picture is written out each time; once it answers false, nothing more is drawn
   * and null comes back, as for a load given up partway.
   */
  readonly stillWanted?: () => boolean;
  /** How long the picture is given to load each time, in ms; {@link IMAGE_LOAD_TIMEOUT_MS} where left out. */
  readonly loadTimeoutMs?: number;
}

/** The share of the limit the first smaller size is aimed at, as a picture does not shrink evenly with its sides. */
const FIRST_AIM = 0.9;
/** How long each side is drawn, against the size before, on every try after one that did not fit. */
const NEXT_SIDE = 0.85;
/** How many smaller sizes are tried before the picture is taken as one that will not fit. */
const SIZES_TRIED = 6;

/**
 * Writes a picture out again until it is no larger than `limitBytes`, its proportions kept: first at
 * its own size in the lighter format a picture over the limit is turned into when it is added as it
 * came ({@link convertBlobToWebP}), then drawn smaller by {@link downscaleImageBlob}, the first size
 * aimed at from how far over the limit it still is and each next one a little smaller.
 *
 * Null for a picture this cannot make fit: one that moves, or an SVG, which would lose its motion or
 * its lines; one the browser cannot read as a picture; and one still over the limit at the smallest
 * size tried. A picture within the limit comes back as it is.
 */
export async function shrinkImageToFit(
  blob: Blob,
  limitBytes: number,
  options: ShrinkOptions = {}
): Promise<Blob | null> {
  if (blob.size <= limitBytes) return blob;
  if (!blob.type.startsWith('image/') || (await blobMoves(blob))) return null;
  const stillWanted = options.stillWanted ?? (() => true);
  const loadTimeoutMs = options.loadTimeoutMs ?? IMAGE_LOAD_TIMEOUT_MS;
  if (!stillWanted()) return null;
  const converted = await convertBlobToWebP(blob, loadTimeoutMs);
  if (converted.size <= limitBytes) return converted;
  if (!stillWanted()) return null;
  const size = await naturalSizeOf(blob, loadTimeoutMs);
  if (!size) return null;
  let side = Math.floor(Math.max(size.width, size.height) * Math.sqrt((limitBytes * FIRST_AIM) / converted.size));
  for (let tried = 0; tried < SIZES_TRIED && side >= 1; tried++) {
    if (!stillWanted()) return null;
    const smaller = await downscaleImageBlob(blob, side, { loadTimeoutMs });
    if (smaller && smaller.size <= limitBytes) return smaller;
    side = Math.floor(side * NEXT_SIDE);
  }
  return null;
}

/**
 * A picture file made to fit as {@link shrinkImageToFit} makes it, under the name a picture written
 * out again is stored under ({@link editedName}), so one that came under its hash is not stored under
 * it; the file as it is where it already fits, and null where it cannot be made to.
 */
export async function shrinkFileToFit(
  file: File,
  limitBytes: number,
  options: ShrinkOptions = {}
): Promise<File | null> {
  const shrunk = await shrinkImageToFit(file, limitBytes, options);
  if (shrunk === null) return null;
  if (shrunk === file) return file;
  return new File([shrunk], editedName(file.name, shrunk.type), { type: shrunk.type });
}

/** The size a picture is drawn at, or null for one the browser cannot read as a picture in time. */
async function naturalSizeOf(blob: Blob, timeoutMs: number): Promise<{ width: number; height: number } | null> {
  if (!canMakeImages() || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return null;
  const url = URL.createObjectURL(blob);
  try {
    const image = await loadImage(url, { timeoutMs });
    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;
    return width > 0 && height > 0 ? { width, height } : null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}
