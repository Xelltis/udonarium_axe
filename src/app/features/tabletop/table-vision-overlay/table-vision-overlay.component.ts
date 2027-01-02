import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  untracked,
  viewChild,
} from '@angular/core';
import { LightFlickerClockService } from '@axe/application/tabletop/light-flicker-clock.service';
import { LightSlotsService } from '@axe/application/tabletop/light-slots.service';
import { TableCoverService } from '@axe/application/tabletop/table-cover.service';
import { TableVeilService } from '@axe/application/tabletop/table-veil.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { RenderLiteService } from '@axe/application/ui/render-lite.service';
import { perfCounters, perfTimed } from '@axe/core/util/perf-counters';
import { GridType } from '@axe/domain/tabletop/game-table';
import { computeHexMaskGeometry } from '@axe/domain/tabletop/hex-mask-geometry';
import { HEX_SURFACE_INFLATE_PX, hexSurfaceCells, SurfacePoint } from '@axe/domain/tabletop/surface-cells';
import {
  computeOverlayPlan,
  OverlayPlan,
  OverlayVision,
  sameOverlayPlan,
  sameOverlayVision,
  VisionScene,
} from '@axe/domain/tabletop/vision-scene';
import {
  type BakeCanvas,
  drawOverlayPlan,
  LIGHT_MIN_OVERLAY_SCALE,
  LIGHT_OVERLAY_PIXEL_BUDGET,
  overlayScale,
  overlayScratch,
} from '@axe/infrastructure/tabletop/vision/vision-overlay-render';
import { translateZCss, Z_OFFSET_DARKNESS_PX } from '@axe/ui/tabletop/z-offset';

/** How far past the board the glow of a lamp is drawn at the most, in table pixels. */
const SPILL_MARGIN_CAP_PX = 800;

/**
 * How fine the glow of the lamps is drawn beside the fog and the darkness, and how fine at the least, in pixels to one of
 * the board. It is nothing but light fading out, which looks the same drawn smaller and stretched, and it is drawn and
 * sent to the graphics card again all the while a lamp flickers.
 */
const GLOW_FINENESS = 0.5;
const GLOW_LEAST_SCALE = 0.35;

/**
 * A sheet lying over the board for something to be drawn on: how far past the board it goes, how fine it is and where
 * it lies.
 */
interface Sheet {
  /** How far past the board it goes on every side, and how large it is, in table pixels. */
  readonly margin: number;
  readonly width: number;
  readonly height: number;
  /** How many pixels of its own it has to one of the board. */
  readonly scale: number;
}

/** The scene with some of its lights left out. */
function withoutLights(scene: VisionScene, left: ReadonlySet<string>): VisionScene {
  return { ...scene, lights: scene.lights.filter((light) => !left.has(light.sourceId)) };
}

/** Whether a plan lays fog, or what is only remembered, over the table: without it the veil holds nothing. */
function holdsFog(plan: OverlayPlan): boolean {
  return plan.vision?.fogEnabled === true;
}

/** Where a canvas lies on the board, as its style places it. */
interface CanvasBox {
  readonly left: string;
  readonly top: string;
  readonly width: string;
  readonly height: string;
}

const NO_SHEET: Sheet = { margin: 0, width: 0, height: 0, scale: 1 };

/**
 * Makes a canvas as large as a sheet, and lays it where that lies on the board; one that is to hold nothing is kept a pixel
 * across, which the table can still be sent.
 */
function sizeToSheet(canvas: HTMLCanvasElement, { width, height, scale }: Sheet, box: CanvasBox, holds = true): void {
  const across = holds ? Math.ceil(width * scale) : 1;
  const down = holds ? Math.ceil(height * scale) : 1;
  if (canvas.width !== across) canvas.width = across;
  if (canvas.height !== down) canvas.height = down;
  Object.assign(canvas.style, box);
}

/** How often the flicker is redrawn, about twenty times a second. */
export const VISION_ANIMATION_INTERVAL_MS = 50;

