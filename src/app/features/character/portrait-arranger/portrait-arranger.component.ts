import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { PortraitKeepingService } from '@axe/application/character/portrait-keeping.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { type ContextMenuAction, ContextMenuService } from '@axe/application/ui/context-menu.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { ImageStorage } from '@axe/core/storage/image-storage';
import {
  portraitNameOf,
  portraitPlaceOf,
  removePortraits,
  setPortraitNameOf,
  usePortraitFolder,
} from '@axe/domain/character/character-portrait';
import type { GameCharacter } from '@axe/domain/character/game-character';
import {
  addPortraitFolder,
  EVERY_PORTRAIT,
  FOLDER_NAME_LENGTH,
  orderPortraitFolders,
  portraitFolderInUse,
  portraitFolderOf,
  portraitFoldersOf,
  portraitPlacesIn,
  putPortraitsIn,
  removePortraitFolder,
  renamePortraitFolder,
  setFolderPiece,
} from '@axe/domain/character/portrait-folders';
import { movedBeside } from '@axe/domain/character/portrait-order';
import { DataElement } from '@axe/domain/data/data-element';
import { FileSelecterComponent } from '@axe/ui/components/file-selecter/file-selecter.component';
import { AutoFocusDirective } from '@axe/ui/directives/auto-focus.directive';
import { KeyPressDirective } from '@axe/ui/directives/key-press.directive';
import { type TileDrop, type TileHandover, TileSortDirective } from '@axe/ui/dragging/tile-sort.directive';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { TranslocoModule } from '@jsverse/transloco';

interface PortraitTile {
  readonly identifier: string;
  readonly index: number;
  readonly name: string;
  readonly url: string;
  /** Whether the piece shows it on the table. */
  readonly isShown: boolean;
}

/** Something done with the portraits chosen, as the bar over them offers it. */
interface PortraitTool {
  readonly key: string;
  readonly icon: string;
  readonly name: string;
  readonly isOff?: boolean;
  /** Whether it goes by its mark alone until there is much room, for the bar to stay one row whatever is chosen. */
  readonly isBrief?: boolean;
  readonly run: (button: HTMLElement) => void;
}

interface FolderRow {
  readonly name: string;
  readonly count: number;
  readonly isInUse: boolean;
}

/**
 * The window a character's portraits are put in order in: its folders down the left, and the portraits
 * of the one looked at beside them, large enough to tell a face from another. Any number of them are
 * chosen and moved together, beside another one or over into a folder.
 *
 * Looking at a folder does not take it into use; that is asked for on its own, as it turns what the
 * character speaks with for everyone.
 */
@Component({
  selector: 'portrait-arranger',
  templateUrl: './portrait-arranger.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: '@container flex h-full min-h-0 flex-col text-[12px]', '(keydown)': 'keys($event)' },
  imports: [AutoFocusDirective, KeyPressDirective, SafePipe, TileSortDirective, TranslocoModule],
})
export class PortraitArrangerComponent {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly images = inject(ImageStorage);
  private readonly keeping = inject(PortraitKeepingService);
  private readonly permission = inject(RolePermissionService);
  private readonly contextMenu = inject(ContextMenuService);
  private readonly confirm = inject(ConfirmService);
  private readonly modal = inject(ModalService);
  private readonly t = inject(TRANSLATE_FN);

  readonly character = signal<GameCharacter | null>(null);
  protected readonly nameLength = FOLDER_NAME_LENGTH;

  /** The folder looked at, the one in use as the window opens; empty for all of the portraits. */
  protected readonly looked = linkedSignal(() => portraitFolderInUse(this.character()?.imageDataElement));
  private readonly chosen = signal<ReadonlySet<string>>(new Set());
  /** The portrait a run of them is chosen from with Shift held. */
  private anchor = '';
  /** The folder or the portrait being named, by its name or its identifier. */
  protected readonly naming = signal<{ readonly kind: 'folder' | 'portrait'; readonly of: string } | null>(null);

