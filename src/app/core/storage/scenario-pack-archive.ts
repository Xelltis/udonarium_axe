import type { ZipEntry } from '@axe/core/storage/zip-archive-message';

/** The entry a zip of parts of a scenario, to be added to a room, keeps them in. */
export const SCENARIO_PACK_ENTRY = 'scenario.xml';

/**
 * The element those parts are written under. No version made anything of it before there were any, so
 * that one that knows nothing of them passes over the whole of it and leaves its room as it is.
 */
export const SCENARIO_PACK_TAG = 'scenario-pack';

/**
 * The folder a zip of scenario parts keeps them in: empty where they lie at the top, as written, and the
 * folder's path, slash and all, for one packed again inside a folder. Null for any other zip.
 */
export async function scenarioPackFolderOf(entries: readonly ZipEntry[]): Promise<string | null> {
  for (const entry of entries) {
    if (entry.name !== SCENARIO_PACK_ENTRY && !entry.name.endsWith(`/${SCENARIO_PACK_ENTRY}`)) continue;
    const head = await entry.blob.slice(0, 400).text();
    if (new RegExp(`<${SCENARIO_PACK_TAG}[\\s>]`).test(head)) {
      return entry.name.slice(0, entry.name.length - SCENARIO_PACK_ENTRY.length);
    }
  }
  return null;
}
