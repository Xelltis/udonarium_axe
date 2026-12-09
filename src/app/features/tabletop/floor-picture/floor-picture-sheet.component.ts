import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ImageService } from '@axe/application/storage/image.service';
import { PictureSizeService } from '@axe/application/storage/picture-size.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { FloorPictureService } from '@axe/application/tabletop/floor-picture.service';
import { closeWhenOffTheTable } from '@axe/application/ui/close-when-off-the-table';
import { PanelService } from '@axe/application/ui/panel.service';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import {
  FLOOR_PICTURE_LEAST_CELLS,
  FloorPicture,
  floorPictureCellsAtScale,
  floorPictureSizeKeptInProportion,
} from '@axe/domain/tabletop/floor-picture';
import { FloorPictureMenuService } from '@axe/features/tabletop/floor-picture/floor-picture-menu.service';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { TranslocoModule } from '@jsverse/transloco';

/** How many of a picture's pixels go to a cell where nothing says otherwise. */
const USUAL_PIXELS_PER_CELL = 100;

/**
 * The sheet of a picture laid on the floor: its name and its picture, its size in cells, kept in the
 * picture's proportions if asked or read off the picture at so many of its pixels to a cell, its turn,
 * how opaque it is, whether it is locked, and where it lies among the pictures of its table. Every
 * change is written to the picture at once, for every seat. It closes once the picture is gone, and
 * once this seat may no longer change the pictures.
 */
@Component({
  selector: 'floor-picture-sheet',
  templateUrl: './floor-picture-sheet.component.html',
  host: { class: 'block box-border h-full overflow-y-auto p-3 text-ui-text bg-ui-panel', 'data-panel-ground': '' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, SafePipe, TranslocoModule],
})
export class FloorPictureSheetComponent {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly images = inject(ImageService);
  private readonly sizes = inject(PictureSizeService);
  private readonly rules = inject(FloorPictureService);
  private readonly menus = inject(FloorPictureMenuService);
  private readonly panelService = inject(PanelService);

  private readonly shown = signal<FloorPicture | null>(null);

  /** The picture this sheet edits, handed in by whoever opens the panel. */
  get picture(): FloorPicture | null {
    return this.shown();
  }
  set picture(picture: FloorPicture | null) {
    this.shown.set(picture);
  }

  /** A number that moves whenever the picture changes, here or on another seat; the template reads it so every field follows. */
  protected readonly version = computed(() => {
    const picture = this.shown();
    return picture ? this.objectChange.versionOf(picture.identifier)() : 0;
  });

  /** Where the picture laid is read from, empty while its file has not come. */
  protected readonly pictureUrl = computed(() => {
    this.objectChange.fileVersion();
    this.version();
    const picture = this.shown();
    return picture ? this.images.getEmptyOr(picture.imageIdentifier).url : '';
  });

  /** How large the picture laid is in its own pixels, or null while that is not known. */
  protected readonly pictureSize = computed(() => {
    const url = this.pictureUrl();
    return url ? this.sizes.sizeOf(url) : null;
  });

  /** How many in the room run a version that knows nothing of pictures laid on the floor, told under the fields. */
  protected readonly unawareSeats = this.rules.unawareSeats;

  /** Whether setting one side lets the other follow in the picture's proportions. */
  protected readonly keepsProportion = signal(true);

  /** How many of the picture's pixels go to a cell when its size is read off the picture, as typed. */
  protected readonly pixelsPerCell = signal<number | null>(null);

  /** The pixels to a cell the field shows: as typed, or as the picture lies now, or the usual. */
  protected readonly shownPixelsPerCell = computed(() => {
    const typed = this.pixelsPerCell();
    if (typed !== null) return typed;
    this.version();
    const size = this.pictureSize();
    const picture = this.shown();
    return size && picture && picture.width > 0 ? Math.round(size.width / picture.width) : USUAL_PIXELS_PER_CELL;
  });

  constructor() {
    closeWhenOffTheTable(() => this.rules.canEdit());
    this.objectChange.objectDeleted$.subscribe((event) => {
      if (event.identifier === this.shown()?.identifier) this.panelService.close();
    }, inject(DestroyRef));
  }

