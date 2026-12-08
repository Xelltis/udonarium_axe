import {
  type PictureEffect,
  pictureEffectAt,
  pictureEffectFamilyOf,
  type PictureEffectSample,
  type PictureLook,
  pictureOpacity,
  type PictureRgb,
  readPictureEffects,
  shadePicture,
  writePictureEffects,
} from '@axe/domain/character/picture-effect';
import type { ReplayFrameCanvas, ReplayFrameImage } from '@axe/infrastructure/replay/replay-canvas';

/**
 * Draws a picture on a canvas with the effects laid on it, as `pictureEffectAt` says they look at a
 * moment, for what draws pieces without the table: a replay video, and the still copies of a piece's
 * picture that are cut apart as it goes down or stood on the stage of an exchange.
 *
 * Every point of the picture is changed by `shadePicture`, the rule the table and the page come to,
 * worked out once for each picture and each colour laid on it. A colour that comes and goes, as a
 * flash does, is laid over that with the canvas's own mixing, cut to the picture's shape, which mixes
 * it in by the same rule: the flash mixes the colour already changed towards its own. The glow is the
 * picture's blurred shadow in the glow's colour, laid behind it, as near as a canvas comes to the
 * table's; the picture moves and fades as a whole.
 */

/** A surface the colours of a picture are worked on away from the frame, the size it was made. */
export type EffectSurface = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

/** Makes a blank surface of a size to work a picture's colours on, or null where none can be made. */
export type EffectSurfaceFactory = (width: number, height: number) => EffectSurface | null;

/** Where a picture is drawn without effects, in the units of the canvas it is drawn on. */
export interface PictureRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The longest side a picture's colours are worked out at, which is as sharp as a video draws one. */
const SHADED_MAX_SIDE = 1024;
/** The longest side of the surface a picture with its glow is put together on. */
const SCRATCH_MAX_SIDE = 2048;
/** How far past its reach a glow's blur is kept, as parts of the reach: the soft tail of the blur. */
const GLOW_MARGIN = 1.5;

/**
 * Draws pictures with their effects, keeping the pictures with their colours worked out, and the
 * surface each is put together on, from frame to frame for as long as one video is drawn.
 *
 * A copy lasts no longer than the picture it was worked from. The pictures a video draws are closed
 * as the video lets them go, to stay within what it keeps decoded, and one wanted back is decoded
 * again as another, so a closed picture is never drawn again: its copies are let go of as the next
 * copy is worked out.
 */
export class PictureEffectPainter {
  /** The copies worked from each picture, by the colours laid into them; null where the picture is drawn as it is. */
  private readonly shaded = new Map<ReplayFrameImage, Map<string, EffectSurface['canvas'] | null>>();
  private readonly read = new Map<string, readonly PictureEffect[]>();
  private scratch: EffectSurface | null = null;

  constructor(private readonly surfaceOf: EffectSurfaceFactory = defaultEffectSurface) {}

  /**
   * Draws a picture where it would be drawn without effects, with the effects a code names as they
   * look `ms` into the clock the effects run on. A standing picture moves, turns and grows about its
   * foot, the middle of its bottom edge; a lying one about its middle. `others` is what else thins
   * the picture, as stealth does, which the effects thin no further than they may together with it
   * (`pictureOpacity`). A code naming no effect this version draws draws the picture as it is, as thin
   * as `others` leaves it.
   */
  paint(
    ctx: ReplayFrameCanvas,
    picture: ReplayFrameImage,
    rect: PictureRect,
    code: string,
    ms: number,
    look: PictureLook = {},
    others = 1
  ): void {
    const effects = this.effectsOf(code);
    if (effects.length === 0) {
      ctx.save();
      ctx.globalAlpha *= others;
      ctx.drawImage(picture, rect.x, rect.y, rect.width, rect.height);
      ctx.restore();
      return;
    }
    const sample = pictureEffectAt(effects, ms, look);
    const flash = pictureEffectAt(
      effects.filter((effect) => pictureEffectFamilyOf(effect.kind) !== 'color'),
      ms,
      look
    );
    const source = this.shadedOf(picture, effects);
    const pivotX = rect.x + rect.width / 2;
    const pivotY = look.lying === true ? rect.y + rect.height / 2 : rect.y + rect.height;

    ctx.save();
    ctx.globalAlpha *= pictureOpacity(sample, others);
    ctx.translate(pivotX + sample.dx * rect.width, pivotY - sample.dy * rect.height);
    ctx.rotate((sample.turn * Math.PI) / 180);
    ctx.scale(sample.scale, sample.scale);
    const left = rect.x - pivotX;
    const top = rect.y - pivotY;
    if (sample.glow > 0 || flash.mix > 0) {
      this.paintTogether(ctx, source, { x: left, y: top, width: rect.width, height: rect.height }, sample, flash);
    } else {
      ctx.drawImage(source, left, top, rect.width, rect.height);
    }
    ctx.restore();
  }

