import { DOCUMENT } from '@angular/common';
import { computed, DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { FunctionalPaintService } from '@axe/application/tabletop/functional-paint.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { type MapDraft, MapDraftStore } from '@axe/core/storage/map-draft-store';
import { ObjectStore } from '@axe/core/sync/object-store';
import { type MapScene, newId } from '@axe/domain/map-editor/scene';
import {
  changesWaiting,
  NOTHING_ON_TABLE,
  onTableReadBack,
  readSceneOnTable,
} from '@axe/domain/map-editor/scene-on-table';
import { laidFoundAgain, thingsOfBlocks } from '@axe/domain/map-editor/scene-things';
import { deserializeScene, serializeScene } from '@axe/domain/map-editor/serialize';
import { caughtUpWithTable } from '@axe/domain/map-editor/storey-things';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import type { TableSnapshot } from '@axe/domain/tabletop/table-snapshot';
import { MapEditorFilesService } from '@axe/features/map-editor/editor/map-editor-files.service';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import { collectSceneImageIds, putBackSceneImages } from '@axe/infrastructure/map-editor/scene-archive-images';

/** How long the map is left alone after a change before it is kept as it stands, in milliseconds. */
const REST_MS = 400;
/** How many maps still being made are kept at most, those kept last. */
const MOST_KEPT = 6;

/**
 * Keeps the map being made on this device as it is changed, for as long as it holds anything the table was
 * not given, so that closing the editor or the page loses none of it, and takes it up again where the same
 * table is opened. How many changes the table is waiting for is counted along with it.
 */
@Injectable()
export class MapEditorDraftsService {
  private readonly state = inject(MapEditorState);
  private readonly files = inject(MapEditorFilesService);
  private readonly imageStorage = inject(ImageStorage);
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly tabletop = inject(TabletopService);
  private readonly functionalPaint = inject(FunctionalPaintService);
  private readonly document = inject(DOCUMENT);
  private readonly store = MapDraftStore.instance;

  private readonly counted = signal(0);
  private readonly changing = signal(false);
  private readonly keeping = signal<'kept' | 'refused' | null>(null);
  /** How many changes the map holds that the table was not given, as last counted. */
  readonly waiting = this.counted.asReadonly();
  /** Whether there may be anything to give the table: a change just made is not counted yet. */
  readonly mayPutOut = computed(() => this.counted() > 0 || this.changing());
  /** Whether what waits is kept on this device, or could not be; null while nothing waits, or it is still being kept. */
  readonly kept = this.keeping.asReadonly();
  /** The map this one was gone on with, until the reader puts the notice of it away. */
  readonly resumed = signal<MapDraft | null>(null);
  /** A map put by for this table that the table no longer looks like, for the reader to go on with or not. */
  readonly offered = signal<MapDraft | null>(null);

  private id = newId();
  /** The pictures kept with this map already, which are not written again. */
  private pictures = new Set<string>();
  private isStored = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private writing: Promise<void> = Promise.resolve();
  private turn = 0;

  constructor() {
    effect(() => {
      this.state.sceneTick();
      this.files.onTable();
      this.objectChange.membershipVersionOf(this.tabletop.currentTable.identifier)();
      untracked(() => this.changed());
    });
    const leaving = new AbortController();
    const listening = { signal: leaving.signal };
    this.document.addEventListener(
      'visibilitychange',
      () => {
        if (this.document.visibilityState === 'hidden') this.keepNow();
      },
      listening
    );
    this.document.defaultView?.addEventListener('pagehide', () => this.keepNow(), listening);
    inject(DestroyRef).onDestroy(() => {
      leaving.abort();
      this.keepNow();
    });
  }

  private changed(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.changing.set(true);
    this.timer = setTimeout(() => this.keepNow(), REST_MS);
  }

  /** Keeps the map as it stands without waiting for it to be left alone; does nothing where it has not changed since. */
  private keepNow(): void {
    if (this.timer === null) return;
    clearTimeout(this.timer);
    this.timer = null;
    const scene = this.state.whole;
    const waiting = changesWaiting(scene, this.files.onTable(), (identifier) => !!this.objectStore.get(identifier));
    this.counted.set(waiting);
    this.changing.set(false);
    this.turn += 1;
    const { turn } = this;
    if (waiting < 1 || this.state.isUntouched) {
      this.keeping.set(null);
      this.writing = this.writing.then(() => this.drop());
      return;
    }
    const draft = this.draftOf(scene, waiting);
    this.writing = this.writing.then(async () => {
      if (turn === this.turn) await this.write(draft, turn);
    });
  }

  private draftOf(scene: MapScene, waiting: number): MapDraft {
    const { textureIds, imageIds } = collectSceneImageIds(scene);
    const table = this.tabletop.currentTable;
    return {
      id: this.id,
      table: table.identifier,
      tableName: table.name,
      tablePicture: table.imageIdentifier,
      savedAt: Date.now(),
      waiting,
      scene: serializeScene(scene),
      onTable: JSON.stringify(this.files.onTable()),
      pictures: [...new Set([...textureIds, ...imageIds])].filter((id) => this.imageStorage.get(id)?.blob),
    };
  }

  private async write(draft: MapDraft, turn: number): Promise<void> {
    const added = draft.pictures.filter((id) => !this.pictures.has(id));
    const blobs = added.flatMap((id) => {
      const blob = this.imageStorage.get(id)?.blob;
      return blob ? [[id, blob] as const] : [];
    });
    const kept = await this.store.put(draft, new Map(blobs));
    if (kept) {
      for (const id of added) this.pictures.add(id);
      if (!this.isStored) await this.thinOut();
      this.isStored = true;
    }
    if (turn === this.turn) this.keeping.set(kept ? 'kept' : 'refused');
  }

  private async drop(): Promise<void> {
    if (!this.isStored) return;
    this.isStored = false;
    const pictures = [...this.pictures];
    this.pictures = new Set();
    await this.store.remove({ id: this.id, pictures });
  }

  /** Lets go of the maps kept longest ago, past as many as are kept. */
  private async thinOut(): Promise<void> {
    for (const old of ((await this.store.list()) ?? []).slice(MOST_KEPT)) await this.store.remove(old);
  }

  /** Lets go of the map kept, as the reader has another take its place. */
  async beginAnew(): Promise<void> {
    this.resumed.set(null);
    this.offered.set(null);
    await this.writing;
    await this.drop();
    this.id = newId();
  }

  /**
   * Goes on with the map put by for the table in view, and answers whether it did. One put by for a table that
   * no longer looks as it did is left to the reader (see {@link offered}), as it may be another room's.
   */
  async takeUp(): Promise<boolean> {
    const table = this.tabletop.currentTable;
    const drafts = (await this.store.list()) ?? [];
    const mine = drafts.filter(
      (draft) =>
        draft.table === table.identifier ||
        (draft.tableName === table.name && draft.tablePicture === table.imageIdentifier)
    );
    if (this.state.canUndo()) return false;
    for (const draft of mine) {
      const scene = this.asItStands(draft);
      if (!scene) continue;
      await this.goOnWith(draft, scene, true);
      return true;
    }
    this.offered.set(mine.find(({ table: id }) => id === table.identifier) ?? null);
    return false;
  }

  /** Goes on with the map {@link offered}, all of which the table is then waiting for. */
  async takeOffered(): Promise<void> {
    const draft = this.offered();
    const scene = draft && deserializeScene(draft.scene);
    if (!draft || !scene) return;
    await this.goOnWith(draft, scene, false);
  }

  /** Drops the map {@link offered} for good. */
  async dropOffered(): Promise<void> {
    const draft = this.offered();
    this.offered.set(null);
    if (draft) await this.store.remove(draft);
  }

  private async goOnWith(draft: MapDraft, scene: MapScene, isSameTable: boolean): Promise<void> {
    await putBackSceneImages(scene, this.imageStorage, await this.store.picturesOf(draft), () =>
      this.objectChange.notifyCollectionChanged('image-tag')
    );
    this.id = draft.id;
    this.pictures = new Set(draft.pictures);
    this.isStored = true;
    this.offered.set(null);
    this.resumed.set(draft);
    this.state.loadScene(scene);
    this.files.onTable.set(
      isSameTable
        ? onTableReadBack(readSceneOnTable(draft.onTable), JSON.parse(draft.scene) as MapScene, scene)
        : NOTHING_ON_TABLE
    );
  }

  /**
   * A map put by brought up to the table it was for, or null where the table in view is not that one: where none
   * of the blocks the map answers for is on it, or, for a map that answers for none, where its floor is another.
   */
  private asItStands(draft: MapDraft): MapScene | null {
    const scene = deserializeScene(draft.scene);
    const snapshot = this.functionalPaint.snapshot();
    if (!scene || !snapshot) return null;
    const grid = this.gridOf(snapshot);
    const answered = Object.keys(scene.laid ?? {}).length;
    const laid = laidFoundAgain(scene.laid ?? {}, snapshot.terrainBlocks, grid);
    const isSame =
      answered > 0 ? Object.keys(laid).length > 0 : draft.tablePicture === this.tabletop.currentTable.imageIdentifier;
    if (!isSame) return null;
    return caughtUpWithTable(scene, laid, thingsOfBlocks(snapshot.terrainBlocks, grid, newId));
  }

  private gridOf({ cols, rows, cellPx, gridType }: TableSnapshot) {
    return cellGridOf(cols, rows, cellPx, gridType);
  }
}
