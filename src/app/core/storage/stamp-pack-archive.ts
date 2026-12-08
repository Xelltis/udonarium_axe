import type { ZipEntry } from '@axe/core/storage/zip-archive-message';

/** The entry a zip of a room's stamp set describes the set in. */
export const STAMP_PACK_ENTRY = 'stamp-pack.json';

/** What the description says it is, so that a zip of something else is never read as a stamp set. */
export const STAMP_PACK_MARKER = 'udonarium-axe-stamp-pack';

/**
 * The folder a zip of a stamp set keeps its description in: empty where it lies at the top, as
 * written, and the folder's path, slash and all, for one packed again inside a folder. Null for a
 * zip that holds no description marked as a stamp set's, which a load then reads as it would any
 * other zip.
 *
 * Only an entry named as the description is read, and only for the mark, so telling a zip apart
 * costs nothing for one of anything else.
 */
export async function stampPackFolderOf(entries: readonly ZipEntry[]): Promise<string | null> {
  for (const entry of entries) {
    if (entry.name !== STAMP_PACK_ENTRY && !entry.name.endsWith(`/${STAMP_PACK_ENTRY}`)) continue;
    if (await isMarked(entry.blob)) return entry.name.slice(0, entry.name.length - STAMP_PACK_ENTRY.length);
  }
  return null;
}

async function isMarked(blob: Blob): Promise<boolean> {
  try {
    const held: unknown = JSON.parse(await blob.text());
    return typeof held === 'object' && held !== null && (held as Record<string, unknown>)['kind'] === STAMP_PACK_MARKER;
  } catch {
    return false;
  }
}
