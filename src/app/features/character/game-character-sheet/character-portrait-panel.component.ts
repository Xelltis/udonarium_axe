import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal } from '@angular/core';
import { PortraitKeepingService } from '@axe/application/character/portrait-keeping.service';
import { PortraitShelfService } from '@axe/application/character/portrait-shelf.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { closeSheetWhenOffTheTable } from '@axe/application/ui/close-sheet-when-off-the-table';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { PanelOption, PanelService } from '@axe/application/ui/panel.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { ImageFile } from '@axe/core/storage/image-file';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { clamp } from '@axe/core/util/clamp';
import {
  portraitElementAt,
  portraitNameOf,
  removePortraits,
  setPortraitNameOf,
} from '@axe/domain/character/character-portrait';
import { GameCharacter } from '@axe/domain/character/game-character';
import {
  portraitFolderOf,
  portraitScaleOf,
  putPortraitsIn,
  setPortraitScale,
} from '@axe/domain/character/portrait-folders';
import { type BesidePortrait, movedBeside } from '@axe/domain/character/portrait-order';
import { DataElement } from '@axe/domain/data/data-element';
import {
  CutInPortraitFitDialogComponent,
  type CutInPortraitFitDialogOption,
} from '@axe/features/character/game-character-sheet/cut-in-portrait-fit-dialog.component';
import { ImportCharacterImgComponent } from '@axe/features/character/import-character-img/import-character-img.component';
import { ObjectPanelService } from '@axe/features/panels/object-panel.service';
import { FileSelecterComponent } from '@axe/ui/components/file-selecter/file-selecter.component';
import { KeyPressDirective } from '@axe/ui/directives/key-press.directive';
import { type TileDrop, type TileHandover, TileSortDirective } from '@axe/ui/dragging/tile-sort.directive';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { TranslocoModule } from '@jsverse/transloco';

/** The highest place in the chat a portrait can stand at. */
export const MAX_PORTRAIT_POSITION = 11;

/**
 * A character's portraits: the one its piece shows, the others it can switch to, their names, and
 * where the portrait stands in the chat.
 *
 * On a wide sheet it is the column beside the game data; on a phone the sheet opens it from the
 * portrait in its heading.
 */
@Component({
  selector: 'character-portrait-panel',
  templateUrl: './character-portrait-panel.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [KeyPressDirective, SafePipe, TileSortDirective, TranslocoModule],
  host: { class: 'flex min-w-0 flex-col gap-1.5' },
})
export class CharacterPortraitPanelComponent {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly imageStorage = inject(ImageStorage);
  private readonly modalService = inject(ModalService);
  private readonly panelService = inject(PanelService);
  private readonly pointerDeviceService = inject(PointerDeviceService);
  private readonly contextMenu = inject(ContextMenuService);
  private readonly keeping = inject(PortraitKeepingService);
  private readonly objectPanels = inject(ObjectPanelService);
  private readonly shelves = inject(PortraitShelfService);

  constructor() {
    closeSheetWhenOffTheTable();
  }
  private readonly translateFn = inject(TRANSLATE_FN);
  protected readonly isCompact = inject(ViewportService).isCompact;

  readonly character = input.required<GameCharacter>();
  protected readonly maxPosition = MAX_PORTRAIT_POSITION;

  /** The character's portraits in order, each with its picture and its name. */
  readonly portraitImages = computed(() => {
    this.objectChange.fileVersion();
    const char = this.character();
    this.objectChange.versionOf(char.identifier)();
    if (!char.imageDataElement) return [];
    return char.imageDataElement.children.map((child, index) => {
      const file = this.imageStorage.get(child.value as string) ?? ImageFile.Empty;
      const picture = child as DataElement;
      return {
        index,
        identifier: child.identifier,
        imageFile: file,
        name: portraitNameOf(picture),
        folder: portraitFolderOf(picture),
      };
    });
  });

  /** The folders the portraits are kept in, all of them first; none for a character that has had none made. */
  protected readonly folders = computed(() => {
    const { folders } = this.shelves.of(this.character().identifier);
    return folders.length > 0 ? ['', ...folders] : [];
  });

  /** The folder in use, whose portraits alone are listed; empty for all of them. */
  protected readonly folder = computed(() => this.shelves.of(this.character().identifier).folder);
  protected readonly listed = computed(() => {
    const folder = this.folder();
    return this.portraitImages().filter((portrait) => folder === '' || portrait.folder === folder);
  });

