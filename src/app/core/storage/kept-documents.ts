import { KeptDatabase } from '@axe/core/storage/kept-database';

const DOCUMENTS = 'documents';

/**
 * Documents of one kind kept whole in a database of their own in this browser, each by its id. One is changed within a
 * single transaction, so that two pages writing in it at once lose nothing of each other's. Where the browser keeps
 * nothing for the site, every read comes to null and every write to false.
 */
export class KeptDocuments<T extends { readonly id: string }> {
  private readonly database: KeptDatabase;

  /** Names the database, and what it is for, which warnings say. */
  constructor(name: string, purpose: string) {
    this.database = new KeptDatabase(name, purpose, { [DOCUMENTS]: { keyPath: 'id' } });
  }

  /** Forgets the open handle, so a test can start again against a fresh database. */
  reset(): void {
    this.database.reset();
  }

  list(): Promise<T[] | null> {
    return this.database.transact([DOCUMENTS], 'readonly', (store) => {
      const request = store(DOCUMENTS).getAll() as IDBRequest<T[]>;
      return () => request.result;
    });
  }

  async put(document: T): Promise<boolean> {
    const done = await this.database.transact([DOCUMENTS], 'readwrite', (store) => {
      store(DOCUMENTS).put(document);
      return () => true;
    });
    return done === true;
  }

  /** Writes a document again as it is changed from what is kept now, and answers it; null where it is not there. */
  change(id: string, to: (kept: T) => T): Promise<T | null> {
    return this.database.transact([DOCUMENTS], 'readwrite', (store) => {
      let changed: T | null = null;
      const request = store(DOCUMENTS).get(id) as IDBRequest<T | undefined>;
      request.onsuccess = () => {
        if (!request.result) return;
        changed = to(request.result);
        store(DOCUMENTS).put(changed);
      };
      return () => changed;
    });
  }

  async remove(id: string): Promise<boolean> {
    const done = await this.database.transact([DOCUMENTS], 'readwrite', (store) => {
      store(DOCUMENTS).delete(id);
      return () => true;
    });
    return done === true;
  }
}
