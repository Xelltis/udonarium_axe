import { computed, inject, Injectable, signal } from '@angular/core';
import { SaveDataService } from '@axe/application/file/save-data.service';
import { ShelfPictureService } from '@axe/application/shelf/shelf-picture.service';
import { FileArchiver } from '@axe/core/storage/file-archiver';
import { keepStoragePersistent } from '@axe/core/storage/persistent-storage';
import { packShelf, readShelf } from '@axe/core/storage/shelf-archive';
import { type ShelfEntry, type ShelfItem, type ShelfKind, ShelfStore } from '@axe/core/storage/shelf-store';
import type { ZipEntry } from '@axe/core/storage/zip-archive-message';
import type { GameObject } from '@axe/core/sync/game-object';
import { downloadBlob } from '@axe/core/util/download-blob';
import { generateUuid } from '@axe/core/util/uuid';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DataElement } from '@axe/domain/data/data-element';
import { isOnShelf, PUT_BACK_MS, shelfTwinOf } from '@axe/domain/shelf/shelf-list';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import type { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { TextNote } from '@axe/domain/tabletop/text-note';

/** The tag of a sheet kept whole, apart from one section or group of one. */
export const WHOLE_SHEET_TAG = 'detail';
const SHEET_PART_TAG = 'data';
const ROOM_TAG = 'room';

/** What was last copied, as the files each thing is saved as. */
interface Copied {
  readonly at: number;
  readonly things: readonly (readonly File[])[];
}

type NewEntry = ShelfItem['entry'];

/**
 * This browser's own shelf: pieces, sheets, things off the table and rooms put by, each as it would be saved
 * to a file, to be brought out in any room.
 *
 * Nothing on it is the room's or is told to anybody. What was last copied is kept beside it, for a page in
 * another room to paste, and by this page as well, where the browser keeps nothing.
 */
@Injectable({ providedIn: 'root' })
export class ShelfService {
  private readonly store = ShelfStore.instance;
  private readonly saveData = inject(SaveDataService);
  private readonly pictures = inject(ShelfPictureService);
  private readonly archiver = inject(FileArchiver);

  private readonly kept = signal<readonly ShelfEntry[]>([]);
  private copied: Copied | null = null;

  /** What is on the shelf, as last read. */
  readonly entries = computed(() => this.kept().filter(isOnShelf));

  /** Whether the browser lets anything be kept; null until the shelf was first read. */
  readonly isUsable = signal<boolean | null>(null);

  /**
   * Reads the shelf afresh, as another page may have changed it, and clears away what was taken off it too
   * long ago to be put back.
   */
  async load(): Promise<void> {
    await this.store.sweep(Date.now() - PUT_BACK_MS);
    await this.read();
  }

  /** The thing of the same name and kind on the shelf already as something about to be put there, or null. */
  twinOf(object: TabletopObject): ShelfEntry | null {
    return shelfTwinOf(this.entries(), describe(object));
  }

  /**
   * Puts things on the shelf, each in the place of the one given for it, under the name and in the folder
   * that has, or as one of its own. Answers what is listed of them, or null where they could not be kept.
   */
  async keep(
    objects: readonly TabletopObject[],
    replacing: ReadonlyMap<TabletopObject, ShelfEntry> = new Map()
  ): Promise<readonly ShelfEntry[] | null> {
    const items: ShelfItem[] = [];
    for (const object of objects) {
      items.push(await this.itemOf(object, describe(object), replacing.get(object)));
    }
    return this.put(items);
  }

  /** Puts a sheet on the shelf to fill in again: the whole of one, or a section or group of it. */
  async keepSheet(
    element: DataElement,
    name: string,
    isWhole: boolean,
    replacing?: ShelfEntry
  ): Promise<ShelfEntry | null> {
    const described = { kind: 'sheet' as const, tag: isWhole ? WHOLE_SHEET_TAG : SHEET_PART_TAG, name };
    const entry = { ...fresh(described, replacing) };
    return (await this.put([{ entry, files: this.saveData.objectFiles(element) }]))?.[0] ?? null;
  }

  /** The sheet on the shelf already that goes by a name, or null. */
  sheetTwinOf(name: string, isWhole: boolean): ShelfEntry | null {
    return shelfTwinOf(this.entries(), { kind: 'sheet', tag: isWhole ? WHOLE_SHEET_TAG : SHEET_PART_TAG, name });
  }

  /** Puts the whole room on the shelf as it stands, in the place of a room there or as one of its own. */
  async keepRoom(name: string, replacing?: ShelfEntry): Promise<ShelfEntry | null> {
    const table = TableSelecter.instance.viewTable;
    const thumbnail = table ? await this.pictures.pictureOf(table) : undefined;
    const files = await this.saveData.roomFilesAsync();
    const entry = { ...fresh({ kind: 'room', tag: ROOM_TAG, name }, replacing), ...(thumbnail ? { thumbnail } : {}) };
    return (await this.put([{ entry, files }]))?.[0] ?? null;
  }

  /** The files a thing on the shelf is saved as, or null where they cannot be read. */
  filesOf(entry: ShelfEntry): Promise<File[] | null> {
    return this.store.filesOf(entry.id);
  }

  /** Gives a thing on the shelf another name, or files it in another folder. */
  async change(entry: ShelfEntry, to: Partial<Pick<ShelfEntry, 'name' | 'folder'>>): Promise<boolean> {
    return this.relist({ ...entry, ...to });
  }

  /** Takes a thing off the shelf, to be put back for a while yet. */
  takeOff(entry: ShelfEntry): Promise<boolean> {
    return this.relist({ ...entry, removedAt: Date.now() });
  }

  /** Puts back a thing that was taken off. */
  putBack(entry: ShelfEntry): Promise<boolean> {
    const { removedAt: _, ...listed } = entry;
    return this.relist(listed);
  }

  /** Copies things, to be pasted here or in another page of this browser. */
  async copy(objects: readonly TabletopObject[]): Promise<void> {
    const things = objects.map((object) => this.saveData.objectFiles(object));
    const at = Date.now();
    this.copied = { at, things };
    const items = things.map((files, index) => ({
      entry: { id: `copied-${index}`, kind: 'copied' as const, name: '', folder: '', tag: '', savedAt: at },
      files,
    }));
    const before = (await this.store.list()) ?? [];
    const dropped = before.filter(({ id, kind }) => kind === 'copied' && !items.some(({ entry }) => entry.id === id));
    await this.store.put(
      items,
      dropped.map(({ id }) => id)
    );
  }

  /** What was last copied in this browser, by this page or another, as the files each thing is saved as; none where nothing was. */
  async lastCopied(): Promise<readonly (readonly File[])[]> {
    const listed = ((await this.store.list()) ?? []).filter(({ kind }) => kind === 'copied');
    const own = this.copied;
    const isOwnNewest = own !== null && listed.every(({ savedAt }) => savedAt <= own.at);
    if (isOwnNewest) return own.things;
    const things = await Promise.all(
      listed
        .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))
        .map(({ id }) => this.store.filesOf(id))
    );
    return things.filter((files): files is File[] => files !== null);
  }

  /** Downloads the whole shelf as one zip, to be read in on another device. */
  async writeOut(fileName: string): Promise<void> {
    const things: { entry: ShelfEntry; files: File[] }[] = [];
    for (const entry of this.entries()) {
      const files = await this.store.filesOf(entry.id);
      if (files) things.push({ entry, files });
    }
    const zip = await this.archiver.createZipBlobAsync(await packShelf(things));
    downloadBlob(zip, `${fileName}.zip`);
  }

  /**
   * Puts on the shelf what a zip of a whole one holds. A thing that is on it already goes in its place where
   * the one in the zip is newer, and is left as it is where it is not. Answers how many went on, or null for
   * a zip of anything else, or where they could not be kept.
   */
  async readIn(entries: readonly ZipEntry[]): Promise<number | null> {
    const items = await readShelf(entries);
    if (!items) return null;
    await this.read();
    const here = new Map(this.entries().map((entry) => [entry.id, entry.savedAt]));
    const newer = items.filter(({ entry }) => entry.savedAt > (here.get(entry.id) ?? -1));
    if (newer.length < 1) return 0;
    return (await this.put(newer))?.length ?? null;
  }

  private async itemOf(
    object: GameObject,
    described: Pick<NewEntry, 'kind' | 'tag' | 'name'>,
    replacing?: ShelfEntry
  ): Promise<ShelfItem> {
    const thumbnail = await this.pictures.pictureOf(object);
    const entry = { ...fresh(described, replacing), ...(thumbnail ? { thumbnail } : {}) };
    return { entry, files: this.saveData.objectFiles(object) };
  }

  /**
   * Writes things to the shelf and lists them. Where there is no room, what was taken off goes for good
   * first, and it is tried once more.
   */
  private async put(items: readonly ShelfItem[]): Promise<readonly ShelfEntry[] | null> {
    let put = await this.store.put(items);
    if (!put) {
      await this.store.sweep(Infinity);
      put = await this.store.put(items);
    }
    await this.read();
    if (put) void keepStoragePersistent();
    return put;
  }

  private async relist(entry: ShelfEntry): Promise<boolean> {
    const done = await this.store.relist([entry]);
    await this.read();
    return done;
  }

  private async read(): Promise<void> {
    const listed = await this.store.list();
    this.isUsable.set(listed !== null);
    if (listed) this.kept.set(listed);
  }
}

/** The name a thing off the table goes by on the shelf: a note by its title, anything else by its own; empty for none. */
export function shelfNameOf(object: TabletopObject): string {
  return (object instanceof TextNote ? object.title : object.name).trim();
}

/** What a thing off the table is listed as. */
function describe(object: TabletopObject): { kind: ShelfKind; tag: string; name: string } {
  return {
    kind: object instanceof GameCharacter ? 'piece' : 'thing',
    tag: object.aliasName,
    name: shelfNameOf(object),
  };
}

/** What is listed of a thing about to be put on the shelf, by the name and in the folder of the one it replaces. */
function fresh(described: Pick<NewEntry, 'kind' | 'tag' | 'name'>, replacing?: ShelfEntry): NewEntry {
  return {
    ...described,
    id: replacing?.id ?? generateUuid(),
    name: replacing?.name ?? described.name,
    folder: replacing?.folder ?? '',
    savedAt: Date.now(),
  };
}
