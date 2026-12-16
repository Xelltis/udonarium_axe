import { inject } from '@angular/core';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { downloadBlob } from '@axe/core/util/download-blob';
import { ImageLayer, MapScene, ShapeItem } from '@axe/domain/map-editor/scene';
import { AnimatedImageService } from '@axe/features/tabletop/white-board/animated-image.service';
import { hangablePictureIds } from '@axe/features/tabletop/white-board/white-board-live-pictures';
import {
  drawBand,
  drawFreehand,
  drawGuides,
  drawHold,
  drawJoints,
  drawLaying,
  drawPending,
  drawTrimWindow,
  Ink,
} from '@axe/features/tabletop/white-board/white-board-painter';
import {
  BoardPoint,
  boxAround,
  jointedShape,
  MarkBox,
  MarkRef,
  overlaysWanted,
  sheetGuides,
  SnapGuide,
} from '@axe/features/tabletop/white-board/white-board-scene';
import { getRasterImage, warmRasterImages } from '@axe/infrastructure/map-editor/raster-image';
import { renderScene } from '@axe/infrastructure/map-editor/render-scene';

/** What drawing a board asks of the editor it is drawn in. */
export interface BoardPaintHost {
  /** The canvas the sheet is drawn on, or null before the view is up. */
  canvas(): HTMLCanvasElement | null;
  /** The drawing as it stands, which undo swaps for another. */
  scene(): MapScene;
  /** How wide the drawing surface is, in board pixels. */
  sheetWidth(): number;
  /** How tall the drawing surface is, in board pixels. */
  sheetHeight(): number;
  /** How far the sheet is zoomed, which the handles are drawn against. */
  zoom(): number;
  /** Everything held. */
  held(): MarkRef[];
  /** The one mark held, or null while several or none are. */
  selected(): MarkRef | null;
  /** The window over the picture being trimmed, or null while none is. */
  trimming(): MarkBox | null;
  /** Whether lines are drawn off the other marks. */
  guiding(): boolean;
  /** The lines shown this instant, while a drag raises them. */
  showing(): SnapGuide[];
  /** The points set down for a path so far. */
  laying(): BoardPoint[];
  /** Where the pointer rests while a path is being laid. */
  hover(): BoardPoint | null;
  /** The box being dragged out to hold what it covers, or null. */
  band(): MarkBox | null;
  /** The shape being dragged out, or null. */
  pendingMark(): ShapeItem | null;
  /** The colour and width the pen draws in. */
  ink(): Ink;
  /** The mark whose words are being typed over, or null. */
  retyping(): MarkRef | null;
  /** The board's name, which the saved picture is named after. */
  boardName(): string | undefined;
}

/**
 * Draws a board's sheet: onto the editor's canvas with everything whoever is drawing needs over it,
 * bare for the picture the board wears, or white for a picture saved to a file.
 */
export class BoardPaint {
  private readonly imageStorage = inject(ImageStorage);
  private readonly animatedImage = inject(AnimatedImageService);

  constructor(private readonly host: BoardPaintHost) {}