@Component({
  selector: 'table-vision-overlay',
  templateUrl: './table-vision-overlay.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
})
export class TableVisionOverlayComponent {
  protected readonly visionService = inject(VisionService);
  private readonly lightSlots = inject(LightSlotsService);
  private readonly flickerClock = inject(LightFlickerClockService);
  private readonly tableVeil = inject(TableVeilService);
  private readonly cover = inject(TableCoverService);
  private readonly renderLite = inject(RenderLiteService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly zTransform = translateZCss(Z_OFFSET_DARKNESS_PX);
  private readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('overlayCanvas');

  private plan: OverlayPlan | null = null;
  /** The size and placement the plan was last drawn at, so a scene that draws the same picture is let pass. */
  private drawnLayout = '';
  private surfaceWidth = 0;
  private surfaceHeight = 0;
  private surfaceOriginX = 0;
  private surfaceOriginY = 0;
  private surfaceCells: SurfacePoint[][] | undefined = undefined;
  /**
   * The board size and shape the surface cells were built for. A scene is rebuilt whenever anything
   * on the table moves, and the cells depend on none of that.
   */
  private surfaceKey = '';
  /**
   * What the fog and the darkness are drawn on. They cover the board and nothing past it, so this goes a cell past it and
   * no further, and is of one size however far the lamps reach.
   */
  private veilSheet: Sheet = NO_SHEET;
  /** What the glow of the lamps is drawn on, which spills past the board as far as they reach. */
  private glowSheet: Sheet = NO_SHEET;
  private animated = false;
  /** The surfaces a pass is gathered on, by the sheet it is for. */
  private readonly scratches = new Map<'veil' | 'glow', { readonly size: string; readonly bake: BakeCanvas | null }>();
  private rafId: number | null = null;
  private readonly images = new Map<string, HTMLImageElement>();
  private darkness: HTMLCanvasElement | null = null;
  private glowing: HTMLCanvasElement | null = null;
  /** What the fog lying on its canvas now was drawn from, or null where it is to be drawn whatever it is. */
  private drawnFog: { readonly vision: OverlayVision | undefined; readonly layout: string } | null = null;
  /** The plan the glow of the lamps a table drawn on a canvas adds is drawn from, or none. */
  private glowPlan: OverlayPlan | null = null;
  /** The plan the darkness a table drawn on a canvas lights itself by is drawn from. */
  private darkPlan: OverlayPlan | null = null;

  constructor() {
    effect(() => {
      const scene = this.visionService.sceneFromAbove();
      if (!scene) {
        this.forgetScene();
        return;
      }
      // The canvas is only on the table while there is a scene, so it arrives with the next render.
      const canvas = this.canvasRef()?.nativeElement;
      if (!canvas) return;
      const viewer = this.visionService.viewer();
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const maxDim = scene.lights.reduce((m, l) => Math.max(m, l.dimPx), 0);

      const gridType = scene.gridType ?? GridType.SQUARE;
      const cols = scene.gridSize > 0 ? Math.round(scene.widthPx / scene.gridSize) : 0;
      const rows = scene.gridSize > 0 ? Math.round(scene.heightPx / scene.gridSize) : 0;
      const hex = computeHexMaskGeometry(cols, rows, scene.gridSize, gridType);
      this.surfaceOriginX = hex ? -hex.offsetX : 0;
      this.surfaceOriginY = hex ? -hex.offsetY : 0;
      this.surfaceWidth = hex ? hex.pixelW : scene.widthPx;
      this.surfaceHeight = hex ? hex.pixelH : scene.heightPx;
      const surfaceKey = hex ? `${cols}:${rows}:${scene.gridSize}:${gridType}` : '';
      if (surfaceKey !== this.surfaceKey) {
        this.surfaceCells = hex
          ? hexSurfaceCells(cols, rows, scene.gridSize, gridType, HEX_SURFACE_INFLATE_PX)
          : undefined;
        this.surfaceKey = surfaceKey;
      }

      this.veilSheet = this.sheetOf(Math.max(1, Math.ceil(scene.gridSize)));
      const spilt = this.sheetOf(Math.min(SPILL_MARGIN_CAP_PX, Math.ceil(maxDim)));
      this.glowSheet = {
        ...spilt,
        scale: Math.max(spilt.scale * GLOW_FINENESS, Math.min(spilt.scale, GLOW_LEAST_SCALE)),
      };
      const vision = this.visionService.overlayVision();
      const plan = computeOverlayPlan(scene, viewer, vision);
      sizeToSheet(canvas, this.veilSheet, this.boxOf(this.veilSheet), holdsFog(plan));
      const lit = this.lightSlots.ids();
      const darkPlan = lit.size > 0 ? computeOverlayPlan(withoutLights(scene, lit), viewer, vision) : plan;
      const layout = JSON.stringify([
        this.veilSheet,
        this.glowSheet,
        this.surfaceOriginX,
        this.surfaceOriginY,
        [...lit],
      ]);
      if (this.plan && layout === this.drawnLayout && sameOverlayPlan(this.plan, plan)) return;
      this.plan = plan;
      this.darkPlan = darkPlan;
      this.drawnLayout = layout;
      this.ensureImages();
      untracked(() => this.drawForCanvas());
    });
    effect(() => {
      this.flickerClock.held();
      untracked(() => this.drawFlicker());
    });
    this.destroyRef.onDestroy(() => {
      this.stopLoop();
      this.tableVeil.forget();
    });
  }

  /**
   * Lets go of everything drawn for a scene, for the table that has none now.
   *
   * The canvas goes with the scene, so there is nothing left to clear; what is dropped here is what
   * a scene coming back would otherwise be drawn against.
   */
  private forgetScene(): void {
    this.tableVeil.forget();
    this.plan = null;
    this.drawnFog = null;
    this.drawnLayout = '';
    this.animated = false;
    this.scratches.clear();
    this.veilSheet = this.glowSheet = NO_SHEET;
    this.surfaceCells = undefined;
    this.surfaceKey = '';
    this.darkness = null;
    this.glowing = null;
    this.stopLoop();
  }

  /**
   * A sheet going so far past the board. A board too big to hold a canvas of its own size is drawn smaller and let up to
   * size by the browser, which soft gradients take without complaint.
   */
  private sheetOf(margin: number): Sheet {
    const width = this.surfaceWidth + 2 * margin;
    const height = this.surfaceHeight + 2 * margin;
    const scale = this.renderLite.active()
      ? overlayScale(width, height, LIGHT_OVERLAY_PIXEL_BUDGET, LIGHT_MIN_OVERLAY_SCALE)
      : overlayScale(width, height);
    return { margin, width, height, scale };
  }

  /** Where a sheet lies on the board, as the style of a canvas places it. */
  private boxOf({ margin, width, height }: Sheet): CanvasBox {
    return {
      left: `${this.surfaceOriginX - margin}px`,
      top: `${this.surfaceOriginY - margin}px`,
      width: `${width}px`,
      height: `${height}px`,
    };
  }

  /**
   * The surface a pass is gathered on before it is cut back to what can be seen, as large as the sheet it is for.
   *
   * Only a table that hides something behind a wall needs one, so a plain lit board never
   * makes a second surface the size of itself.
   */
  private scratchFor(name: 'veil' | 'glow', { width, height, scale }: Sheet): BakeCanvas | null {
    if (!this.plan?.vision?.clipReveals) {
      this.scratches.clear();
      return null;
    }
    const size = `${width}x${height}@${scale}`;
    const kept = this.scratches.get(name);
    if (kept?.size === size) return kept.bake;
    const bake = overlayScratch(width, height, scale);
    this.scratches.set(name, { size, bake });
    return bake;
  }

  private now(): number {
    return typeof performance !== 'undefined' ? performance.now() : 0;
  }

  /**
   * Draws what a table drawn on a canvas lays over its own scene, out of sight: on this canvas the fog
   * and what is only remembered, and on another the darkness with the light carved out of it, black,
   * which the scene takes as light. The glow of the lamps is left to the scene. A table with no fog
   * lays no veil, and one that is not dark no darkness, nor holds a canvas of the board's size for it.
   */
  private drawForCanvas(): void {
    this.stopLoop();
    this.glowPlan = null;
    this.animated = false;
    const plan = this.plan;
    const canvas = this.canvasRef()?.nativeElement;
    const ctx = canvas?.getContext('2d');
    if (!plan || !canvas || !ctx) return;
    if (holdsFog(plan)) {
      this.drawFog(canvas, ctx, plan);
    } else {
      this.drawnFog = null;
      this.tableVeil.forgetVeil();
    }
    if (!(plan.darknessAlpha > 0)) {
      this.tableVeil.forgetDarkness();
      this.darkness = null;
      this.glowing = null;
      return;
    }
    const dark = this.darkCanvas();
    const darkCtx = dark.getContext('2d');
    if (!darkCtx) return;
    const darkPlan = this.darkPlan ?? plan;
    const vision = darkPlan.vision ? { ...darkPlan.vision, fogEnabled: false } : darkPlan.vision;
    this.paint(darkCtx, { ...darkPlan, darknessColor: '#000000', glows: [], vision }, 'veil');
    this.tableVeil.showDarkness(dark, plan.darknessAlpha * (1 - plan.baseRevealAlpha));
    this.glowPlan =
      darkPlan.glows.length > 0
        ? { ...darkPlan, darknessAlpha: 0, reveals: [], revealCells: [], shadows: [], vision }
        : null;
    this.drawGlow();
    this.animated = !!this.glowPlan?.glows.some((shape) => shape.animation && shape.animation !== 'none');
    this.syncLoop();
  }

  /**
   * Draws the fog and what is only remembered, unless they lie there already: the darkness beside them is drawn anew with
   * every lamp the scene takes up or lets go of, which turning the table has it do, and nothing of that is in the fog.
   */
  private drawFog(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, plan: OverlayPlan): void {
    const layout = JSON.stringify([this.veilSheet, this.surfaceOriginX, this.surfaceOriginY, this.surfaceKey]);
    const drawn = this.drawnFog;
    if (drawn?.layout === layout && sameOverlayVision(drawn.vision, plan.vision) && this.tableVeil.veil()) return;
    this.drawnFog = { vision: plan.vision, layout };
    this.paint(ctx, { ...plan, darknessAlpha: 0, reveals: [], revealCells: [], glows: [], shadows: [] }, 'veil');
    this.tableVeil.show(canvas);
  }

  /** Draws the glow of the lamps the scene does not light itself, out of sight, for the scene to add. */
  private drawGlow(): void {
    if (!this.glowPlan || !this.canvasRef()) {
      this.tableVeil.forgetGlow();
      this.glowing = null;
      return;
    }
    const glow = (this.glowing ??= document.createElement('canvas'));
    sizeToSheet(glow, this.glowSheet, this.boxOf(this.glowSheet));
    const ctx = glow.getContext('2d');
    if (!ctx) return;
    this.paint(ctx, this.glowPlan, 'glow');
    this.tableVeil.showGlow(glow);
  }

  /** A canvas kept off the page, for the darkness to be drawn on. */
  private darkCanvas(): HTMLCanvasElement {
    const dark = (this.darkness ??= document.createElement('canvas'));
    sizeToSheet(dark, this.veilSheet, this.boxOf(this.veilSheet));
    return dark;
  }

  private paint(ctx: CanvasRenderingContext2D, plan: OverlayPlan, on: 'veil' | 'glow'): void {
    const sheet = on === 'glow' ? this.glowSheet : this.veilSheet;
    perfCounters.bump('overlayDraw');
    perfTimed('overlay', () =>
      drawOverlayPlan(ctx, plan, this.surfaceWidth, this.surfaceHeight, {
        timeMs: this.flickerClock.now(),
        images: this.images,
        margin: sheet.margin,
        surface: this.surfaceOf(),
        scale: sheet.scale,
        scratch: this.scratchFor(on, sheet),
      })
    );
  }

  private ensureImages(): void {
    if (!this.plan) return;
    const live = new Set<string>();
    for (const shadow of this.plan.shadows) {
      if (!shadow.imageUrl) continue;
      live.add(shadow.imageUrl);
      if (this.images.has(shadow.imageUrl)) continue;
      const image = new Image();
      const loaded = this.tableVeil.pictureLoading();
      image.onload = () => {
        this.drawForCanvas();
        loaded();
      };
      image.onerror = loaded;
      image.src = shadow.imageUrl;
      this.images.set(shadow.imageUrl, image);
    }
    // What is no longer used is let go; held onto, the baked shadows stay with it.
    for (const url of this.images.keys()) {
      if (!live.has(url)) this.images.delete(url);
    }
  }

  private surfaceOf() {
    return { originX: this.surfaceOriginX, originY: this.surfaceOriginY, cells: this.surfaceCells };
  }

  /**
   * The flicker does not need redrawing every frame.
   *
   * Each pass repaints the whole board while only the light changes,
   * so following the display would run all that work sixty times a second.
   * Nor is it redrawn while something lies over the table.
   */
  private lastFrameAt = 0;

  private readonly loop = (): void => {
    const now = this.now();
    if (now - this.lastFrameAt >= VISION_ANIMATION_INTERVAL_MS && !this.cover.covered()) {
      this.lastFrameAt = now;
      this.drawFlicker();
    }
    this.rafId = requestAnimationFrame(this.loop);
  };

  /** Draws again what the flickering lights light, as they are at the moment they are drawn at. */
  private drawFlicker(): void {
    if (this.animated) this.drawGlow();
  }

  private syncLoop(): void {
    if (this.animated) {
      if (this.rafId === null) this.rafId = requestAnimationFrame(this.loop);
    } else {
      this.stopLoop();
    }
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }
}