  protected readonly mayKeep = computed(() => {
    const character = this.character();
    return character !== null && this.permission.canHandle(character);
  });

  /** Read again as the character changes, which every change made here ends in. */
  private readonly list = computed(
    () => {
      const character = this.character();
      if (!character) return null;
      this.objectChange.versionOf(character.identifier)();
      return character.imageDataElement;
    },
    { equal: () => false }
  );

  protected readonly folders = computed<FolderRow[]>(() => {
    const images = this.list();
    if (!images) return [];
    const inUse = portraitFolderInUse(images);
    return portraitFoldersOf(images).map(({ name }) => ({
      name,
      count: portraitPlacesIn(images, name).length,
      isInUse: name === inUse,
    }));
  });

  protected readonly total = computed(() => this.list()?.children.length ?? 0);
  protected readonly everyInUse = computed(() => portraitFolderInUse(this.list()) === EVERY_PORTRAIT);

  /** The folder looked at, while it is there. */
  protected readonly folder = computed(() => {
    const looked = this.looked();
    return this.folders().some(({ name }) => name === looked) ? looked : EVERY_PORTRAIT;
  });

  protected readonly tiles = computed<PortraitTile[]>(() => {
    this.objectChange.fileVersion();
    const images = this.list();
    const shown = this.character()?.shownPicture ?? 0;
    return portraitPlacesIn(images, this.folder()).map((index) => {
      const picture = images!.children[index] as DataElement;
      return {
        identifier: picture.identifier,
        index,
        name: portraitNameOf(picture),
        url: this.images.get(`${picture.value ?? ''}`)?.url ?? '',
        isShown: index === Math.min(shown, images!.children.length - 1),
      };
    });
  });

  /** The portraits chosen of those listed, in order. */
  protected readonly held = computed(() => this.tiles().filter(({ identifier }) => this.chosen().has(identifier)));

  /** The picture the piece takes with the folder looked at; null for one that leaves the piece as it is. */
  protected readonly folderPiece = computed(() => {
    const character = this.character();
    const piece = portraitFoldersOf(this.list()).find(({ name }) => name === this.folder())?.piece ?? '';
    if (!character || piece === '') return null;
    const place = portraitPlaceOf(character, piece, this.folder());
    const picture = character.imageDataElement?.children[place] as DataElement | undefined;
    return { name: portraitNameOf(picture), url: this.images.get(piece)?.url ?? '' };
  });

  protected readonly isLookedInUse = computed(() => portraitFolderInUse(this.list()) === this.folder());

  /** What the bar offers to do with the portraits chosen: what is done with one alone only while one is. */
  protected readonly tools = computed<PortraitTool[]>(() => {
    if (!this.mayKeep()) return [];
    const said = (key: string) => this.t(`feature.character.portraits.${key}`);
    const isWhole = this.held().length === this.tiles().length;
    const tools: PortraitTool[] = [
      { key: 'move', icon: 'drive_file_move', name: said('moveTo'), run: (button) => this.openFolders(button) },
      {
        key: 'front',
        icon: 'vertical_align_top',
        name: said('toFront'),
        isOff: isWhole,
        run: () => this.moveToEnd('before'),
      },
      {
        key: 'back',
        icon: 'vertical_align_bottom',
        name: said('toBack'),
        isOff: isWhole,
        run: () => this.moveToEnd('after'),
      },
    ];
    const [one, ...others] = this.held();
    if (one && others.length < 1) {
      tools.push(
        {
          key: 'show',
          isBrief: true,
          icon: 'person_pin',
          name: said('show'),
          isOff: one.isShown,
          run: () => this.show(),
        },
        {
          key: 'rename',
          isBrief: true,
          icon: 'edit',
          name: said('rename'),
          run: () => this.namePortrait(one.identifier),
        },
        { key: 'replace', isBrief: true, icon: 'swap_horiz', name: said('replace'), run: () => void this.replace() }
      );
    }
    const isLast = this.total() < 2;
    const remove = this.t('common.button.delete');
    return [...tools, { key: 'delete', icon: 'delete', name: remove, isOff: isLast, run: () => void this.remove() }];
  });

