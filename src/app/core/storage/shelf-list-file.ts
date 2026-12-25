import type { ZipEntry } from '@axe/core/storage/zip-archive-message';

/** The entry a zip of a whole shelf lists what it holds in. */
export const SHELF_LIST_ENTRY = 'shelf.json';

/** What the list says it is, so that a zip of something else is never read as a shelf. */
export const SHELF_MARKER = 'udonarium-axe-shelf';

/** The list of a zip of a whole shelf, with the folder of the zip it stands in, or null for any other zip. */
export async function shelfListOf(
  entries: readonly ZipEntry[]
): Promise<{ readonly folder: string; readonly things: readonly unknown[] } | null> {
  for (const { name, blob } of entries) {
    if (name !== SHELF_LIST_ENTRY && !name.endsWith(`/${SHELF_LIST_ENTRY}`)) continue;
    try {
      const list = JSON.parse(await blob.text()) as { kind?: unknown; things?: unknown } | null;
      if (list?.kind !== SHELF_MARKER || !Array.isArray(list.things)) continue;
      return { folder: name.slice(0, name.length - SHELF_LIST_ENTRY.length), things: list.things };
    } catch {
      continue;
    }
  }
  return null;
}

/** Whether a zip is one of a whole shelf. */
export async function isShelfArchive(entries: readonly ZipEntry[]): Promise<boolean> {
  return (await shelfListOf(entries)) !== null;
}
