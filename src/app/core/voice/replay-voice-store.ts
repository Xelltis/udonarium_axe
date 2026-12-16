import { Logger } from '@axe/core/logging/logger';
import { REPLAY_VOICE_DATABASE } from '@axe/core/storage/app-database-names';
import { blobFromStored, storedBytesOf } from '@axe/core/storage/stored-bytes';

const DB_VERSION = 1;
/** How long an open may go unanswered before it is given up on, and tried afresh on the next use. */
const OPEN_TIMEOUT_MS = 5000;
const PIECE_STORE = 'pieces';
const SOUND_STORE = 'sounds';
const RECORDING_INDEX = 'recordingId';

/** A piece of a voice to keep with a recording: whose it is, when it was heard, and its file. */
export interface ReplayVoicePieceInput {
  readonly recordingId: number;
  readonly userId: string;
  /** The name the speaker went by as the piece was taken down. */
  readonly name: string;
  /**
   * When its sound began and ended, in milliseconds on the clock the recording's events are stamped
   * `at` with, never the `t` counted from the recording's start.
   */
  readonly startedAt: number;
  readonly endedAt: number;
  /** The space the room's call rang in as the piece was taken down, empty for none. */
  readonly space: string;
  readonly blob: Blob;
}

/** What is kept of a piece besides its file, as it is listed. */
export interface ReplayVoicePiece extends Omit<ReplayVoicePieceInput, 'blob'> {
  readonly id: number;
  /** The kind of file it is kept in. */
  readonly type: string;
  readonly byteSize: number;
}

/**
 * The voices of recordings' calls, kept in a database of their own in this browser, apart from the
 * recordings, so the recordings' own database keeps its version and an older Axe goes on reading it.
 *
 * A piece is listed without its file, which is read on its own when it is wanted, so a long
 * recording's voices are never all held to be listed. Files are kept as their bytes, which a private
 * window in WebKit stores where it refuses the file itself. Where the browser has no IndexedDB,
 * nothing is kept and every read comes back empty.
 */
export class ReplayVoiceStore {
  private dbPromise: Promise<IDBDatabase | null> | null = null;

  /** Whether the browser offers IndexedDB; without it nothing is kept and every read comes back empty. */
  isAvailable(): boolean {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  }

  /** Keeps a piece with its recording, answering its new id, or null where it could not be written. */
  async add(input: ReplayVoicePieceInput): Promise<number | null> {
    const stored = await storedBytesOf(input.blob);
    const { blob, ...rest } = input;
    const row: Omit<ReplayVoicePiece, 'id'> = { ...rest, type: blob.type, byteSize: blob.size };
    let id: number | null = null;
    const done = await this.run([PIECE_STORE, SOUND_STORE], 'readwrite', ([pieces, sounds]) => {
      const request = pieces.add(row);
      request.onsuccess = () => {
        id = request.result as number;
        sounds.put(stored, id);
      };
    });
    return done ? id : null;
  }

  /** A recording's pieces in the order they were heard, without their files; empty where none could be read. */
  async list(recordingId: number): Promise<ReplayVoicePiece[]> {
    let rows: ReplayVoicePiece[] = [];
    await this.run([PIECE_STORE], 'readonly', ([pieces]) => {
      const request = pieces.index(RECORDING_INDEX).getAll(recordingId);
      request.onsuccess = () => (rows = request.result as ReplayVoicePiece[]);
    });
    return rows.sort((a, b) => a.startedAt - b.startedAt || a.id - b.id);
  }

  /** The file of a piece, or null where there is none or it could not be read. */
  async read(id: number): Promise<Blob | null> {
    let found: unknown = null;
    await this.run([SOUND_STORE], 'readonly', ([sounds]) => {
      const request = sounds.get(id);
      request.onsuccess = () => (found = request.result);
    });
    return blobFromStored(found);
  }

  /** The recordings any piece is kept with, each once. */
  async recordingIds(): Promise<number[]> {
    let rows: ReplayVoicePiece[] = [];
    await this.run([PIECE_STORE], 'readonly', ([pieces]) => {
      const request = pieces.getAll();
      request.onsuccess = () => (rows = request.result as ReplayVoicePiece[]);
    });
    return [...new Set(rows.map((row) => row.recordingId))].sort((a, b) => a - b);
  }