  protected readonly isChosen = (identifier: string): boolean => this.chosen().has(identifier);

  /** What a tile lifted brings with it: all that are chosen where it is one of them, and it alone otherwise. */
  protected readonly heldWith = (tile: string): readonly string[] => {
    if (!this.mayKeep()) return [];
    if (this.chosen().has(tile)) return this.held().map(({ identifier }) => identifier);
    this.choose([tile]);
    return [tile];
  };

  /** Looks at a folder, with nothing in it chosen yet. */
  protected look(name: string): void {
    this.looked.set(name);
    this.choose([]);
  }

  /** Chooses a portrait: alone, with those before it with Ctrl or a finger, or the run up to it with Shift. */
  protected press(event: MouseEvent, tile: PortraitTile): void {
    const { identifier } = tile;
    const adds = event.ctrlKey || event.metaKey || (event as PointerEvent).pointerType === 'touch';
    if (event.shiftKey && this.anchor) {
      const order = this.tiles().map((one) => one.identifier);
      const [from, to] = [order.indexOf(this.anchor), order.indexOf(identifier)].sort((a, b) => a - b);
      this.chosen.set(new Set(order.slice(Math.max(0, from), to + 1)));
      return;
    }
    this.anchor = identifier;
    if (!adds) {
      this.choose([identifier]);
      return;
    }
    const next = new Set(this.chosen());
    if (!next.delete(identifier)) next.add(identifier);
    this.chosen.set(next);
  }

  /** Lets go of the portraits chosen on a press beside them, as Escape does. */
  protected pressBeside(event: Event): void {
    if (event.target === event.currentTarget) this.choose([]);
  }

  /** Ctrl+A chooses every portrait listed, Delete takes the chosen off, F2 names the one chosen, and Escape lets go of them. */
  protected keys(event: KeyboardEvent): void {
    if ((event.target as HTMLElement).closest('input')) return;
    if ((event.ctrlKey || event.metaKey) && event.key === 'a') this.choose(this.tiles().map((tile) => tile.identifier));
    else if (event.key === 'Delete' && this.held().length > 0) void this.remove();
    else if (event.key === 'F2' && this.held().length === 1) this.namePortrait(this.held()[0].identifier);
    else if (event.key === 'Escape' && this.held().length > 0) this.choose([]);
    else return;
    event.preventDefault();
    event.stopPropagation();
  }

  /** Puts what was carried beside the portrait it was let go of on. */
  protected drop({ held, over, side }: TileDrop): void {
    const beside = this.pictureOf(over);
    const order = beside && movedBeside(this.pictures(), this.picturesOf(held), beside, side);
    if (order) this.arrange(order);
  }

  /** Puts what was carried in the folder it was let go of on. */
  protected hand({ held, into }: TileHandover): void {
    this.moveTo(into, this.picturesOf(held));
  }

  /** Puts the chosen at the head or the foot of what is listed. */
  protected moveToEnd(side: 'before' | 'after'): void {
    const held = this.held().map(({ identifier }) => identifier);
    const others = this.tiles().filter(({ identifier }) => !held.includes(identifier));
    const beside = side === 'before' ? others[0] : others.at(-1);
    if (beside) this.drop({ held, over: beside.identifier, side });
  }

  /** Lists the folders the chosen may be moved into, and one more to be made for them. */
  protected openFolders(button: HTMLElement): void {
    const { left, bottom } = button.getBoundingClientRect();
    this.contextMenu.open({ x: left, y: bottom }, this.folderActions(), this.t('feature.character.portraits.moveTo'));
  }

