import { sameList } from '@axe/core/util/same-list';

/** The largest canvas, in pixels, a part of a drawing on it is kept for: a picture as large as the canvas takes as much memory. */
const LARGEST_KEPT_PX = 8_000_000;

/** Whether a drawing so large is kept in parts, rather than drawn anew each time. */
export function isKeepable(width: number, height: number): boolean {
  return width > 0 && height > 0 && width * height <= LARGEST_KEPT_PX;
}

/**
 * A part of a drawing that is drawn over and over, kept as a picture for as long as nothing it is drawn from changes, so
 * that a hand working over it has it laid down at once rather than drawn anew at every move.
 */
export class KeptPicture {
  private ctx: CanvasRenderingContext2D | null = null;
  private by: readonly unknown[] = [];

  /**
   * Draws the part on a canvas as `paint` draws it there, asking that only where the things told by `by`, the size of the
   * canvas or how it is drawn on are not the very same as the last time.
   */
  draw(on: CanvasRenderingContext2D, by: readonly unknown[], paint: (ctx: CanvasRenderingContext2D) => void): void {
    const { width, height } = on.canvas ?? {};
    const isKept = isKeepable(width, height) && typeof on.getTransform === 'function';
    this.ctx ??= isKept ? document.createElement('canvas').getContext('2d') : null;
    const { ctx } = this;
    if (!isKept || !ctx) {
      this.forget();
      paint(on);
      return;
    }
    const { a, b, c, d, e, f } = on.getTransform();
    const told = [width, height, a, b, c, d, e, f, ...by];
    if (!sameList(told, this.by)) {
      [ctx.canvas.width, ctx.canvas.height] = [width, height];
      ctx.setTransform(a, b, c, d, e, f);
      paint(ctx);
      this.by = told;
    }
    on.save();
    on.setTransform(1, 0, 0, 1, 0, 0);
    on.drawImage(ctx.canvas, 0, 0);
    on.restore();
  }

  /** Lets go of the picture and of the memory it takes. */
  forget(): void {
    if (this.ctx) [this.ctx.canvas.width, this.ctx.canvas.height] = [0, 0];
    this.ctx = null;
    this.by = [];
  }
}
