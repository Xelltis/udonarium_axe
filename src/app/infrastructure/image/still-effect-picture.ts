import { stillEffectPicture } from '@axe/infrastructure/replay/picture-effect-painter';

/**
 * A copy of the picture at a url with the effects a code names laid into it as they look held still
 * (see `stillEffectPicture`), as an object url, for drawing it where a piece's picture is cut apart
 * and moved as a background, or stood on a stage, which the effects drawn on the table do not reach.
 *
 * Null for a picture that does not load, one the page may not read back, and effects that change
 * nothing a still picture shows. One from another site is asked for as one to be read back, which a
 * site that lets it be read gives. A picture that moves is copied as it stands at first.
 */
export async function stillEffectPictureUrl(url: string, code: string): Promise<string | null> {
  const picture = new Image();
  if (/^https?:/i.test(url)) picture.crossOrigin = 'anonymous';
  picture.src = url;
  try {
    await picture.decode();
  } catch {
    return null;
  }
  const surface = stillEffectPicture(picture, picture.naturalWidth, picture.naturalHeight, code);
  if (!surface) return null;
  try {
    const blob = await blobOf(surface.canvas);
    return blob ? URL.createObjectURL(blob) : null;
  } catch {
    return null;
  }
}

function blobOf(canvas: HTMLCanvasElement | OffscreenCanvas): Promise<Blob | null> {
  if ('convertToBlob' in canvas) return canvas.convertToBlob();
  return new Promise((resolve) => canvas.toBlob(resolve));
}