  private folderActions(): ContextMenuAction[] {
    const pictures = this.picturesOf(this.held().map(({ identifier }) => identifier));
    const into = [EVERY_PORTRAIT, ...this.folders().map(({ name }) => name)];
    return [
      ...into.map((name) => ({
        name: name || this.t('common.folder.none'),
        enabled: pictures.some((picture) => portraitFolderOf(picture) !== name),
        action: () => this.moveTo(name, pictures),
      })),
      { name: this.t('common.folder.newFolder'), action: () => this.moveTo(this.makeFolder(), pictures) },
    ];
  }

  /** Lists what may be done with a portrait on a right-click, choosing it first where it is not chosen. */
  protected openMenuOf(event: MouseEvent, tile: PortraitTile): void {
    event.preventDefault();
    if (!this.mayKeep()) return;
    if (!this.chosen().has(tile.identifier)) this.choose([tile.identifier]);
    const isOne = this.held().length === 1;
    this.contextMenu.open(
      { x: event.clientX, y: event.clientY },
      [
        { name: this.t('feature.character.portraits.show'), enabled: isOne, action: () => this.show() },
        {
          name: this.t('feature.character.portraits.rename'),
          enabled: isOne,
          action: () => this.namePortrait(tile.identifier),
        },
        { name: this.t('feature.character.portraits.replace'), enabled: isOne, action: () => void this.replace() },
        { name: this.t('feature.character.portraits.toFront'), action: () => this.moveToEnd('before') },
        { name: this.t('feature.character.portraits.toBack'), action: () => this.moveToEnd('after') },
        { name: this.t('feature.character.portraits.moveTo'), subActions: this.folderActions() },
        { name: this.t('common.button.delete'), action: () => void this.remove() },
      ],
      tile.name || this.t('ui.portraitPicker.unnamed', { index: tile.index + 1 })
    );
  }

  /** Has the piece show the portrait chosen on the table. */
  protected show(): void {
    const [tile] = this.held();
    if (tile) this.character()?.showPicture(tile.index);
  }

  /** Has the piece show the portrait chosen whenever the folder looked at is taken into use. */
  protected setPiece(): void {
    const picture = this.pictureOf(this.held()[0]?.identifier ?? '');
    this.change((images) => setFolderPiece(images, this.folder(), `${picture?.value ?? ''}`));
  }

  protected clearPiece(): void {
    this.change((images) => setFolderPiece(images, this.folder(), ''));
  }

  /** Takes the folder looked at into use, for everyone. */
  protected use(): void {
    const character = this.character();
    if (character && this.mayKeep()) usePortraitFolder(character, this.folder());
  }

  /** Makes a folder and has it named at once. */
  protected addFolder(): void {
    this.look(this.makeFolder());
    this.naming.set({ kind: 'folder', of: this.looked() });
  }

  protected nameFolder(name: string): void {
    if (this.mayKeep()) this.naming.set({ kind: 'folder', of: name });
  }

  protected namePortrait(identifier: string): void {
    if (this.mayKeep()) this.naming.set({ kind: 'portrait', of: identifier });
  }

  /** Writes the name typed for what is being named; one that may not be given leaves it as it was. */
  protected takeName(event: Event): void {
    const naming = this.naming();
    if (!naming) return;
    this.naming.set(null);
    const wanted = (event.target as HTMLInputElement).value;
    if (naming.kind === 'portrait') {
      const picture = this.pictureOf(naming.of);
      this.change(() => picture && setPortraitNameOf(picture, wanted));
      return;
    }
    const wasLooked = this.looked() === naming.of;
    this.change((images) => {
      const name = renamePortraitFolder(images, naming.of, wanted);
      if (name !== null && wasLooked) this.looked.set(name);
    });
  }

  protected leaveName(event: Event): void {
    event.stopPropagation();
    this.naming.set(null);
  }

  /** Takes a folder away after asking, its portraits left in the list. */
  protected async removeFolder(name: string): Promise<void> {
    const count = this.folders().find((folder) => folder.name === name)?.count ?? 0;
    const message = this.t('common.folder.confirmDelete', { name, count });
    const okLabel = this.t('common.button.delete');
    if (count > 0 && !(await this.confirm.ask({ message, okLabel, danger: true }))) return;
    this.change((images) => removePortraitFolder(images, name));
  }

