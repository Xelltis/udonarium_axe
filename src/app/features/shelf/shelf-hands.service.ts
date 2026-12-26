import { inject, Injectable } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { type PointerCoordinate, PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { shelfNameOf, ShelfService } from '@axe/application/shelf/shelf.service';
import type { ShelfHands } from '@axe/application/shelf/shelf-hands';
import { goesOnShelf } from '@axe/application/shelf/shelf-menu.service';
import { ShelfPlaceService } from '@axe/application/shelf/shelf-place.service';
import { type CarryOutRefusal, CarryOutService } from '@axe/application/tabletop/carry-out.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { Network } from '@axe/core/network/network';
import { isNetworkIsolated } from '@axe/core/network/network-isolation';
import type { ShelfEntry } from '@axe/core/storage/shelf-store';
import type { GameObject } from '@axe/core/sync/game-object';
import { GameCharacter } from '@axe/domain/character/game-character';
import type { DataElement } from '@axe/domain/data/data-element';
import { findElementTemplateOwner } from '@axe/domain/data/data-element-templates';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import type { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { tableRangeCentre } from '@axe/domain/ui/panel-dock';
import { clampToTable, isTabletopDropTarget } from '@axe/ui/tabletop/table-drop-target';

/** What becomes of a thing whose name something on the shelf goes by already, in the order they are offered. */
export const TWIN_WAYS = ['update', 'add', 'leave'] as const;

export type TwinWay = (typeof TWIN_WAYS)[number];

/** Why a thing may not go on the shelf: it may not leave the room, or this seat may not handle it. */
type ShelfRefusal = CarryOutRefusal | 'notYours';

/** How long a notice stays that says something of more than one line. */
const LONG_NOTICE_MS = 8000;

/**
 * Puts things on this browser's shelf and brings them out, as a menu, a key or the shelf's own panel asks:
 * asking the reader what becomes of a thing the shelf has already, and telling them how it went.
 */
@Injectable({ providedIn: 'root' })
export class ShelfHandsService implements ShelfHands {
  private readonly shelf = inject(ShelfService);
  private readonly place = inject(ShelfPlaceService);
  private readonly carryOut = inject(CarryOutService);
  private readonly permission = inject(RolePermissionService);
  private readonly selection = inject(SelectionSignalService);
  private readonly tablePick = inject(TablePickService);
  private readonly pointer = inject(PointerDeviceService);
  private readonly dock = inject(PanelDockService);
  private readonly modal = inject(ModalService);
  private readonly confirm = inject(ConfirmService);
  private readonly snackbar = inject(SnackbarService);
  private readonly t = inject(TRANSLATE_FN);

  /** The copy being made, which a paste asked for meanwhile waits for. */
  private copying: Promise<void> = Promise.resolve();

  async keep(objects: readonly TabletopObject[]): Promise<void> {
    const { taken, refused } = this.takable(objects);
    if (taken.length < 1 || !(await this.isUsable())) return;
    const twins = this.twinsOf(taken);
    const way = twins.size > 0 ? await this.askOfTwins([...twins.values()]) : 'add';
    if (way === 'leave') return;
    this.tellKept(await this.shelf.keep(taken, way === 'update' ? twins : undefined), way, refused);
  }

  async keepSheet(element: DataElement, name: string, isWhole: boolean): Promise<void> {
    const owner = findElementTemplateOwner(element);
    const refusal = owner && this.refusalOf(owner);
    if (refusal) {
      this.tellRefused(refusal);
      return;
    }
    if (!(await this.isUsable())) return;
    const twin = this.shelf.sheetTwinOf(name, isWhole);
    const way = twin ? await this.askOfTwins([twin]) : 'add';
    if (way === 'leave') return;
    const kept = await this.shelf.keepSheet(element, name, isWhole, way === 'update' && twin ? twin : undefined);
    this.tellKept(kept ? [kept] : null, way, 0);
  }

  /** Puts the whole room on the shelf under a name, in the place of a room given for it or of one by that name. */
  async keepRoom(name: string, replacing?: ShelfEntry): Promise<void> {
    if (isNetworkIsolated()) {
      this.snackbar.show(this.t('app.saveWhileReplayBoard'));
      return;
    }
    if (!(await this.isUsable())) return;
    const twin =
      replacing ?? this.shelf.entries().find((entry) => entry.kind === 'room' && entry.name === name) ?? null;
    const way = twin ? await this.askOfTwins([twin]) : 'add';
    if (way === 'leave') return;
    const kept = await this.shelf.keepRoom(name, way === 'update' && twin ? twin : undefined);
    this.tellKept(kept ? [kept] : null, way, 0);
  }

  /** Puts a thing on the shelf in the place of one there, keeping the name and the folder that has. */
  async update(entry: ShelfEntry, object: TabletopObject): Promise<void> {
    const { taken } = this.takable([object]);
    if (taken.length < 1 || !(await this.isUsable())) return;
    this.tellKept(await this.shelf.keep(taken, new Map([[object, entry]])), 'update', 0);
  }

  copy(objects: readonly TabletopObject[]): Promise<void> {
    const { taken } = this.takable(objects);
    if (taken.length < 1) return Promise.resolve();
    const told =
      taken.length > 1
        ? this.t('feature.shelf.copiedAll', { count: taken.length })
        : this.t('feature.shelf.copied', { name: this.nameOf(shelfNameOf(taken[0])) });
    this.copying = this.shelf.copy(taken).then(() => this.snackbar.show(told));
    return this.copying;
  }

  async paste(): Promise<void> {
    if (!this.mayLay()) return;
    const at = this.landing();
    await this.copying;
    const things = await this.shelf.lastCopied();
    if (things.length < 1) {
      this.snackbar.show(this.t('feature.shelf.nothingCopied'));
      return;
    }
    this.pickOut(await this.place.lay(things, at));
  }

  /**
   * Brings a thing out of the shelf at a point of the table, or in the middle of what is in view: a sheet as
   * a new character with it for its own, and anything else as a copy of it.
   */
  async bringOut(entry: ShelfEntry, at: PointerCoordinate = this.middle()): Promise<void> {
    if (!this.mayLay()) return;
    const files = await this.filesOf(entry);
    if (!files) return;
    if (entry.kind !== 'sheet') {
      this.pickOut(await this.place.lay([files], at));
      return;
    }
    if (!this.permission.canMake('thing')) {
      this.snackbar.show(this.t('feature.roomSettings.pieceKeptFromPlayers'));
      return;
    }
    const made = await this.place.makeWith(files, entry, at);
    if (made) this.pickOut([made]);
  }

  /** Adds a kept sheet to the sheets of the characters given that this seat may change. */
  async fillIn(entry: ShelfEntry, characters: readonly GameCharacter[]): Promise<void> {
    const mine = characters.filter(
      (character) => this.permission.canHandle(character) && this.carryOut.refusalOf(character) === null
    );
    if (!this.permission.canEditTabletop() || mine.length < 1) {
      this.snackbar.show(this.t('feature.shelf.sheetNoPiece'));
      return;
    }
    const files = await this.filesOf(entry);
    if (!files || !(await this.place.fillIn(files, entry, mine))) return;
    this.snackbar.show(
      this.t('feature.shelf.sheetAdded', {
        sheet: this.nameOf(entry.name),
        name: mine.map(({ name }) => name).join('、'),
      })
    );
  }

  /**
   * Opens a kept room in the place of the one in play, once the reader has agreed to it: asked here on a
   * table of their own, and by the loading of any room's data while in a room with others.
   */
  async openRoom(entry: ShelfEntry): Promise<void> {
    if (!this.permission.canBringInRoom()) {
      this.snackbar.show(this.t('feature.roomSettings.roomKeptFromPlayers'));
      return;
    }
    const message = this.t('feature.shelf.openRoomConfirm', { name: this.nameOf(entry.name) });
    if (Network.peerContext?.roomName === '' && !(await this.confirm.ask(message))) return;
    const files = await this.filesOf(entry);
    if (files) await this.place.openRoom(files);
  }

  /** Whether this seat may lay anything on the table, saying so where it may not. */
  private mayLay(): boolean {
    if (this.permission.canEditTabletop()) return true;
    this.snackbar.show(this.t('feature.shelf.guest'));
    return false;
  }

  private async filesOf(entry: ShelfEntry): Promise<readonly File[] | null> {
    const files = await this.shelf.filesOf(entry);
    if (!files) this.snackbar.show(this.t('feature.shelf.unreadable', { name: this.nameOf(entry.name) }));
    return files;
  }

  /**
   * The things of these that may go on the shelf, a part whose body goes along left to go with it, and how
   * many may not. Where none may, the reader is told why.
   */
  private takable(objects: readonly TabletopObject[]): { taken: TabletopObject[]; refused: number } {
    const goesWithBody = (object: TabletopObject) =>
      object instanceof GameCharacter &&
      object.isWrittenAsPart &&
      objects.some(({ identifier }) => identifier === object.ridingOn);
    const going = objects.filter((object) => goesOnShelf(object) && !goesWithBody(object));
    const reasons = going.map((object) => this.refusalOf(object));
    const taken = going.filter((_, at) => reasons[at] === null);
    const refused = reasons.filter((reason) => reason !== null);
    if (taken.length < 1 && refused.length > 0) this.tellRefused(refused[0]);
    return { taken, refused: refused.length };
  }

  /** Why a thing may not go on the shelf from this seat, nor the sheet of one or a part of it; null where it may. */
  private refusalOf(object: GameObject): ShelfRefusal | null {
    return this.permission.canHandle(object) ? this.carryOut.refusalOf(object) : 'notYours';
  }

  private tellRefused(refusal: ShelfRefusal): void {
    this.snackbar.show(this.t(`feature.shelf.refused.${refusal}`), { ms: LONG_NOTICE_MS });
  }

  /** The things on the shelf already by the names of those about to go there, each in the place of one of them alone. */
  private twinsOf(objects: readonly TabletopObject[]): ReadonlyMap<TabletopObject, ShelfEntry> {
    const twins = new Map<TabletopObject, ShelfEntry>();
    const met = new Set<string>();
    for (const object of objects) {
      const twin = this.shelf.twinOf(object);
      if (!twin || met.has(twin.id)) continue;
      met.add(twin.id);
      twins.set(object, twin);
    }
    return twins;
  }

  private async isUsable(): Promise<boolean> {
    await this.shelf.load();
    if (this.shelf.isUsable()) return true;
    this.snackbar.show(this.t('feature.shelf.unusable'), { ms: LONG_NOTICE_MS });
    return false;
  }

  private async askOfTwins(twins: readonly ShelfEntry[]): Promise<TwinWay> {
    const message =
      twins.length > 1
        ? this.t('feature.shelf.twin.askAll', { count: twins.length })
        : this.t('feature.shelf.twin.ask', { name: this.nameOf(twins[0].name) });
    const way = await this.modal.openLazy<TwinWay>(
      () => import('@axe/features/shelf/shelf-twin-dialog.component').then((m) => m.ShelfTwinDialogComponent),
      { title: this.t('feature.shelf.title'), message }
    );
    return way && TWIN_WAYS.includes(way) ? way : 'leave';
  }

  private tellKept(kept: readonly ShelfEntry[] | null, way: 'update' | 'add', refused: number): void {
    if (!kept) {
      this.snackbar.show(this.t('feature.shelf.full'), { ms: LONG_NOTICE_MS });
      return;
    }
    const said = way === 'update' ? 'updated' : 'kept';
    const told =
      kept.length > 1
        ? this.t(`feature.shelf.${said}All`, { count: kept.length })
        : this.t(`feature.shelf.${said}`, { name: this.nameOf(kept[0].name) });
    this.snackbar.show(refused > 0 ? told + this.t('feature.shelf.someRefused', { count: refused }) : told);
  }

  private nameOf(name: string): string {
    return name || this.t('feature.shelf.unnamed');
  }

  private pickOut(objects: readonly TabletopObject[]): void {
    if (objects.length > 0) this.selection.replaceSelection(objects.map(({ identifier }) => identifier));
  }

  /** Where a thing pasted goes: under the pointer while it is over the table, or else in the middle of what is in view. */
  private landing(): PointerCoordinate {
    const { x, y } = this.pointer.pointers[0];
    if (!isTabletopDropTarget(document.elementFromPoint(x, y))) return this.middle();
    return clampToTable(this.tablePick.landingAt(x, y), TableSelecter.instance.viewTable);
  }

  private middle(): PointerCoordinate {
    const { x, y } = tableRangeCentre(this.dock.tableRange());
    return clampToTable(this.tablePick.landingAt(x, y), TableSelecter.instance.viewTable);
  }
}