  /**
   * Draws the board as it stands, plus the stroke still under the pen.
   *
   * The ruling, the guides and the hold are for whoever is drawing, not part of what is
   * drawn, so a bare pass leaves them all off when the picture the board wears is taken.
   * Whether the paper is ruled says nothing about whether any of the rest is wanted.
   */
  async redraw(pending?: number[], bare = false, hangingLeftOut = false): Promise<void> {
    const canvas = this.host.canvas();
    if (!canvas) return;
    canvas.width = this.host.sheetWidth();
    canvas.height = this.host.sheetHeight();
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const wants = overlaysWanted(bare, this.host.scene().gridVisible);
    await this.paintMarks(ctx, wants.grid, hangingLeftOut);
    if (!wants.helpers) {
      if (pending && pending.length > 3) drawFreehand(ctx, pending, this.host.ink());
      return;
    }

    const zoom = this.host.zoom();
    const bendable = this.host.selected();
    const jointed = bendable ? jointedShape(this.host.scene(), bendable) : null;
    const box = jointed ? null : boxAround(this.host.scene(), this.host.held());
    const window = this.host.trimming();
    if (box && window) drawTrimWindow(ctx, box, window, zoom);
    else if (box) drawHold(ctx, box, zoom);
    if (jointed) drawJoints(ctx, jointed.points, zoom);

    const standing = this.host.guiding() ? sheetGuides(this.host.scene()) : [];
    const laid: SnapGuide[] = (this.host.scene().guides ?? []).map((guide) => ({
      axis: guide.axis,
      at: guide.at,
      from: 0,
      to: guide.axis === 'x' ? this.host.sheetHeight() : this.host.sheetWidth(),
    }));
    drawGuides(ctx, [...standing, ...laid], 'rgba(70,130,220,0.35)', zoom);
    drawGuides(ctx, this.host.showing(), '#e0457b', zoom);

    const laying = this.host.laying();
    if (laying.length > 0) drawLaying(ctx, laying, this.host.hover(), this.host.ink());
    const band = this.host.band();
    if (band) drawBand(ctx, band, zoom);
    const dragging = this.host.pendingMark();
    if (dragging) drawPending(ctx, dragging, this.host.ink());
    if (pending && pending.length > 3) drawFreehand(ctx, pending, this.host.ink());
  }

  /** The board as a picture, on white as it is on the board, downloaded as a file. */
  async savePicture(): Promise<void> {
    const sheet = document.createElement('canvas');
    sheet.width = this.host.sheetWidth();
    sheet.height = this.host.sheetHeight();
    const ctx = sheet.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, sheet.width, sheet.height);
    await this.paintMarks(ctx, false);
    const blob = await new Promise<Blob | null>((keep) => sheet.toBlob(keep, 'image/png'));
    if (!blob) return;
    downloadBlob(blob, `${this.host.boardName() || 'whiteboard'}.png`);
  }

  /**
   * Everything on the sheet, onto whichever canvas is asked for.
   *
   * A picture that moves is left out of the one the board wears, because the board hangs
   * that one over the top where it can go on moving. Every other canvas - the sheet being
   * drawn on, a picture saved to a file - takes the lot, standing still.
   *
   * What is left out has to be exactly what the board hangs, so the reading of each picture is
   * waited for rather than asked about at once, where a picture still being read may answer "still".
   * Words being typed over are shown in the box, so they are not drawn underneath as well, which
   * would leave the old and the new overlapping.
   */
  private async paintMarks(ctx: CanvasRenderingContext2D, ruled: boolean, hangingLeftOut = false): Promise<void> {
    const items = this.host
      .scene()
      .layers.filter((layer): layer is ImageLayer => layer.kind === 'image')
      .flatMap((layer) => layer.items);
    const urls = items
      .map((item) => this.imageStorage.get(item.imageIdentifier)?.url)
      .filter((url): url is string => !!url);
    if (urls.length > 0) await warmRasterImages(urls);

    const moving = new Set<string>();
    if (hangingLeftOut) {
      const read = await Promise.all(
        items.map(async (item) => [item.imageIdentifier, await this.animatedImage.probe(item.imageIdentifier)] as const)
      );
      for (const [identifier, animated] of read) if (animated) moving.add(identifier);
    }
    const hung = hangablePictureIds(hangingLeftOut ? this.host.scene() : null, (identifier) => moving.has(identifier));
    const retyping = this.host.retyping();

    renderScene(
      ctx,
      this.host.scene(),
      {
        texturePattern: () => null,
        stampImage: () => null,
        rasterImage: (item) => {
          if (hung.has(item.id)) return null;
          const url = this.imageStorage.get(item.imageIdentifier)?.url;
          return url ? getRasterImage(url) : null;
        },
      },
      { drawGrid: ruled, hideTextId: retyping?.kind === 'text' ? retyping.id : undefined }
    );
  }
}
