import { inject, Injectable, signal } from '@angular/core';
import { SaveDataService } from '@axe/application/file/save-data.service';
import { StartRoomService } from '@axe/application/file/start-room.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { Logger } from '@axe/core/logging/logger';
import { Network } from '@axe/core/network/network';
import { isNetworkIsolated } from '@axe/core/network/network-isolation';
import { FileArchiver } from '@axe/core/storage/file-archiver';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { RoomSnapshotMeta, RoomSnapshotStore, selectExpiredSnapshots } from '@axe/core/storage/room-snapshot-store';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ObjectStore } from '@axe/core/sync/object-store';

@Injectable({ providedIn: 'root' })
export class RoomSnapshotService {
  private readonly store = inject(RoomSnapshotStore);
  private readonly saveDataService = inject(SaveDataService);
  private readonly fileArchiver = inject(FileArchiver);
  private readonly objectStore = inject(ObjectStore);
  private readonly snackbar = inject(SnackbarService);
  private readonly startRoom = inject(StartRoomService);
  private readonly t = inject(TRANSLATE_FN);

  private readonly _snapshots = signal<readonly RoomSnapshotMeta[]>([]);
  readonly snapshots = this._snapshots.asReadonly();

  private readonly _isCapturing = signal(false);
  readonly isCapturing = this._isCapturing.asReadonly();

  private readonly _isRestoring = signal(false);
  readonly isRestoring = this._isRestoring.asReadonly();

  private readonly _lastCaptureMs = signal(0);
  readonly lastCaptureMs = this._lastCaptureMs.asReadonly();

  /**
   * Whether the room is being kept as it goes.
   *
   * Written down here rather than in the room, since the snapshots are this browser's own:
   * one seat turning the keeping off is not a decision to make for everybody else's.
   */
  readonly isKeeping = signal(!storedStopped());

  /** Turns the keeping of room snapshots on or off for this browser, and remembers the choice. */
  setKeeping(keeping: boolean): void {
    this.isKeeping.set(keeping);
    writeLocal(STORAGE_KEYS.roomSnapshotStopped, keeping ? '' : '1');
  }

  /** Whether this browser's snapshot store can be used. Every other member does nothing where it cannot. */
  get isSupported(): boolean {
    return this.store.isAvailable();
  }

  /** The newest snapshot listed, or null while there is none. */
  get latest(): RoomSnapshotMeta | null {
    return this._snapshots()[0] ?? null;
  }

  /** Reads the list of snapshots again from the store, publishes it to `snapshots` and returns it. */
  async refresh(): Promise<readonly RoomSnapshotMeta[]> {
    if (!this.isSupported) return [];
    const metas = await this.store.list();
    this._snapshots.set(metas);
    return metas;
  }

  /** The snapshot being taken now, which whoever asks for one meanwhile can wait for. */
  private running: Promise<RoomSnapshotMeta | null> | null = null;

  /**
   * Saves the room as it stands into this browser as a new snapshot, then removes the expired ones.
   *
   * Answers null where snapshots are unsupported, while a capture is already running, while a replay's
   * board is on the table, cut off from the room, which is not the table, or when the save fails,
   * which is logged. How long it took lands in `lastCaptureMs` either way. The reader is told why one
   * they asked for was not taken, and asked to reload should the code for zips be missing; one taken in
   * the `background` says nothing.
   */
  async capture(options: { background?: boolean } = {}): Promise<RoomSnapshotMeta | null> {
    if (!this.isSupported || this._isCapturing()) return null;
    if (isNetworkIsolated()) {
      if (!options.background) this.snackbar.show(this.t('app.saveWhileReplayBoard'));
      return null;
    }
    const running = this.takeSnapshot(options);
    this.running = running;
    try {
      const taken = await running;
      if (!taken && !options.background) this.snackbar.show(this.t('feature.roomArchive.captureFailed'));
      return taken;
    } finally {
      if (this.running === running) this.running = null;
    }
  }

