import { Logger } from '@axe/core/logging/logger';

const DB_VERSION = 1;
/** How long an open may go unanswered before it is given up on, and tried afresh on the next use. */
const OPEN_TIMEOUT_MS = 5000;

/** What a store in a kept database is made with, as `createObjectStore` takes it. */
export type KeptStores = Readonly<Record<string, IDBObjectStoreParameters>>;

/** The stores of a running transaction, by name. */
export type StoreOf = (name: string) => IDBObjectStore;

/**
 * A database of this browser's own, opened the first time it is used and again whenever it was let go of.
 *
 * It gets out of the way of another tab that deletes or upgrades it, as wiping the browser's data does, and
 * where the browser keeps nothing for the site every piece of work on it comes to null.
 */
export class KeptDatabase {
  private dbPromise: Promise<IDBDatabase | null> | null = null;

  /** Names the database, what it is for, which warnings say, and the stores it is made with. */
  constructor(
    private readonly name: string,
    private readonly purpose: string,
    private readonly stores: KeptStores
  ) {}

  /** Whether the browser offers IndexedDB at all. */
  isAvailable(): boolean {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  }

  /** Forgets the open handle, so a test can start again against a fresh database. */
  reset(): void {
    this.dbPromise = null;
  }

  /**
   * Runs work in one transaction over the stores named and answers what it came to once the transaction is
   * done, or null where it failed. A write the browser takes and then cannot keep, as when it runs out of
   * room, fails only as the transaction ends, so the answer waits for that.
   *
   * The work makes its requests and hands back how its answer is read once they are all through.
   */
  async transact<T>(
    names: readonly string[],
    mode: IDBTransactionMode,
    work: (store: StoreOf) => () => T
  ): Promise<T | null> {
    const db = await this.open();
    if (!db) return null;
    return new Promise<T | null>((resolve) => {
      let settled = false;
      const fail = (error: unknown) => {
        if (settled) return;
        settled = true;
        Logger.warn(`${this.purpose} storage failed`, error);
        resolve(null);
      };
      try {
        const transaction = db.transaction([...names], mode);
        const read = work((name) => transaction.objectStore(name));
        transaction.onabort = () => fail(transaction.error);
        transaction.oncomplete = () => {
          if (settled) return;
          settled = true;
          resolve(read());
        };
      } catch (error) {
        fail(error);
      }
    });
  }

  /**
   * The open handle, opening the database on first use. An open refused outright, failed or left
   * unanswered too long gives null and is tried afresh on the next use; one that answers after it
   * was given up on is closed, and leaves the open made since alone.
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
      Logger.warn(`${this.purpose} storage did not open`);
      settle(null);
    }, OPEN_TIMEOUT_MS);
    // A browser that keeps nothing for the site refuses the open outright rather than failing it.
    try {
      const request = indexedDB.open(this.name, DB_VERSION);
      request.onupgradeneeded = () => {
        for (const [name, options] of Object.entries(this.stores)) {
          if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name, options);
        }
      };
      request.onsuccess = () => settle(this.letGoWhenAsked(request.result, opening));
      request.onerror = () => {
        Logger.warn(`${this.purpose} storage is unavailable`, request.error);
        settle(null);
      };
    } catch (error) {
      Logger.warn(`${this.purpose} storage is unavailable`, error);
      settle(null);
    }
    return opening;
  }

  /** Forgets an open handle, unless an open made since has taken its place. */
  private letGo(opening: Promise<IDBDatabase | null>): void {
    if (this.dbPromise === opening) this.dbPromise = null;
  }

  /**
   * Closes the handle when another tab deletes or upgrades the database, which would otherwise
   * wait for as long as this page keeps it open, and lets go of one the browser closes, as when the
   * site's data is cleared; the next use opens it again.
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
