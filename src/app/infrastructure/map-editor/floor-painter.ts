import { type CellsBox, floorChangedIn, type FloorSeen, floorSeen } from '@axe/domain/map-editor/floor-changes';
import { floorsToWalls } from '@axe/domain/map-editor/floors-to-walls';
import { type MapScene, sceneHeightPx, sceneWidthPx } from '@axe/domain/map-editor/scene';
import { type RenderHelpers, renderScene } from '@axe/infrastructure/map-editor/render-scene';
import type { MapBox } from '@axe/infrastructure/map-editor/soft-layer';

/**
 * The floor of a map kept as a picture while it is being painted, so that a hand painting it has only what it paints
 * drawn afresh, however large the map is and however much is on it.
 */
export class FloorPainter {
  private ctx: CanvasRenderingContext2D | null = null;
  private seen: FloorSeen | null = null;
  private pictures = -1;

  /**
   * The floor as it is now, of what of its layers a floor is painted from, its longer side no longer than told; null
   * where the browser gives no canvas. `pictures` tells how many pictures have come so far: with another come, one that
   * was missing may be there now, and all of the floor is drawn again.
   */
  painted(
    map: MapScene,
    helpersFor: (ctx: CanvasRenderingContext2D) => RenderHelpers,
    longest: number,
    pictures: number
  ): HTMLCanvasElement | null {
    const scene = floorsToWalls(map);
    const [width, height] = [sceneWidthPx(scene), sceneHeightPx(scene)];
    const scale = Math.min(1, longest / Math.max(width, height));
    const [across, down] = [width, height].map((side) => Math.max(1, Math.round(side * scale)));
    this.ctx ??= document.createElement('canvas').getContext('2d');
    const { ctx } = this;
    if (!ctx) return null;
    const { canvas } = ctx;
    const now = floorSeen(scene);
    const isAnew = !this.seen || canvas.width !== across || canvas.height !== down || pictures !== this.pictures;
    const changed = isAnew ? 'whole' : floorChangedIn(this.seen!, now, scene);
    this.seen = now;
    this.pictures = pictures;
    if (changed === null) return canvas;
    if (isAnew) [canvas.width, canvas.height] = [across, down];
    const [sx, sy] = [across / width, down / height];
    ctx.setTransform(sx, 0, 0, sy, 0, 0);
    const within = changed === 'whole' ? undefined : boxOnPixels(changed, scene.cellPx, sx, sy);
    renderScene(ctx, scene, helpersFor(ctx), { drawGrid: false, within });
    return canvas;
  }

  /** Lets go of the picture and of the memory it takes. */
  forget(): void {
    if (this.ctx) [this.ctx.canvas.width, this.ctx.canvas.height] = [0, 0];
    this.ctx = null;
    this.seen = null;
  }
}

/** A part of the map in map pixels, brought out to whole pixels of the picture for no seam to show round it. */
function boxOnPixels({ left, top, right, bottom }: CellsBox, cellPx: number, sx: number, sy: number): MapBox {
  const [x0, y0] = [Math.floor(left * cellPx * sx) - 1, Math.floor(top * cellPx * sy) - 1];
  const [x1, y1] = [Math.ceil(right * cellPx * sx) + 1, Math.ceil(bottom * cellPx * sy) + 1];
  return { x: x0 / sx, y: y0 / sy, width: (x1 - x0) / sx, height: (y1 - y0) / sy };
}