  /** Deletes every piece kept with a recording, files and all. */
  async removeRecording(recordingId: number): Promise<void> {
    let keys: IDBValidKey[] = [];
    await this.run([PIECE_STORE], 'readonly', ([pieces]) => {
      const request = pieces.index(RECORDING_INDEX).getAllKeys(recordingId);
      request.onsuccess = () => (keys = request.result);
    });
    if (keys.length < 1) return;
    await this.run([PIECE_STORE, SOUND_STORE], 'readwrite', ([pieces, sounds]) => {
      for (const key of keys) {
        pieces.delete(key);
        sounds.delete(key);
      }
    });
  }

  /** Deletes every piece of every recording. */
  async clear(): Promise<void> {
    await this.run([PIECE_STORE, SOUND_STORE], 'readwrite', ([pieces, sounds]) => {
      pieces.clear();
      sounds.clear();
    });
  }

  /** Forgets the open handle, so a test can start again against a fresh database. */
  reset(): void {
    this.dbPromise = null;
  }

  /**
   * Runs requests in one transaction and answers whether it was done: a write the browser takes and
   * then cannot keep, as when it runs out of room, fails only as the transaction ends.
   */
  private async run(
    names: readonly string[],
    mode: IDBTransactionMode,
    action: (stores: IDBObjectStore[]) => void
  ): Promise<boolean> {
    const db = await this.open();
    if (!db) return false;
    return new Promise<boolean>((resolve) => {
      let settled = false;
      const settle = (done: boolean, error?: unknown) => {
        if (settled) return;
        settled = true;
        if (!done) Logger.warn('[ReplayVoiceStore] 声を読み書きできませんでした', error);
        resolve(done);
      };
      try {
        const transaction = db.transaction(names as string[], mode);
        action(names.map((name) => transaction.objectStore(name)));
        transaction.oncomplete = () => settle(true);
        transaction.onerror = () => settle(false, transaction.error);
        transaction.onabort = () => settle(false, transaction.error);
      } catch (error) {
        settle(false, error);
      }
    });
  }

  /**
   * The open handle, opening the database on first use. An open refused outright, failed or left
   * unanswered too long gives null and is tried afresh on the next use; one that answers after it was
   * given up on is closed.
   */
  private open(): Promise<IDBDatabase | null> {
    if (!this.isAvailable()) return Promise.resolve(null);
    if (this.dbPromise) return this.dbPromise;
    let answer!: (db: IDBDatabase | null) => void;
    const opening = new Promise<IDBDatabase | null>((resolve) => (answer = resolve));
    this.dbPromise = opening;
    let settled = false;
    const settle = (db: IDBDatabase | null) => {
      if (settled) {
        db?.close();
        return;
      }
      settled = true;
      clearTimeout(timer);
      if (!db) this.letGo(opening);
      answer(db);
    };
    const timer = setTimeout(() => {
      Logger.warn('[ReplayVoiceStore] 声の置き場が開きませんでした');
      settle(null);
    }, OPEN_TIMEOUT_MS);
    try {
      const request = indexedDB.open(REPLAY_VOICE_DATABASE, DB_VERSION);
      request.onupgradeneeded = () => upgrade(request.result);
      request.onsuccess = () => settle(this.letGoWhenAsked(request.result, opening));
      request.onerror = () => {
        Logger.warn('[ReplayVoiceStore] 声の置き場を開けませんでした', request.error);
        settle(null);
      };
    } catch (error) {
      Logger.warn('[ReplayVoiceStore] 声の置き場を開けませんでした', error);
      settle(null);
    }
    return opening;
  }

  private letGo(opening: Promise<IDBDatabase | null>): void {
    if (this.dbPromise === opening) this.dbPromise = null;
  }

  /**
   * Closes the handle when another tab deletes or upgrades the database, and lets go of one the
   * browser closes, as when the site's data is cleared; the next use opens it again.
   */
  private letGoWhenAsked(db: IDBDatabase, opening: Promise<IDBDatabase | null>): IDBDatabase {
    db.onversionchange = () => {
      db.close();
      this.letGo(opening);
    };
    db.onclose = () => this.letGo(opening);
    return db;
  }
}

function upgrade(db: IDBDatabase): void {
  if (!db.objectStoreNames.contains(PIECE_STORE)) {
    const pieces = db.createObjectStore(PIECE_STORE, { keyPath: 'id', autoIncrement: true });
    pieces.createIndex(RECORDING_INDEX, RECORDING_INDEX, { unique: false });
  }
  if (!db.objectStoreNames.contains(SOUND_STORE)) db.createObjectStore(SOUND_STORE);
}