  /**
   * Rings the inside of a round frame a picture is cut to in the colour its edge glows, as strongly as
   * it glows `ms` into the clock, as the page rings a picture cut to a frame: the glow round its
   * outline would be cut away with the rest of what lies outside the frame. Nothing where it does not
   * glow.
   */
  paintGlowRing(ctx: ReplayFrameCanvas, centreX: number, centreY: number, radius: number, code: string, ms: number) {
    const effects = this.effectsOf(code);
    if (effects.length === 0) return;
    const sample = pictureEffectAt(effects, ms);
    if (sample.glow <= 0) return;
    const reach = sample.glowWidth * radius * 2;
    ctx.save();
    ctx.beginPath();
    ctx.arc(centreX, centreY, radius, 0, Math.PI * 2);
    ctx.clip();
    ctx.strokeStyle = rgba(sample.glowRgb, sample.glow);
    ctx.shadowColor = rgba(sample.glowRgb, sample.glow);
    ctx.shadowBlur = reach * screenScaleOf(ctx);
    ctx.lineWidth = reach / 2;
    ctx.beginPath();
    ctx.arc(centreX, centreY, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  /** Lets go of the pictures worked out and the surface they were put together on. */
  dispose(): void {
    for (const copies of this.shaded.values()) copies.forEach(release);
    this.shaded.clear();
    this.read.clear();
    if (this.scratch) {
      this.scratch.canvas.width = 0;
      this.scratch.canvas.height = 0;
      this.scratch = null;
    }
  }

  private effectsOf(code: string): readonly PictureEffect[] {
    let effects = this.read.get(code);
    if (!effects) {
      effects = readPictureEffects(code);
      this.read.set(code, effects);
    }
    return effects;
  }

  /**
   * The picture with the colour its effects lay on it worked into each of its points, kept for the
   * picture and the colour: the picture itself where they lay none, or where it cannot be worked on.
   */
  private shadedOf(picture: ReplayFrameImage, effects: readonly PictureEffect[]): CanvasImageSource {
    const colour = effects.filter((effect) => pictureEffectFamilyOf(effect.kind) === 'color');
    if (colour.length === 0) return picture;
    const key = writePictureEffects(colour);
    const byKey = this.shaded.get(picture);
    const kept = byKey?.get(key);
    if (kept !== undefined) return kept ?? picture;
    this.forgetClosed();
    const shaded =
      shadedPicture(picture, picture.width, picture.height, pictureEffectAt(colour, 0), 1, this.surfaceOf)?.canvas ??
      null;
    this.shaded.set(picture, (this.shaded.get(picture) ?? new Map()).set(key, shaded));
    return shaded ?? picture;
  }

  /** Lets go of the copies worked from pictures closed since, which have nothing left to show. */
  private forgetClosed(): void {
    for (const [picture, copies] of this.shaded) {
      if (picture.width > 0 && picture.height > 0) continue;
      copies.forEach(release);
      this.shaded.delete(picture);
    }
  }

  /**
   * Puts a picture together with what is laid over it and round it, on a surface as fine as the frame
   * draws it, and draws that where the picture goes: the colour of a flash over it, cut to its shape,
   * and the glow behind it. Where no surface can be made the picture is drawn as its colours are.
   */
  private paintTogether(
    ctx: ReplayFrameCanvas,
    source: CanvasImageSource,
    rect: PictureRect,
    sample: PictureEffectSample,
    flash: PictureEffectSample
  ): void {
    const reach = sample.glow > 0 ? sample.glowWidth * Math.min(rect.width, rect.height) : 0;
    const margin = reach * GLOW_MARGIN;
    const across = rect.width + margin * 2;
    const down = rect.height + margin * 2;
    const fine = screenScaleOf(ctx);
    const scale = Math.min(fine, SCRATCH_MAX_SIDE / Math.max(across, down, 1));
    const width = Math.max(1, Math.ceil(across * scale));
    const height = Math.max(1, Math.ceil(down * scale));
    const surface = this.scratchOf(width, height);
    if (!surface) {
      ctx.drawImage(source, rect.x, rect.y, rect.width, rect.height);
      return;
    }

    const at = margin * scale;
    const w = rect.width * scale;
    const h = rect.height * scale;
    surface.save();
    surface.clearRect(0, 0, width, height);
    surface.drawImage(source, at, at, w, h);
    if (flash.mix > 0) {
      surface.globalCompositeOperation = 'source-atop';
      surface.globalAlpha = flash.mix;
      surface.fillStyle = rgba(flash.mixRgb, 1);
      surface.fillRect(at, at, w, h);
    }
    if (reach > 0) {
      const blur = reach * scale;
      const away = width + blur * 4 + 16;
      surface.globalCompositeOperation = 'destination-over';
      surface.globalAlpha = 1;
      surface.shadowColor = rgba(sample.glowRgb, sample.glow);
      surface.shadowOffsetX = away;
      for (const spread of [blur / 2, blur]) {
        surface.shadowBlur = spread;
        surface.drawImage(source, at - away, at, w, h);
      }
    }
    surface.restore();
    ctx.drawImage(surface.canvas, 0, 0, width, height, rect.x - margin, rect.y - margin, across, down);
  }

  /** The surface pictures are put together on, at least as large as asked and cleared, made the first time. */
  private scratchOf(width: number, height: number): EffectSurface | null {
    const held = this.scratch;
    if (held && held.canvas.width >= width && held.canvas.height >= height) return held;
    const wide = Math.max(width, held?.canvas.width ?? 0);
    const tall = Math.max(height, held?.canvas.height ?? 0);
    if (held) {
      held.canvas.width = wide;
      held.canvas.height = tall;
      return held;
    }
    this.scratch = this.surfaceOf(wide, tall);
    return this.scratch;
  }
}

/** Gives back the memory of a copy worked out, which is drawn no more. */
function release(copy: EffectSurface['canvas'] | null): void {
  if (!copy) return;
  copy.width = 0;
  copy.height = 0;
}

/** The families whose effects a picture held still keeps: its colours, and how solid it is. */
const STILL_FAMILIES: ReadonlySet<string> = new Set(['color', 'fade', 'blink']);

/**
 * The code of the effects a code names that change a picture held still, as the copies of a piece's
 * picture that are cut apart or stood on a stage hold it: its colours, or how solid it is. Nothing
 * moves such a copy, and nothing glows round it, so the rest are left out. Empty where none change it.
 */
export function stillPictureCode(code: unknown): string {
  const effects = readPictureEffects(code).filter((effect) => STILL_FAMILIES.has(pictureEffectFamilyOf(effect.kind)));
  if (effects.length === 0) return '';
  const still = pictureEffectAt(effects, 0, { still: true });
  return still.filter !== '' || still.mix > 0 || pictureOpacity(still) < 1 ? writePictureEffects(effects) : '';
}

/** Whether the effects a code names change a picture held still (see {@link stillPictureCode}). */
export function changesStillPicture(code: unknown): boolean {
  return stillPictureCode(code).length > 0;
}

/**
 * A copy of a picture, `width` by `height`, with the effects a code names laid into it as they look
 * held still (see `PictureLook.still`): each point's colour changed by `shadePicture`, and the whole
 * as solid as they leave it. Nothing moves, and the glow, which reaches past the picture, is left off,
 * so the copy is the picture's own size and shape. Null where the effects change nothing it shows
 * (see {@link stillPictureCode}), or no surface can be made.
 */
export function stillEffectPicture(
  picture: CanvasImageSource,
  width: number,
  height: number,
  code: string,
  surfaceOf: EffectSurfaceFactory = defaultEffectSurface
): EffectSurface | null {
  const kept = stillPictureCode(code);
  if (kept.length < 1) return null;
  const still = pictureEffectAt(readPictureEffects(kept), 0, { still: true });
  return shadedPicture(picture, width, height, still, pictureOpacity(still), surfaceOf);
}

/**
 * Changes each point of a picture's RGBA bytes as a sample shows it (`shadePicture`), its opacity
 * multiplied by `opacity`. A point nothing of shows is left as it is.
 */
export function shadePixels(pixels: Uint8ClampedArray, sample: PictureEffectSample, opacity = 1): void {
  for (let at = 0; at < pixels.length; at += 4) {
    if (pixels[at + 3] === 0) continue;
    const [red, green, blue] = shadePicture(sample, [pixels[at] / 255, pixels[at + 1] / 255, pixels[at + 2] / 255]);
    pixels[at] = Math.round(red * 255);
    pixels[at + 1] = Math.round(green * 255);
    pixels[at + 2] = Math.round(blue * 255);
    if (opacity < 1) pixels[at + 3] = Math.round(pixels[at + 3] * opacity);
  }
}

/**
 * A surface holding a picture with each of its points changed as a sample shows it, at no more than
 * {@link SHADED_MAX_SIDE} along its longest side. A picture the page may not read back is changed by
 * the filter the page writes for the sample and its colour laid over it, which comes to the same for
 * every point the picture shows whole. Null where no surface can be made.
 */
function shadedPicture(
  picture: CanvasImageSource,
  width: number,
  height: number,
  sample: PictureEffectSample,
  opacity: number,
  surfaceOf: EffectSurfaceFactory
): EffectSurface | null {
  if (!(width > 0 && height > 0)) return null;
  const scale = Math.min(1, SHADED_MAX_SIDE / Math.max(width, height));
  const across = Math.max(1, Math.round(width * scale));
  const down = Math.max(1, Math.round(height * scale));
  const surface = surfaceOf(across, down);
  if (!surface) return null;
  surface.drawImage(picture, 0, 0, across, down);
  try {
    const pixels = surface.getImageData(0, 0, across, down);
    shadePixels(pixels.data, sample, opacity);
    surface.putImageData(pixels, 0, 0);
  } catch {
    surface.clearRect(0, 0, across, down);
    surface.save();
    surface.globalAlpha = opacity;
    surface.filter = sample.filter || 'none';
    surface.drawImage(picture, 0, 0, across, down);
    surface.filter = 'none';
    if (sample.mix > 0) {
      surface.globalCompositeOperation = 'source-atop';
      surface.globalAlpha = sample.mix;
      surface.fillStyle = rgba(sample.mixRgb, 1);
      surface.fillRect(0, 0, across, down);
    }
    surface.restore();
  }
  return surface;
}

/**
 * A blank surface of a size: off the page where the browser has one, as in a worker, else a canvas of
 * the page. Null where neither draws.
 */
export function defaultEffectSurface(width: number, height: number): EffectSurface | null {
  try {
    if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(width, height).getContext('2d');
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas.getContext('2d');
  } catch {
    return null;
  }
}

/** How many of the screen's points one unit of a canvas covers, where the drawing now stands. */
function screenScaleOf(ctx: ReplayFrameCanvas): number {
  const { a, b } = ctx.getTransform();
  return Math.hypot(a, b) || 1;
}

function rgba(rgb: PictureRgb, alpha: number): string {
  const [red, green, blue] = rgb.map((channel) => Math.round(channel * 255));
  return `rgba(${red}, ${green}, ${blue}, ${Math.round(alpha * 1000) / 1000})`;
}
