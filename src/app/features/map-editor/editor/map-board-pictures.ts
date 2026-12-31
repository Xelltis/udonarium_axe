import { isRaised } from '@axe/domain/map-editor/raised-floor';
import {
  type FunctionLayer,
  type MapLayer,
  type MapScene,
  sceneHeightPx,
  sceneWidthPx,
  type TextLayer,
} from '@axe/domain/map-editor/scene';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { sceneGroundOf } from '@axe/domain/map-editor/scene-world';
import type { StoreyLaid } from '@axe/domain/map-editor/storeys';
import type { MapEditorImageCache } from '@axe/features/map-editor/editor/map-editor-image-cache';
import { FloorPainter } from '@axe/infrastructure/map-editor/floor-painter';
import { isKeepable, KeptPicture } from '@axe/infrastructure/map-editor/kept-picture';
import type { MapGuest } from '@axe/infrastructure/map-editor/render-guests';
import type { MapLook } from '@axe/infrastructure/map-editor/render-looks';
import { renderScene } from '@axe/infrastructure/map-editor/render-scene';

/** Whether a layer is of anything but water and the looks over the ground, which are drawn apart from the rest. */
export function isNoLook(layer: MapLayer): boolean {
  return layer.kind !== 'function' || layer.role !== 'ambience';
}

/** Whether a layer is of the picture the floor is painted into, rather than of what is done there or how the ground lies. */
export function isOfFloor({ kind }: MapLayer): boolean {
  return kind !== 'function' && kind !== 'relief';
}

/** What a layer painted for what it does is told by, for it to be drawn anew where any of it changed. */
function functionTold({ role, spec, cells, visible, opacity }: FunctionLayer): readonly unknown[] {
  return [visible, opacity, role, spec, Object.keys(cells).join(' ')];
}

/** A layer of texts without the one that is being written, which is shown where it is written instead. */
function withoutText(layer: TextLayer, id: string): TextLayer {
  return { ...layer, items: layer.items.filter((item) => item.id !== id) };
}

/** What stands on a storey, as it is drawn from straight above. */
interface Standing {
  readonly things: readonly SceneThing[];
  readonly guests: readonly MapGuest[];
  readonly looks: readonly MapLook[];
}

/**
 * The map as it is seen from straight above, in the parts it is made of, each kept as a picture until something it shows
 * is changed: the storeys under the one in hand, its floor, of which only what was changed is painted again, what its
 * cells do with how the ground lies, and what stands on it. A hand at work has then but its own marks to be drawn anew.
 */
export class MapBoardPictures {
  private readonly under = new KeptPicture();
  private readonly floor = new FloorPainter();
  private readonly workings = new KeptPicture();
  private readonly standing = new KeptPicture();
  /** How many storeys were under the one in hand: one worked on since is drawn anew, whatever of it seems the same. */
  private storeysUnder = 0;

  constructor(private readonly images: Pick<MapEditorImageCache, 'helpersFor' | 'tick'>) {}

  /** Draws the storeys under the one in hand as `paint` does, which are not worked on while that is; nothing for none. */
  drawUnder(
    ctx: CanvasRenderingContext2D,
    laid: readonly StoreyLaid[],
    paint: (ctx: CanvasRenderingContext2D) => void
  ): void {
    if (laid.length !== this.storeysUnder) this.under.forget();
    this.storeysUnder = laid.length;
    if (laid.length < 1) return;
    const told = laid.flatMap(({ scene, cells, wells }) => {
      const { cols, rows, cellPx, gridType, background, gridVisible, gridColor, things, layers } = scene;
      const shown = layers.flatMap((layer) => [layer, layer.visible, layer.opacity]);
      const ground = sceneGroundOf(scene);
      return [cols, rows, cellPx, gridType, background, gridVisible, gridColor, things, ground, cells, wells, ...shown];
    });
    this.under.draw(ctx, [this.images.tick(), ...told], paint);
  }

  /**
   * Draws the floor of a storey and, over it, what its cells do, how its ground lies and its grid, leaving out the text
   * that is being written.
   */
  drawFloor(ctx: CanvasRenderingContext2D, scene: MapScene, writing: string | null): void {
    const layers = scene.layers
      .filter(isNoLook)
      .map((layer) => (writing && layer.kind === 'text' ? withoutText(layer, writing) : layer));
    this.drawPainted(ctx, { ...scene, layers: layers.filter(isOfFloor) });
    this.drawWorkings(ctx, { ...scene, layers });
  }

  /** Draws what the cells of a storey do, how its ground lies and its grid, over whatever is on the canvas. */
  drawWorkings(ctx: CanvasRenderingContext2D, scene: MapScene): void {
    // Of a floor laid on posts, only how it stands over the ground is told here: what it is laid with is of the floor.
    const over = scene.layers.flatMap((layer) => {
      if (!isOfFloor(layer)) return [layer];
      return isRaised(layer) ? [{ ...layer, cells: {}, strokes: undefined, after: undefined }] : [];
    });
    const { cols, rows, cellPx, gridType, gridVisible, gridColor } = scene;
    const told = over.map((layer) =>
      layer.kind === 'function' ? functionTold(layer) : [layer.visible, layer.opacity]
    );
    const ground = sceneGroundOf({ ...scene, layers: over });
    const by = [cols, rows, cellPx, gridType, gridVisible, gridColor, ground, JSON.stringify(told), this.images.tick()];
    this.workings.draw(ctx, by, (on) => {
      const drawn = { ...scene, background: 'transparent', layers: over };
      renderScene(on, drawn, this.images.helpersFor(on), { drawFunctionLayers: true, over: true });
    });
  }

  private drawPainted(ctx: CanvasRenderingContext2D, floor: MapScene): void {
    const { width, height } = ctx.canvas ?? {};
    const isKept = isKeepable(width, height);
    if (!isKept) this.floor.forget();
    const helpersFor = (on: CanvasRenderingContext2D) => this.images.helpersFor(on);
    const longest = Math.max(width, height);
    const painted = isKept ? this.floor.painted(floor, helpersFor, longest, this.images.tick()) : null;
    if (painted) ctx.drawImage(painted, 0, 0, sceneWidthPx(floor), sceneHeightPx(floor));
    else renderScene(ctx, floor, helpersFor(ctx), { drawGrid: false, over: true });
  }

  /** Draws what stands on the storey in hand as `paint` does. */
  drawStanding(
    ctx: CanvasRenderingContext2D,
    { cellPx, gridType }: Pick<MapScene, 'cellPx' | 'gridType'>,
    { things, guests, looks }: Standing,
    paint: (ctx: CanvasRenderingContext2D) => void
  ): void {
    const told = JSON.stringify(looks.map(({ kind, color, cells }) => [kind, color, [...cells]]));
    this.standing.draw(ctx, [things, guests, told, cellPx, gridType, this.images.tick()], paint);
  }

  /** Lets go of all the pictures and of the memory they take. */
  forget(): void {
    for (const picture of [this.under, this.floor, this.workings, this.standing]) picture.forget();
  }
}
