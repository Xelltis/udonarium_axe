import { DOCUMENT_DATABASE } from '@axe/core/storage/app-database-names';
import { KeptDatabase } from '@axe/core/storage/kept-database';

/** A page of a document the reader marked, under a name of their own. */
export interface DocumentMark {
  readonly page: number;
  readonly name: string;
}

/** What is listed of a document, kept apart from its file. */
export interface DocumentEntry {
  readonly id: string;
  readonly name: string;
  readonly size: number;
  /** When it was last opened, which the list goes by. */
  readonly openedAt: number;
  /** How many pages it has; 0 until it has been read once. */
  readonly pages: number;
  /** The page it was last left at, from 1. */
  readonly page: number;
  readonly marks: readonly DocumentMark[];
}

const ENTRIES = 'entries';
const FILES = 'files';

/**
 * The PDF documents this browser opens, to be read by its reader alone: never sent anywhere, and no part of a
 * room. A file is kept as it is rather than read into memory, as one may be a hundred megabytes, and read a
 * stretch at a time. Where the browser keeps nothing for the site every read comes to null.
 */
export class DocumentStore {
  private static _instance: DocumentStore;

  /** The page's one store, made on first use. */
  static get instance(): DocumentStore {
    DocumentStore._instance ??= new DocumentStore();
    return DocumentStore._instance;
  }

  private readonly database = new KeptDatabase(DOCUMENT_DATABASE, 'Document', {
    [ENTRIES]: { keyPath: 'id' },
    [FILES]: {},
  });

  /** Forgets the open handle, so a test can start again against a fresh database. */
  reset(): void {
    this.database.reset();
  }

  /** What is listed of every document kept; null where it cannot be read. */
  list(): Promise<DocumentEntry[] | null> {
    return this.database.transact([ENTRIES], 'readonly', (store) => {
      const request = store(ENTRIES).getAll() as IDBRequest<DocumentEntry[]>;
      return () => request.result;
    });
  }

  /** The file of a document, or null where it is not there or cannot be read. */
  async fileOf(id: string): Promise<Blob | null> {
    const file = await this.database.transact([FILES], 'readonly', (store) => {
      const request = store(FILES).get(id) as IDBRequest<unknown>;
      return () => request.result;
    });
    return file instanceof Blob ? file : null;
  }

  /** Keeps a document with its file; false where it could not be, as where the browser has no room left. */
  async put(entry: DocumentEntry, file: Blob): Promise<boolean> {
    const done = await this.database.transact([ENTRIES, FILES], 'readwrite', (store) => {
      store(ENTRIES).put(entry);
      store(FILES).put(file, entry.id);
      return () => true;
    });
    return done === true;
  }

  /** Writes again what is listed of a document kept already, leaving its file alone. */
  async relist(entry: DocumentEntry): Promise<boolean> {
    const done = await this.database.transact([ENTRIES], 'readwrite', (store) => {
      store(ENTRIES).put(entry);
      return () => true;
    });
    return done === true;
  }

  /** Drops a document and its file for good. */
  async remove(id: string): Promise<boolean> {
    const done = await this.database.transact([ENTRIES, FILES], 'readwrite', (store) => {
      store(ENTRIES).delete(id);
      store(FILES).delete(id);
      return () => true;
    });
    return done === true;
  }
}
