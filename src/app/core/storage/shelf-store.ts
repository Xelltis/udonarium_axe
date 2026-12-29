import { SHELF_DATABASE } from '@axe/core/storage/app-database-names';
import * as FileReaderUtil from '@axe/core/storage/file-reader-util';
import { KeptDatabase } from '@axe/core/storage/kept-database';
import { blobFromStored, type StoredBytes, storedBytesOf } from '@axe/core/storage/stored-bytes';

/** What is kept on the shelf: a piece, a sheet to fill in, anything else off the table, or a whole room. */
export const SHELF_KINDS = ['piece', 'sheet', 'thing', 'room'] as const;

export type ShelfKind = (typeof SHELF_KINDS)[number];

/** A picture or a 3D model a thing on the shelf came with, by the hash of its bytes, and how large it is. */
export interface ShelfAsset {
  readonly key: string;
  readonly size: number;
}

/** What the shelf's list says of one thing on it, kept apart from the files the thing is made of. */
export interface ShelfEntry {
  readonly id: string;
  /** What it is, or `copied` for what was last copied to be pasted, which the shelf does not list. */
  readonly kind: ShelfKind | 'copied';
  readonly name: string;
  /** The folder it is filed in, empty for none. */
  readonly folder: string;
  /** The kind of thing it is as the room writes it, as `terrain` or `card`. */
  readonly tag: string;
  readonly savedAt: number;
  /** How large what is written of it is, without its pictures and models. */
  readonly textBytes: number;
  readonly assets: readonly ShelfAsset[];
  /** A small picture to list it by. */
  readonly thumbnail?: StoredBytes;
  /** When it was taken off, for one that can still be put back. */
  readonly removedAt?: number;
}

/** A thing on its way onto the shelf: what is listed of it, and the files it is saved as. */
export interface ShelfItem {
  readonly entry: Omit<ShelfEntry, 'textBytes' | 'assets'>;
  readonly files: readonly File[];
}

/** One file of a thing as it is kept: written out, or by the picture or model it is. */
type KeptFile = { readonly name: string; readonly type: string } & (
  { readonly text: string } | { readonly asset: string }
);

const ENTRIES = 'entries';
const FILES = 'files';
const ASSETS = 'assets';

/**
 * This browser's own shelf: pieces, sheets, things off the table and whole rooms put by to be brought out
 * in any room, each as the files it would be saved as.
 *
 * A picture or a model is kept once however many things came with it, and dropped once none of them is left.
 * Nothing here is ever sent anywhere. Where the browser keeps nothing for the site, nothing is written and
 * every read comes to null.
 */
export class ShelfStore {
  private static _instance: ShelfStore;

  /** The page's one shelf, made on first use. */
  static get instance(): ShelfStore {
    ShelfStore._instance ??= new ShelfStore();
    return ShelfStore._instance;
  }

  private readonly database: KeptDatabase;

  /** Names the database and what it is for, for what keeps things as the shelf does without being it. */
  constructor(name = SHELF_DATABASE, purpose = 'Shelf') {
    this.database = new KeptDatabase(name, purpose, {
      [ENTRIES]: { keyPath: 'id' },
      [FILES]: {},
      [ASSETS]: {},
    });
  }

  /** Forgets the open handle, so a test can start again against a fresh database. */
  reset(): void {
    this.database.reset();
  }

  /** What is listed of everything kept, those taken off included; null where it cannot be read. */
  list(): Promise<ShelfEntry[] | null> {
    return this.database.transact([ENTRIES], 'readonly', (store) => {
      const request = store(ENTRIES).getAll() as IDBRequest<ShelfEntry[]>;
      return () => request.result;
    });
  }

