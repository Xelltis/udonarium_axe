import { readZipEntries } from '@axe/core/storage/zip-archive';
import type { ZipEntry } from '@axe/core/storage/zip-archive-message';
import {
  BLANK_ABOUT,
  readScenarioAbout,
  SCENARIO_ABOUT_ENTRY,
  type ScenarioAbout,
} from '@axe/domain/scenario-share/scenario-about';

/** How much of the room's data is read to see that it is a room's. */
const ROOM_HEAD_BYTES = 4096;

/** A scenario fetched, looked into only as far as its cover. */
export interface ScenarioFile {
  readonly file: File;
  readonly about: ScenarioAbout;
  /** The picture on its cover; null for none. */
  readonly cover: Blob | null;
}

/**
 * Looks into a zip for a scenario: a saved room, with what is said of it beside it. Null where it holds no room or is
 * no zip. A room with nothing said of it goes by the name of its file.
 */
export async function readScenarioFile(blob: Blob, name: string): Promise<ScenarioFile | null> {
  let entries: ZipEntry[];
  try {
    entries = await readZipEntries(blob);
  } catch {
    return null;
  }
  const data = entries.find((entry) => baseNameOf(entry.name) === 'data.xml');
  if (!data || !/<room\b/.test(await data.blob.slice(0, ROOM_HEAD_BYTES).text())) return null;

  const written = entries.find((entry) => baseNameOf(entry.name) === SCENARIO_ABOUT_ENTRY);
  const about = written ? readScenarioAbout(await written.blob.text()) : null;
  const title = about?.title || name.replace(/\.zip$/i, '');
  const cover = about?.cover ? entries.find((entry) => isPicture(entry.name, about.cover)) : undefined;
  return {
    file: new File([blob], name, { type: 'application/zip' }),
    about: { ...(about ?? BLANK_ABOUT), title },
    cover: cover?.blob ?? null,
  };
}

/** The name a scenario's file goes by, from where it was fetched. */
export function scenarioFileNameOf(url: string): string {
  const last = new URL(url).pathname.split('/').at(-1) ?? '';
  try {
    return decodeURIComponent(last) || 'scenario.zip';
  } catch {
    return last || 'scenario.zip';
  }
}

function baseNameOf(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

function isPicture(path: string, identifier: string): boolean {
  const name = baseNameOf(path);
  return name.startsWith(`${identifier}.`) && /\.(?:webp|png|jpe?g|gif|avif)$/i.test(name);
}
