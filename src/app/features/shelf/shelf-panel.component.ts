import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ShelfService, WHOLE_SHEET_TAG } from '@axe/application/shelf/shelf.service';
import { goesOnShelf } from '@axe/application/shelf/shelf-menu.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { HeldPieceService } from '@axe/application/tabletop/held-piece.service';
import { PlacingService } from '@axe/application/tabletop/placing.service';
import { MobileLayoutService } from '@axe/application/ui/mobile-layout.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { Logger } from '@axe/core/logging/logger';
import { Network } from '@axe/core/network/network';
import { SHELF_KINDS, type ShelfEntry, type ShelfKind } from '@axe/core/storage/shelf-store';
import { readZipEntries } from '@axe/core/storage/zip-archive';
import type { ZipEntry } from '@axe/core/storage/zip-archive-message';
import { ObjectStore } from '@axe/core/sync/object-store';
import { formatSnapshotByteSize, formatSnapshotSavedAt } from '@axe/core/util/snapshot-format';
import { GameCharacter } from '@axe/domain/character/game-character';
import { shelfFolderNames, shelfFoldersOf, shelfUsage } from '@axe/domain/shelf/shelf-list';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { SHELF_DRAG_TYPE, ShelfCarryService } from '@axe/features/shelf/shelf-carry.service';
import { ShelfHandsService } from '@axe/features/shelf/shelf-hands.service';
import { ShelfInboxService } from '@axe/features/shelf/shelf-inbox.service';
import { ShelfPictures } from '@axe/features/shelf/shelf-pictures';
import { UiEmptyStateComponent } from '@axe/ui/components/empty-state/empty-state.component';
import { TextTooltipDirective } from '@axe/ui/directives/text-tooltip.directive';
import { TranslocoModule } from '@jsverse/transloco';

/** The mark a thing is listed by where it has no picture. */
const KIND_ICONS: Readonly<Record<ShelfKind, string>> = {
  piece: 'person',
  sheet: 'description',
  thing: 'category',
  room: 'meeting_room',
};

/** The mark a thing off the table is listed by where it has no picture, by the kind it is synced as. */
const THING_ICONS: Readonly<Record<string, string>> = {
  card: 'style',
  'card-stack': 'style',
  coin: 'monetization_on',
  'dice-symbol': 'casino',
  'floor-picture': 'wallpaper',
  'light-source': 'lightbulb',
  range: 'radar',
  'table-ambience': 'water_drop',
  'table-mask': 'texture',
  terrain: 'terrain',
  'text-note': 'sticky_note_2',
  'white-board': 'draw',
};

/** One thing as a card of the list. */
interface ShelfCard {
  readonly entry: ShelfEntry;
  readonly name: string;
  readonly picture: string | null;
  readonly icon: string;
  readonly note: string;
  /** The whole of its name, when it was put by and how large it is, said on pointing at it. */
  readonly told: string;
}