  protected readonly mayKeep = computed(() => this.shelves.mayKeep(this.character().identifier));

  /** Which portrait the piece shows on the table. */
  readonly komaImageIndex = computed(() => {
    const char = this.character();
    this.objectChange.versionOf(char.identifier)();
    return this.readKomaIndex(char);
  });

  /** The name of the portrait the piece shows; empty for none. */
  readonly portraitName = computed(() => {
    const char = this.character();
    this.objectChange.versionOf(char.identifier)();
    return portraitNameOf(portraitElementAt(char, this.readKomaIndex(char)));
  });

  /** Where the character's portrait stands in the chat. */
  readonly portraitPosIndex = computed(() => {
    const char = this.character();
    this.objectChange.versionOf(char.identifier)();
    return char.portraitPosition ?? 0;
  });

  /** The picture of the portrait the piece shows, or an empty one. */
  readonly komaImageFile = computed(() => {
    this.objectChange.fileVersion();
    const char = this.character();
    this.objectChange.versionOf(char.identifier)();
    const images = char.imageDataElement?.children ?? [];
    if (images.length === 0) return ImageFile.Empty;
    const target = images[Math.min(this.komaImageIndex(), images.length - 1)];
    return this.imageStorage.get(target.value as string) ?? ImageFile.Empty;
  });

  /**
   * Chooses which of the character's portraits is its image on the table, from the portrait
   * thumbnails; the index is held within the portraits it has.
   */
  setKomaIndex(index: number): void {
    this.character().showPicture(index);
  }

  /** How large the character stands in novel mode for everyone, in percent of the usual size, as it is slid. */
  protected readonly novelSize = linkedSignal(() => {
    this.objectChange.versionOf(this.character().identifier)();
    return Math.round(portraitScaleOf(this.character().imageDataElement) * 100);
  });

  protected slideNovelSize(event: Event): void {
    this.novelSize.set(Number((event.target as HTMLInputElement).value));
  }

  /** Keeps the size slid to once the slider is let go of, for the room to be told of it once. */
  protected setNovelSize(event: Event): void {
    this.keepNovelSize(Number((event.target as HTMLInputElement).value));
  }

  protected resetNovelSize(): void {
    this.keepNovelSize(100);
  }

  private keepNovelSize(percent: number): void {
    const { imageDataElement } = this.character();
    if (!imageDataElement || !this.mayKeep()) return;
    setPortraitScale(imageDataElement, percent / 100);
    this.character().update();
  }

  /** Takes a folder of the portraits into use, for everyone. */
  protected useFolder(name: string): void {
    this.shelves.use(this.character().identifier, name);
  }

  /** Puts a portrait beside the one it was let go of on. */
  protected drop({ held, over, side }: TileDrop): void {
    const pictures = this.pictures();
    const beside = pictures.find(({ identifier }) => identifier === over);
    const order = beside && movedBeside(pictures, this.picturesOf(held), beside, side);
    if (order && this.mayKeep()) this.keeping.arrange(this.character(), order);
  }

  /** Puts a portrait in the folder whose tab it was let go of on. */
  protected hand({ held, into }: TileHandover): void {
    if (!this.mayKeep()) return;
    putPortraitsIn(this.picturesOf(held), into);
    this.character().update();
  }

  /** Lists where else a portrait may be put, on a right-click. */
  protected openMenuOf(
    event: MouseEvent,
    { identifier, name, index }: { identifier: string; name: string; index: number }
  ): void {
    event.preventDefault();
    if (!this.mayKeep()) return;
    const listed = this.listed().map((portrait) => portrait.identifier);
    const at = listed.indexOf(identifier);
    const said = (key: string) => this.translateFn(`feature.character.portraits.${key}`);
    const beside = (over: string | undefined, side: BesidePortrait) => ({
      enabled: over !== undefined && over !== identifier,
      action: () => this.drop({ held: [identifier], over: over ?? '', side }),
    });
    const folders = ['', ...this.folders().filter((folder) => folder !== '')];
    this.contextMenu.open(
      { x: event.clientX, y: event.clientY },
      [
        { name: said('toFront'), ...beside(listed[0], 'before') },
        { name: said('earlier'), ...beside(listed[at - 1], 'before') },
        { name: said('later'), ...beside(listed[at + 1], 'after') },
        { name: said('toBack'), ...beside(listed.at(-1), 'after') },
        ...(folders.length > 1
          ? [
              {
                name: said('moveTo'),
                subActions: folders.map((folder) => ({
                  name: folder || this.translateFn('common.folder.none'),
                  action: () => this.hand({ held: [identifier], into: folder }),
                })),
              },
            ]
          : []),
        { name: this.translateFn('ui.portraitPicker.arrange'), action: () => this.arrange() },
      ],
      name || this.translateFn('feature.inventory.sheet.portraitIndexTitle', { index: index + 1 })
    );
  }