  /** The files a thing is saved as, or null where it is not there or cannot be read. */
  async filesOf(id: string): Promise<File[] | null> {
    const found = await this.database.transact([FILES, ASSETS], 'readonly', (store) => {
      const kept: { files?: readonly KeptFile[]; readonly assets: Map<string, unknown> } = { assets: new Map() };
      const files = store(FILES).get(id) as IDBRequest<readonly KeptFile[] | undefined>;
      files.onsuccess = () => {
        kept.files = files.result;
        for (const file of kept.files ?? []) {
          if (!('asset' in file) || kept.assets.has(file.asset)) continue;
          const asset = store(ASSETS).get(file.asset);
          kept.assets.set(file.asset, null);
          asset.onsuccess = () => kept.assets.set(file.asset, asset.result);
        }
      };
      return () => kept;
    });
    if (!found?.files) return null;
    return found.files.flatMap((file) => {
      if ('text' in file) return [new File([file.text], file.name, { type: file.type })];
      const bytes = blobFromStored(found.assets.get(file.asset));
      return bytes ? [new File([bytes], file.name, { type: file.type })] : [];
    });
  }

  /**
   * Puts things on the shelf, each in the place of the one that goes by its id, and drops for good those
   * named to make room. It is all done or none of it, and answers what is listed of them now, or null where
   * it could not be kept, as where the browser has no room left.
   */
  async put(items: readonly ShelfItem[], dropping: readonly string[] = []): Promise<ShelfEntry[] | null> {
    const packed = await Promise.all(items.map((item) => pack(item)));
    const done = await this.database.transact([ENTRIES, FILES, ASSETS], 'readwrite', (store) => {
      for (const id of dropping) {
        store(ENTRIES).delete(id);
        store(FILES).delete(id);
      }
      for (const { entry, files, assets } of packed) {
        store(ENTRIES).put(entry);
        store(FILES).put(files, entry.id);
        for (const [key, bytes] of assets) {
          const held = store(ASSETS).count(key);
          held.onsuccess = () => {
            if (held.result === 0) store(ASSETS).put(bytes, key);
          };
        }
      }
      return () => true;
    });
    return done ? packed.map(({ entry }) => entry) : null;
  }

  /** Writes again what is listed of things already kept, leaving their files alone; false where it could not. */
  async relist(entries: readonly ShelfEntry[]): Promise<boolean> {
    const done = await this.database.transact([ENTRIES], 'readwrite', (store) => {
      for (const entry of entries) store(ENTRIES).put(entry);
      return () => true;
    });
    return done === true;
  }

  /**
   * Drops for good what was taken off before a time, and every picture and model nothing kept came with.
   * Looked over and dropped in one go, so what another tab puts on meanwhile keeps its own.
   */
  async sweep(takenOffBefore: number): Promise<void> {
    await this.database.transact([ENTRIES, FILES, ASSETS], 'readwrite', (store) => {
      const entries = store(ENTRIES).getAll() as IDBRequest<ShelfEntry[]>;
      entries.onsuccess = () => {
        const wanted = new Set<string>();
        for (const entry of entries.result) {
          if (entry.removedAt !== undefined && entry.removedAt < takenOffBefore) {
            store(ENTRIES).delete(entry.id);
            store(FILES).delete(entry.id);
          } else {
            for (const { key } of entry.assets) wanted.add(key);
          }
        }
        const keys = store(ASSETS).getAllKeys();
        keys.onsuccess = () => {
          for (const key of keys.result) if (!wanted.has(`${key}`)) store(ASSETS).delete(key);
        };
      };
      return () => true;
    });
  }
}

/** Whether a file of a save is written out, rather than a picture, a sound or a model. */
function isWritten(file: File): boolean {
  return file.name.endsWith('.xml') || file.name.endsWith('.json');
}

async function pack({ entry, files }: ShelfItem): Promise<{
  readonly entry: ShelfEntry;
  readonly files: KeptFile[];
  readonly assets: ReadonlyMap<string, StoredBytes>;
}> {
  const kept: KeptFile[] = [];
  const assets = new Map<string, StoredBytes>();
  let textBytes = 0;
  for (const file of files) {
    const { name, type } = file;
    if (isWritten(file)) {
      kept.push({ name, type, text: await file.text() });
      textBytes += file.size;
      continue;
    }
    const bytes = await storedBytesOf(file);
    const key = await FileReaderUtil.calcSHA256Async(bytes.bytes);
    kept.push({ name, type, asset: key });
    assets.set(key, bytes);
  }
  return {
    entry: { ...entry, textBytes, assets: [...assets].map(([key, { bytes }]) => ({ key, size: bytes.byteLength })) },
    files: kept,
    assets,
  };
}
