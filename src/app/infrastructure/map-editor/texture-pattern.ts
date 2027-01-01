import { IMAGE_TILE_CELLS } from '@axe/domain/map-editor/textures';

const MIN_TILE = 128;

/**
 * Makes a repeating fill from a texture picture.
 *
 * One tile of the picture spans as many cells as `tileCells` says before the fill's own scale, two
 * where it is left out, and the rotation is in degrees. It is laid from the corner of the map, or from the
 * point `from` says, in cells. Null where the canvas cannot make a pattern from the picture.
 */
export function createImageTexturePattern(
  ctx: CanvasRenderingContext2D,
  image: CanvasImageSource,
  cellPx: number,
  scale = 1,
  rotation = 0,
  tileCells = IMAGE_TILE_CELLS,
  from: { readonly x: number; readonly y: number } = { x: 0, y: 0 }
): CanvasPattern | null {
  if (!ctx || typeof ctx.createPattern !== 'function' || !image) return null;
  let pattern: CanvasPattern | null;
  try {
    pattern = ctx.createPattern(image, 'repeat');
  } catch {
    return null;
  }
  if (!pattern) return null;
  const source = image as { width?: number; height?: number };
  const imageWidth = typeof source.width === 'number' && source.width > 0 ? source.width : 0;
  if (imageWidth > 0 && typeof DOMMatrix !== 'undefined' && typeof pattern.setTransform === 'function') {
    const span = tileCells * (cellPx > 0 ? cellPx : MIN_TILE);
    const safeScale = Number.isFinite(scale) && scale > 0 ? scale : 1;
    const safeRotation = Number.isFinite(rotation) ? rotation : 0;
    pattern.setTransform(
      new DOMMatrix()
        .translate(from.x * cellPx, from.y * cellPx)
        .rotate(safeRotation)
        .scale((safeScale * span) / imageWidth)
    );
  }
  return pattern;
}