  /**
   * Resolves once the snapshot being taken, if one is, is done, however it was asked for: on a
   * timer, by the reader, or before the page leaves the room.
   */
  async whenCaptured(): Promise<void> {
    await this.running;
  }

  private async takeSnapshot(options: { background?: boolean }): Promise<RoomSnapshotMeta | null> {
    this._isCapturing.set(true);
    const startedAt = performance.now();
    try {
      const blob = await this.saveDataService.createRoomArchiveAsync(options);
      const id = await this.store.put({ roomName: this.currentRoomName(), savedAt: Date.now(), blob });
      if (id == null) return null;
      await this.prune();
      const metas = await this.refresh();
      return metas.find((meta) => meta.id === id) ?? null;
    } catch (reason) {
      Logger.warn('[RoomSnapshot] スナップショットの保存に失敗しました', reason);
      return null;
    } finally {
      this._lastCaptureMs.set(performance.now() - startedAt);
      this._isCapturing.set(false);
    }
  }

  /**
   * Loads a snapshot back into the room, as {@link openArchive} opens a room.
   *
   * Answers false where snapshots are unsupported and for an id the store does not hold.
   */
  async restore(id: number, options: { agreed?: boolean } = {}): Promise<boolean> {
    if (!this.isSupported) return false;
    return this.openArchive(async () => (await this.store.get(id))?.blob ?? null, options);
  }

  /**
   * Opens a room kept in this browser, as a room file dropped on the table would be.
   *
   * Answers false while another is being opened, where there is none to open, when the reader declines to
   * overwrite the room, or when the room cannot be read, which is said. A room to start on still being set
   * out at launch is let finish first, so the one opened lands on it. While a replay's board is shown in
   * place of the table it opens nothing and says why, as the board and what went onto it are thrown away
   * when the table comes back. Given `agreed`, the reader was asked already, as for a restore an AI asks
   * for, and is not asked again.
   */
  async openArchive(read: () => Promise<Blob | null>, options: { agreed?: boolean } = {}): Promise<boolean> {
    if (this._isRestoring()) return false;
    if (isNetworkIsolated()) {
      this.snackbar.show(this.t('app.restoreWhileReplayBoard'));
      return false;
    }
    this._isRestoring.set(true);
    try {
      const archive = await read();
      if (!archive) return false;

      await this.startRoom.whenSettled();
      const file = new File([archive], 'room-snapshot.zip', { type: 'application/zip' });
      const { dataRead, declined } = await this.fileArchiver.load([file], undefined, {
        check: options.agreed ? 'agreed' : 'ask',
        tellsItself: true,
      });
      if (!dataRead && !declined) {
        this.snackbar.show(this.t('feature.roomArchive.restoreUnreadable'));
      }
      return dataRead;
    } catch (reason) {
      Logger.warn('[RoomSnapshot] スナップショットの復元に失敗しました', reason);
      this.snackbar.show(this.t('feature.roomArchive.restoreUnreadable'));
      return false;
    } finally {
      this._isRestoring.set(false);
    }
  }

  /** Deletes one snapshot from this browser and lists the rest again. */
  async remove(id: number): Promise<void> {
    if (!this.isSupported) return;
    await this.store.remove(id);
    await this.refresh();
  }

  /** Deletes every snapshot kept in this browser and lists them again. */
  async clear(): Promise<void> {
    if (!this.isSupported) return;
    await this.store.clear();
    await this.refresh();
  }

  private async prune(): Promise<void> {
    const expired = selectExpiredSnapshots(await this.store.list());
    for (const id of expired) {
      await this.store.remove(id);
    }
  }

  private currentRoomName(): string {
    return Network.peerContext?.roomName ?? '';
  }
}

function storedStopped(): boolean {
  return readLocal(STORAGE_KEYS.roomSnapshotStopped) === '1';
}