/**
 * The panel of this browser's own shelf: the pieces, sheets, things off the table and rooms put by, by the
 * folders they are filed in, to be dragged onto the table or brought out with a press; and what is kept of
 * the one picked, its name, its folder and what can be done with it.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'shelf-panel',
  templateUrl: './shelf-panel.component.html',
  imports: [FormsModule, TextTooltipDirective, TranslocoModule, UiEmptyStateComponent],
  providers: [ShelfCarryService],
  host: { class: 'block h-full', '(window:focus)': 'reload()' },
})
export class ShelfPanelComponent {
  private readonly shelf = inject(ShelfService);
  private readonly hands = inject(ShelfHandsService);
  private readonly inbox = inject(ShelfInboxService);
  private readonly placing = inject(PlacingService);
  private readonly selection = inject(SelectionSignalService);
  private readonly heldPiece = inject(HeldPieceService);
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly permission = inject(RolePermissionService);
  private readonly snackbar = inject(SnackbarService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly mobile = inject(MobileLayoutService);
  private readonly panel = inject(PanelService);
  private readonly pictures = new ShelfPictures();

  protected readonly kinds = SHELF_KINDS;
  protected readonly kind = signal<ShelfKind>('piece');
  protected readonly words = signal('');
  protected readonly isUsable = this.shelf.isUsable;
  /** Whether something is being carried on the table, which can be let go of here. */
  protected readonly isCarrying = computed(() => this.heldPiece.held() !== null && this.permission.canEditTabletop());
  protected readonly mayLay = computed(() => this.permission.canEditTabletop());
  protected readonly isBusy = signal(false);
  protected readonly roomName = signal(Network.peerContext?.roomName || this.t('app.roomDataDefault'));

  protected readonly folders = computed(() =>
    shelfFoldersOf(this.shelf.entries(), this.kind(), this.words()).map(({ name, entries }) => ({
      name,
      cards: entries.map((entry) => this.cardOf(entry)),
    }))
  );
  protected readonly folderNames = computed(() => shelfFolderNames(this.shelf.entries(), this.kind()));
  protected readonly usage = computed(() => {
    const { count, bytes } = shelfUsage(this.shelf.entries());
    return { count, size: formatSnapshotByteSize(bytes) };
  });

  private readonly pickedId = signal<string | null>(null);
  protected readonly picked = computed(() => {
    const entry = this.shelf.entries().find(({ id }) => id === this.pickedId());
    return entry && entry.kind === this.kind() ? this.cardOf(entry) : null;
  });

  /** What is picked out on the table, the one pressed last standing for itself where nothing is gathered. */
  private readonly chosen = computed(() => {
    const gathered = [...this.selection.selectedObjects()];
    const last = this.selection.selectedObject()?.identifier;
    const identifiers = gathered.length > 0 ? gathered : last ? [last] : [];
    return identifiers.flatMap((identifier) => {
      this.objectChange.versionOf(identifier)();
      const object = this.objectStore.get(identifier);
      return object instanceof TabletopObject && goesOnShelf(object) ? [object] : [];
    });
  });
  protected readonly chosenPieces = computed(() => this.chosen().filter((one) => one instanceof GameCharacter));
  /** What of the table the button above the list puts on the shelf: pieces among the pieces, the rest among the things. */
  protected readonly keepable = computed(() =>
    this.kind() === 'thing' ? this.chosen().filter((one) => !(one instanceof GameCharacter)) : this.chosenPieces()
  );
  /** The one thing picked out on the table that can take the place of the one picked here. */
  protected readonly successor = computed(() => {
    const entry = this.picked()?.entry;
    const fitting = this.chosen().filter(({ aliasName }) => aliasName === entry?.tag);
    return fitting.length === 1 ? fitting[0] : null;
  });

  constructor() {
    inject(ShelfCarryService);
    this.reload();
    effect(() => {
      const entries = this.shelf.entries();
      untracked(() => this.pictures.keepOnly(entries));
    });
    effect(() => {
      const dropped = this.inbox.dropped();
      if (!dropped) return;
      untracked(() => {
        this.inbox.dropped.set(null);
        void this.takeIn(dropped);
      });
    });
    inject(DestroyRef).onDestroy(() => this.pictures.keepOnly([]));
  }

  /** Reads the shelf again, as another page of this browser may have changed it. */
  protected reload(): void {
    void this.shelf.load();
  }

  protected countOf(kind: ShelfKind): number {
    return this.shelf.entries().filter((entry) => entry.kind === kind).length;
  }

  protected show(kind: ShelfKind): void {
    this.kind.set(kind);
    this.pickedId.set(null);
  }

  protected pick(entry: ShelfEntry): void {
    this.pickedId.update((id) => (id === entry.id ? null : entry.id));
  }

  protected isPicked(entry: ShelfEntry): boolean {
    return this.pickedId() === entry.id;
  }

  protected startDrag(event: DragEvent, entry: ShelfEntry): void {
    event.dataTransfer?.setData(SHELF_DRAG_TYPE, entry.id);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copy';
  }

  /**
   * Holds a thing ready to be put down by the next press on the table; a room is opened. On a small screen,
   * where the panel stands over the table, it goes out of the way of that press.
   */
  protected bringOut(entry: ShelfEntry): void {
    this.pickedId.set(entry.id);
    if (entry.kind === 'room') {
      void this.hands.openRoom(entry);
      return;
    }
    if (!this.mayLay()) return;
    const { name, icon } = this.cardOf(entry);
    this.placing.arm({
      id: `shelf-${entry.id}`,
      icon,
      name,
      make: (position) => void this.hands.bringOut(entry, position),
    });
    if (this.mobile.isActive()) this.panel.close();
  }

  protected fillIn(entry: ShelfEntry): void {
    void this.hands.fillIn(entry, this.chosenPieces());
  }

  protected keepChosen(): Promise<void> {
    return this.whileBusy(async () => {
      if (this.kind() !== 'sheet') return this.hands.keep(this.keepable());
      const [piece] = this.chosenPieces();
      const detail = piece?.detailDataElement;
      if (detail) await this.hands.keepSheet(detail, piece.name, true);
    });
  }

  protected update(entry: ShelfEntry): Promise<void> {
    return this.whileBusy(async () => {
      const object = this.successor();
      if (object) await this.hands.update(entry, object);
    });
  }

  protected keepRoom(replacing?: ShelfEntry): Promise<void> {
    const name = replacing?.name ?? (this.roomName().trim() || this.t('app.roomDataDefault'));
    return this.whileBusy(() => this.hands.keepRoom(name, replacing));
  }

  protected rename(entry: ShelfEntry, event: Event): void {
    const name = (event.target as HTMLInputElement).value.trim();
    if (name !== entry.name) void this.shelf.change(entry, { name });
  }

  protected file(entry: ShelfEntry, event: Event): void {
    const folder = (event.target as HTMLInputElement).value.trim();
    if (folder !== entry.folder) void this.shelf.change(entry, { folder });
  }

  /** Takes a thing off the shelf, offering to put it back. */
  protected async remove(entry: ShelfEntry): Promise<void> {
    if (!(await this.shelf.takeOff(entry))) return;
    this.snackbar.show(this.t('feature.shelf.removed', { name: this.cardOf(entry).name }), {
      action: { label: this.t('feature.history.undo'), run: () => void this.shelf.putBack(entry) },
    });
  }

  protected writeOut(): Promise<void> {
    return this.whileBusy(() => this.shelf.writeOut(this.t('feature.shelf.fileName')));
  }

  protected async choose(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      await this.takeIn(await readZipEntries(file));
    } catch (reason) {
      Logger.warn('[Shelf] zipを読めませんでした', reason);
      this.snackbar.show(this.t('feature.shelf.notShelf'));
    }
  }

  private takeIn(entries: readonly ZipEntry[]): Promise<void> {
    return this.whileBusy(async () => {
      const count = await this.shelf.readIn(entries);
      this.snackbar.show(
        count === null ? this.t('feature.shelf.notShelf') : this.t('feature.shelf.takenIn', { count })
      );
    });
  }

  private async whileBusy(work: () => Promise<void>): Promise<void> {
    if (this.isBusy()) return;
    this.isBusy.set(true);
    try {
      await work();
    } finally {
      this.isBusy.set(false);
    }
  }

  private cardOf(entry: ShelfEntry): ShelfCard {
    const kind = entry.kind === 'copied' ? 'thing' : entry.kind;
    const name = entry.name || this.t('feature.shelf.unnamed');
    const size = formatSnapshotByteSize(shelfUsage([entry]).bytes);
    return {
      entry,
      name,
      picture: this.pictures.urlOf(entry),
      icon: THING_ICONS[entry.tag] ?? KIND_ICONS[kind],
      note: this.noteOf(entry, kind),
      told: this.t('feature.shelf.told', { name, savedAt: formatSnapshotSavedAt(entry.savedAt), size }),
    };
  }

  private noteOf(entry: ShelfEntry, kind: ShelfKind): string {
    if (kind === 'thing') return this.t(`feature.boardSwitch.thing.${entry.tag}`);
    if (kind === 'sheet') return this.t(`feature.shelf.${entry.tag === WHOLE_SHEET_TAG ? 'sheetWhole' : 'sheetPart'}`);
    return new Date(entry.savedAt).toLocaleDateString();
  }
}