  /** What the picture is called; setting it writes it for every seat. */
  get name(): string {
    this.version();
    return this.shown()?.name ?? '';
  }
  set name(name: string) {
    const picture = this.shown();
    if (picture) picture.name = name ?? '';
  }

  /** How many cells wide it is; setting it keeps the other side in proportion where asked, and leaves it alone for what is no size. */
  get width(): number {
    this.version();
    return this.shown()?.width ?? 1;
  }
  set width(cells: number) {
    this.resize('width', cells);
  }

  /** How many cells it runs from north to south; set as {@link width} is. */
  get height(): number {
    this.version();
    return this.shown()?.height ?? 1;
  }
  set height(cells: number) {
    this.resize('height', cells);
  }

  /** How far it is turned about its middle, in degrees; what is no number is left alone. */
  get rotate(): number {
    this.version();
    return Number(this.shown()?.rotate) || 0;
  }
  set rotate(degrees: number) {
    const picture = this.shown();
    const turn = Number(degrees);
    if (picture && `${degrees ?? ''}`.trim() !== '' && Number.isFinite(turn)) picture.rotate = turn;
  }

  /** How opaque it is, from 0 to 100; an empty field is left alone. */
  get opacity(): number {
    this.version();
    return this.shown()?.opacityPercent ?? 100;
  }
  set opacity(percent: number) {
    const picture = this.shown();
    if (picture && `${percent ?? ''}`.trim() !== '') picture.opacityPercent = Number(percent);
  }

  /** Whether it is locked in place; setting it plays the sound of the lock. */
  get isLock(): boolean {
    this.version();
    return this.shown()?.isLock ?? false;
  }
  set isLock(locked: boolean) {
    const picture = this.shown();
    if (!picture || picture.isLock === !!locked) return;
    picture.isLock = !!locked;
    SoundEffect.play(locked ? PresetSound.lock : PresetSound.unlock);
  }

  /** Takes in the pixels to a cell typed, leaving an empty field to show the scale again. */
  protected setPixelsPerCell(value: string): void {
    const pixels = Number(value);
    this.pixelsPerCell.set(value.trim() !== '' && pixels > 0 ? pixels : null);
  }

  /** Sizes the picture off its own pixels, at the pixels to a cell shown; nothing while its size is not known. */
  protected sizeFromPicture(): void {
    const picture = this.shown();
    const cells = floorPictureCellsAtScale(this.pictureSize(), this.shownPixelsPerCell());
    if (!picture || !cells) return;
    picture.width = Math.max(FLOOR_PICTURE_LEAST_CELLS, cells.width);
    picture.height = Math.max(FLOOR_PICTURE_LEAST_CELLS, cells.height);
  }

  /** Asks for another picture to lay in place of this one. */
  protected changePicture(): void {
    const picture = this.shown();
    if (picture) void this.menus.changePicture(picture);
  }

  /** Puts the picture over every other picture of its table. */
  protected bringToFront(): void {
    const picture = this.shown();
    if (picture) this.rules.bringToFront(picture);
  }

  /** Puts the picture under every other picture of its table. */
  protected sendToBack(): void {
    const picture = this.shown();
    if (picture) this.rules.sendToBack(picture);
  }

  private resize(side: 'width' | 'height', typed: number): void {
    const picture = this.shown();
    const cells = Number(typed);
    if (!picture || `${typed ?? ''}`.trim() === '' || !(cells > 0)) return;
    const held = Math.max(FLOOR_PICTURE_LEAST_CELLS, cells);
    const size = this.keepsProportion()
      ? floorPictureSizeKeptInProportion(side, held, picture, this.pictureSize())
      : { width: side === 'width' ? held : picture.width, height: side === 'height' ? held : picture.height };
    picture.width = Math.max(FLOOR_PICTURE_LEAST_CELLS, size.width);
    picture.height = Math.max(FLOOR_PICTURE_LEAST_CELLS, size.height);
  }
}
