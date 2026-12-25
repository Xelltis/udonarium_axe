import { KeptDatabase } from '@axe/core/storage/kept-database';
import { blobFromStored, storedBytesOf } from '@axe/core/storage/stored-bytes';

const STORE_NAME = 'images';

/**
 * Pictures kept in a database of their own in this browser, one per key.
 *
 * For what belongs to this browser and is too large for local storage: a skin's backgrounds, or the
 * picture a seat chose for its dice. Where the browser has no IndexedDB, nothing is kept and every
 * read comes back empty. A picture is kept as its bytes, which a private window in WebKit stores
 * where it refuses the picture itself.
 */
export class IndexedBlobStore {
  private readonly database: KeptDatabase;

  /** Names the database the pictures are kept in, and what they are for, which warnings say. */
  constructor(dbName: string, purpose: string) {
    this.database = new KeptDatabase(dbName, purpose, { [STORE_NAME]: {} });
  }

  /** Whether the browser offers IndexedDB; without it nothing is stored and every read comes back empty. */
  isAvailable(): boolean {
    return this.database.isAvailable();
  }

  /** The picture stored under a key, or null when there is none or storage is unavailable. */
  async get(key: string): Promise<Blob | null> {
    const found = await this.request<unknown>('readonly', (store) => store.get(key));
    return blobFromStored(found);
  }

  /**
   * Whether anything is stored under a key, answered without reading it; null where the browser
   * could not be asked, which is not the same as nothing being there.
   */
  async has(key: string): Promise<boolean | null> {
    const count = await this.request<number>('readonly', (store) => store.count(key));
    return count === null ? null : count > 0;
  }

  /** Stores or replaces the picture under a key, resolving false when it could not be written. */
  async put(key: string, blob: Blob): Promise<boolean> {
    const stored = await storedBytesOf(blob);
    const done = await this.request<IDBValidKey>('readwrite', (store) => store.put(stored, key));
    return done !== null;
  }

  /** Deletes the picture stored under a key, if there is one, resolving false when the deletion could not be made. */
  async remove(key: string): Promise<boolean> {
    const done = await this.request<undefined>('readwrite', (store) => store.delete(key));
    return done !== null;
  }

  /** Drops every picture whose key is not among those to keep. */
  async forget(keep: ReadonlySet<string>): Promise<void> {
    const held = await this.request<IDBValidKey[]>('readonly', (store) => store.getAllKeys());
    if (!held) return;
    for (const key of held) {
      if (typeof key === 'string' && !keep.has(key)) await this.remove(key);
    }
  }

  /** Forgets the open handle, so a test can start again against a fresh database. */
  reset(): void {
    this.database.reset();
  }

  private request<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest): Promise<T | null> {
    return this.database.transact([STORE_NAME], mode, (storeOf) => {
      const request = run(storeOf(STORE_NAME));
      return () => request.result as T;
    });
  }
}