  /** Puts a folder beside the one it was let go of on. */
  protected dropFolder({ held, over, side }: TileDrop): void {
    const names = this.folders().map(({ name }) => name);
    const order = movedBeside(names, held, over, side);
    if (order) this.change((images) => orderPortraitFolders(images, order));
  }

  /** Lists what may be done with a folder on a right-click. */
  protected openMenuOfFolder(event: MouseEvent, { name, isInUse }: FolderRow): void {
    event.preventDefault();
    if (!this.mayKeep()) return;
    this.look(name);
    this.contextMenu.open(
      { x: event.clientX, y: event.clientY },
      [
        { name: this.t('feature.character.portraits.use'), enabled: !isInUse, action: () => this.use() },
        { name: this.t('common.folder.rename'), action: () => this.nameFolder(name) },
        { name: this.t('common.folder.delete'), action: () => void this.removeFolder(name) },
      ],
      name
    );
  }

  /** Picks a picture and adds it as another portrait, in the folder looked at. */
  protected async add(): Promise<void> {
    const value = await this.modal.open<string>(FileSelecterComponent, { isAllowedEmpty: false });
    if (!value) return;
    this.change((images) => {
      const added = DataElement.create('imageIdentifier', value, { type: 'image' }, '');
      images.appendChild(added);
      putPortraitsIn([added], this.folder());
      this.choose([added.identifier]);
    });
  }

  /** Picks another picture for the portrait chosen, its name and its place kept. */
  protected async replace(): Promise<void> {
    const picture = this.pictureOf(this.held()[0]?.identifier ?? '');
    const value = await this.modal.open<string>(FileSelecterComponent, { isAllowedEmpty: false });
    if (value && picture) this.change(() => (picture.value = value));
  }

  /** Takes the portraits chosen off after asking; the last of a character's stays. */
  protected async remove(): Promise<void> {
    const pictures = this.picturesOf(this.held().map(({ identifier }) => identifier));
    if (pictures.length < 1 || this.total() < 2 || !this.mayKeep()) return;
    const message = this.t('feature.character.portraits.confirmDelete', { count: pictures.length });
    if (!(await this.confirm.ask({ message, okLabel: this.t('common.button.delete'), danger: true }))) return;
    const character = this.character();
    if (character) removePortraits(character, pictures);
    this.choose([]);
  }

  private moveTo(folder: string, pictures: readonly DataElement[]): void {
    this.change(() => putPortraitsIn(pictures, folder));
    this.choose([]);
  }

  private makeFolder(): string {
    let made = EVERY_PORTRAIT;
    this.change((images) => {
      for (let index = this.folders().length + 1; made === EVERY_PORTRAIT; index++) {
        made = addPortraitFolder(images, this.t('common.folder.defaultName', { index })) ?? EVERY_PORTRAIT;
      }
    });
    return made;
  }

  private arrange(order: readonly DataElement[]): void {
    const character = this.character();
    if (character && this.mayKeep()) this.keeping.arrange(character, order);
  }

  /** Changes the list, where this seat may, and tells the room of it. */
  private change(make: (images: DataElement) => unknown): void {
    const character = this.character();
    const images = character?.imageDataElement;
    if (!images || !this.mayKeep()) return;
    make(images);
    character.update();
  }

  private choose(identifiers: readonly string[]): void {
    this.chosen.set(new Set(identifiers));
    this.anchor = identifiers[0] ?? '';
  }

  private pictures(): DataElement[] {
    return [...(this.character()?.imageDataElement?.children ?? [])] as DataElement[];
  }

  private picturesOf(identifiers: readonly string[]): DataElement[] {
    return this.pictures().filter(({ identifier }) => identifiers.includes(identifier));
  }

  private pictureOf(identifier: string): DataElement | undefined {
    return this.pictures().find((picture) => picture.identifier === identifier);
  }
}
