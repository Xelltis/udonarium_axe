import * as FileReaderUtil from '@axe/core/storage/file-reader-util';
import { SHELF_KINDS, type ShelfEntry, type ShelfItem, type ShelfKind } from '@axe/core/storage/shelf-store';
import { storedBytesOf } from '@axe/core/storage/stored-bytes';
import type { ZipEntry } from '@axe/core/storage/zip-archive-message';

/** The entry a zip of a whole shelf lists what it holds in. */
export const SHELF_LIST_ENTRY = 'shelf.json';

/**
 * What the name of a thing's data ends in. A version that knows nothing of shelves takes every `.xml` in a zip
 * for something to make in its room, and would have a room kept here take the place of the one it is in.
 */
const DATA_SUFFIX = '.shelf';

/** What the list says it is, so that a zip of something else is never read as a shelf. */
const SHELF_MARKER = 'udonarium-axe-shelf';

/** A file of a thing as the list names it: what it is called there, and the entry of the zip that holds it. */
interface ListedFile {
  readonly name: string;
  readonly type: string;
  readonly entry: string;
}

interface ListedThing extends Omit<ShelfItem['entry'], 'thumbnail' | 'removedAt'> {
  /** The entry that holds the small picture it is listed by. */
  readonly picture?: string;
  readonly files: readonly ListedFile[];
}

/**
 * The files a zip of a whole shelf is packed from: the list of what it holds, and each file the things on it
 * are made of, one several of them came with packed once.
 */
export async function packShelf(
  things: readonly { readonly entry: ShelfEntry; readonly files: readonly File[] }[]
): Promise<File[]> {
  const packed = new Map<string, File>();
  const listed: ListedThing[] = [];
  for (const [at, { entry, files }] of things.entries()) {
    const { id, kind, name, folder, tag, savedAt, thumbnail } = entry;
    const named: ListedFile[] = [];
    for (const file of files) {
      const { name: called, type } = file;
      const isWritten = called.endsWith('.xml');
      const key = isWritten
        ? `${at}-${called}${DATA_SUFFIX}`
        : `${await FileReaderUtil.calcSHA256Async(file)}${extensionOf(called)}`;
      if (!packed.has(key)) packed.set(key, new File([file], key, { type }));
      named.push({ name: called, type, entry: key });
    }
    const picture = thumbnail ? `${at}-picture.webp` : undefined;
    if (thumbnail && picture) packed.set(picture, new File([thumbnail.bytes], picture, { type: thumbnail.type }));
    listed.push({ id, kind, name, folder, tag, savedAt, ...(picture ? { picture } : {}), files: named });
  }
  const list = JSON.stringify({ kind: SHELF_MARKER, version: 1, things: listed });
  return [new File([list], SHELF_LIST_ENTRY, { type: 'application/json' }), ...packed.values()];
}

/**
 * The things a zip of a whole shelf holds, ready to be put on this one, or null for any other zip. A thing the
 * list says too little of, or whose files are not all there, is passed over.
 */
export async function readShelf(entries: readonly ZipEntry[]): Promise<ShelfItem[] | null> {
  const listed = await shelfListOf(entries);
  if (!listed) return null;
  const held = new Map(
    entries.flatMap(({ name, blob }) =>
      name.startsWith(listed.folder) ? [[name.slice(listed.folder.length), blob]] : []
    )
  );
  const items: ShelfItem[] = [];
  for (const thing of listed.things) {
    const { id, kind, name, folder, tag, savedAt, picture, files: named } = thing;
    const files = named.flatMap((file) => {
      const blob = held.get(file.entry);
      return blob ? [new File([blob], file.name, { type: file.type })] : [];
    });
    if (files.length < named.length) continue;
    const small = picture ? held.get(picture) : undefined;
    items.push({
      entry: { id, kind, name, folder, tag, savedAt, ...(small ? { thumbnail: await thumbnailOf(small) } : {}) },
      files,
    });
  }
  return items;
}

/** Whether a zip is one of a whole shelf. */
export async function isShelfArchive(entries: readonly ZipEntry[]): Promise<boolean> {
  return (await shelfListOf(entries)) !== null;
}

async function thumbnailOf(blob: Blob): Promise<ShelfEntry['thumbnail']> {
  return { type: 'image/webp', bytes: (await storedBytesOf(blob)).bytes };
}

async function shelfListOf(
  entries: readonly ZipEntry[]
): Promise<{ readonly folder: string; readonly things: readonly ListedThing[] } | null> {
  for (const { name, blob } of entries) {
    if (name !== SHELF_LIST_ENTRY && !name.endsWith(`/${SHELF_LIST_ENTRY}`)) continue;
    try {
      const list = JSON.parse(await blob.text()) as { kind?: unknown; things?: unknown } | null;
      if (list?.kind !== SHELF_MARKER || !Array.isArray(list.things)) continue;
      return {
        folder: name.slice(0, name.length - SHELF_LIST_ENTRY.length),
        things: list.things.filter(isListedThing),
      };
    } catch {
      continue;
    }
  }
  return null;
}

function isListedThing(value: unknown): value is ListedThing {
  const thing = value as Partial<ListedThing> | null;
  return (
    typeof thing?.id === 'string' &&
    SHELF_KINDS.includes(thing.kind as ShelfKind) &&
    [thing.name, thing.folder, thing.tag].every((word) => typeof word === 'string') &&
    typeof thing.savedAt === 'number' &&
    Array.isArray(thing.files) &&
    thing.files.length > 0 &&
    thing.files.every((file) => [file?.name, file?.type, file?.entry].every((word) => typeof word === 'string'))
  );
}

function extensionOf(name: string): string {
  return /\.[0-9a-z]+$/i.exec(name)?.[0] ?? '';
}