  /** Opens the window the portraits are put in order and in folders in, from the button under them. */
  protected arrange(): void {
    this.objectPanels.openPortraitArranger(this.character());
  }

  /** Names the portrait the piece currently shows, from the name field under the thumbnails. */
  setPortraitName(event: Event): void {
    const char = this.character();
    const element = portraitElementAt(char, this.readKomaIndex(char));
    if (!element) return;
    setPortraitNameOf(element, (event.target as HTMLInputElement).value);
    char.update();
  }

  /** Moves where the character's portrait stands in chat, from the arrows beside the position. */
  setPortraitPos(pos: number): void {
    this.character().portraitPosition = clamp(pos, 0, MAX_PORTRAIT_POSITION);
  }

  /**
   * Opens the image picker and adds the chosen picture as another portrait of the character, from
   * the add button after the thumbnails.
   */
  addPortrait(): void {
    const char = this.character();
    if (!char.imageDataElement) return;
    this.modalService.open<string>(FileSelecterComponent, { isAllowedEmpty: false }).then((value) => {
      if (!value || !char.imageDataElement) return;
      const added = DataElement.create('imageIdentifier', value, { type: 'image' }, '');
      char.imageDataElement.appendChild(added);
      putPortraitsIn([added], this.folder());
      const iconEl = char.detailDataElement?.getFirstElementByName('ICON');
      if (iconEl) iconEl.value = char.imageDataElement.children.length - 1;
      char.update();
    });
  }

  /** Opens the image picker and replaces the picture of a portrait, from a press on the large portrait. */
  changePortrait(index: number): void {
    const char = this.character();
    if (!char.imageDataElement) return;
    this.modalService.open<string>(FileSelecterComponent, { isAllowedEmpty: false }).then((value) => {
      if (!value || !char.imageDataElement) return;
      const images = char.imageDataElement.children;
      if (index < images.length) {
        images[index].value = value;
        char.update();
      }
    });
  }

  /**
   * Removes a portrait from the character, from the delete button under the thumbnails.
   *
   * The last portrait cannot be removed. When the one shown on the table is removed the first
   * portrait takes its place; otherwise the piece keeps showing the same picture.
   */
  removePortrait(index: number): void {
    const char = this.character();
    if (!char.imageDataElement) return;
    const images = char.imageDataElement.children;
    if (images.length <= 1) return;
    const picture = images[index] as DataElement | undefined;
    if (picture) removePortraits(char, [picture]);
  }

  /**
   * Opens a small panel by the pointer for copying another character's pictures onto this one, from
   * the import button under the portraits.
   */
  showImportImages(): void {
    const char = this.character();
    const coordinate = this.pointerDeviceService.pointers[0];
    const option: PanelOption = {
      left: coordinate.x - 250,
      top: coordinate.y - 175,
      width: 350,
      height: 250,
      title: this.translateFn('feature.inventory.sheet.imageCopyTitle', { name: char.name }),
      about: char,
    };
    const component = this.panelService.open<ImportCharacterImgComponent>(ImportCharacterImgComponent, option);
    component.tabletopObject = char;
  }

  /**
   * Opens the dialog that sets how the character's portraits sit in a cut-in's portrait slot,
   * starting on the one the piece shows, from the button under the portraits.
   */
  openCutInFit(): void {
    const char = this.character();
    const option: CutInPortraitFitDialogOption = {
      characterIdentifier: char.identifier,
      pictureIdentifier: `${portraitElementAt(char, this.readKomaIndex(char))?.value ?? ''}`,
    };
    void this.modalService.open(CutInPortraitFitDialogComponent, option);
  }

  private pictures(): DataElement[] {
    return [...(this.character().imageDataElement?.children ?? [])] as DataElement[];
  }

  private picturesOf(identifiers: readonly string[]): DataElement[] {
    return this.pictures().filter(({ identifier }) => identifiers.includes(identifier));
  }

  private readKomaIndex(char: GameCharacter): number {
    return char.shownPicture;
  }
}
