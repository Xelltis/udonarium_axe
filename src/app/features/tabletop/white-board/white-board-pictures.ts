import { computed, inject, signal } from '@angular/core';
import { ModalService } from '@axe/application/ui/modal.service';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { MapScene } from '@axe/domain/map-editor/scene';
import { addImage } from '@axe/domain/map-editor/scene-ops';
import { picturesOn } from '@axe/features/tabletop/white-board/white-board-clipboard';
import {
  BoardPoint,
  boxOf,
  cropMark,
  imageLayer,
  MarkBox,
  MarkRef,
  NaturalSize,
  pictureOf,
  stickerAt,
  uncropMark,
} from '@axe/features/tabletop/white-board/white-board-scene';
import { getRasterImage, warmRasterImages } from '@axe/infrastructure/map-editor/raster-image';
import { FileSelecterComponent } from '@axe/ui/components/file-selecter/file-selecter.component';

/** How big a sticker goes down, in the board's own pixels. */
const STICKER_SIZE = 120;

/** What the pictures on a board ask of the editor they are stuck on in. */
export interface BoardPicturesHost {
  /** The drawing as it stands, which undo swaps for another. */
  scene(): MapScene;
  /** Read so what is said about the picture held follows every change to the drawing. */
  revision(): number;
  /** The one mark held, or null while several or none are. */
  selected(): MarkRef | null;
  /** The sheet being worked on, or null while new marks go wherever suits them. */
  activeLayerId(): string | null;
  /** How wide the drawing surface is, in board pixels. */
  sheetWidth(): number;
  /** How tall the drawing surface is, in board pixels. */
  sheetHeight(): number;
  /** Holds these marks instead of what was held. */
  hold(marks: MarkRef[]): void;
  /** Hands the sheet to the select tool, since what was stuck on wants moving next. */
  pickSelect(): void;
  /** Keeps a change to the drawing, for undo and for the board. */
  touched(): void;
  /** Draws the sheet again. */
  redraw(): void;
}

/**
 * The pictures on a board: stuck on from a file or the clipboard, and trimmed or put back whole.
 *
 * Every picture is measured before it goes down or is cut, so it is never stuck up squashed. The
 * file picker is opened through the editor's own dialogs, handed in, so it comes up in the window
 * the editor stands in.
 */
export class BoardPictures {
  private readonly imageStorage = inject(ImageStorage);

  constructor(
    private readonly host: BoardPicturesHost,
    private readonly modalService: ModalService
  ) {}

  /** The window over the picture being trimmed, in the picture's own drawn pixels. */
  readonly trimming = signal<MarkBox | null>(null);

  /** Whether the one picture held has been trimmed, which is what offers to put it back whole. */
  readonly isTrimmed = computed(() => {
    this.host.revision();
    const one = this.host.selected();
    return one?.kind === 'image' && !!pictureOf(this.host.scene(), one)?.crop;
  });

  /** Opens a window over the one picture held, as big as the picture to start with. */
  startTrim(): void {
    const one = this.host.selected();
    const box = one?.kind === 'image' ? boxOf(this.host.scene(), one) : null;
    if (!box) return;
    this.trimming.set({ x: 0, y: 0, w: box.w, h: box.h });
    this.host.redraw();
  }

  /** Cuts the picture down to the window, or closes the window and leaves the picture as it was. */
  async finishTrim(keep: boolean): Promise<void> {
    const window = this.trimming();
    const one = this.host.selected();
    this.trimming.set(null);
    if (!keep || !window || one?.kind !== 'image') {
      this.host.redraw();
      return;
    }
    const picture = pictureOf(this.host.scene(), one);
    const whole = picture ? await this.shapeOf(picture.imageIdentifier) : undefined;
    cropMark(this.host.scene(), one, window, { w: whole?.x ?? 1, h: whole?.y ?? 1 });
    this.host.touched();
  }

  /** Puts the one picture held back whole. */
  async untrim(): Promise<void> {
    const one = this.host.selected();
    if (one?.kind !== 'image') return;
    const picture = pictureOf(this.host.scene(), one);
    const whole = picture ? await this.shapeOf(picture.imageIdentifier) : undefined;
    uncropMark(this.host.scene(), one, { w: whole?.x ?? 1, h: whole?.y ?? 1 });
    this.host.touched();
  }

  /**
   * A picture on the clipboard is stuck straight onto the sheet.
   *
   * Cropping a screenshot and pressing the two keys is how a picture gets into a deck; going
   * out to a file, saving it, and coming back through a picker is not.
   */
  async paste(event: ClipboardEvent): Promise<void> {
    const files = picturesOn(event.clipboardData);
    if (files.length < 1) return;
    event.preventDefault();
    const stuck: MarkRef[] = [];
    for (const file of files) {
      const image = await this.imageStorage.addAsync(file, { putBack: true });
      if (!image) continue;
      const made = stickerAt(
        { x: this.host.sheetWidth() / 2, y: this.host.sheetHeight() / 2 },
        image.identifier,
        STICKER_SIZE,
        await this.shapeOf(image.identifier),
        this.sheetSize()
      );
      addImage(imageLayer(this.host.scene(), this.host.activeLayerId()), made);
      stuck.push({ kind: 'image', id: made.id });
    }
    this.host.pickSelect();
    this.host.hold(stuck);
    this.host.touched();
  }

  /** Asks for a picture from the files and sticks it in the middle of the sheet, already held. */
  pickSticker(): void {
    this.modalService.open<string>(FileSelecterComponent, { isAllowedEmpty: true }).then(async (identifier) => {
      if (!identifier) return;
      const at = { x: this.host.sheetWidth() / 2, y: this.host.sheetHeight() / 2 };
      const made = stickerAt(at, identifier, STICKER_SIZE, await this.shapeOf(identifier), this.sheetSize());
      addImage(imageLayer(this.host.scene(), this.host.activeLayerId()), made);
      this.host.pickSelect();
      this.host.hold([{ kind: 'image', id: made.id }]);
      this.host.touched();
    });
  }

  private sheetSize(): NaturalSize {
    return { w: this.host.sheetWidth(), h: this.host.sheetHeight() };
  }

  /** How wide and how tall the picture actually is, so it is not stuck up squashed. */
  private async shapeOf(identifier: string): Promise<BoardPoint | undefined> {
    const url = this.imageStorage.get(identifier)?.url;
    if (!url) return undefined;
    await warmRasterImages([url]);
    const image = getRasterImage(url);
    return image ? { x: image.naturalWidth, y: image.naturalHeight } : undefined;
  }
}
