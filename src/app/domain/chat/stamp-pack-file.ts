import { STAMP_PACK_MARKER } from '@axe/core/storage/stamp-pack-archive';

/**
 * The version of the shape below. A file from a later version may hold what this one cannot read,
 * so it is turned away whole rather than read in part.
 */
export const STAMP_PACK_FILE_VERSION = 1;

/** One stamp as the file holds it: the name the set gives it, and the zip entry its picture is under. */
export interface StampPackFileStamp {
  readonly name: string;
  readonly file: string;
}

/** A set of stamps as a zip carries it from one room to another. */
export interface StampPackFile {
  readonly name: string;
  /** The stamps in the order the set offers them. */
  readonly stamps: readonly StampPackFileStamp[];
}

/**
 * What reading a description came to: the set; `notAPack` for text that is no stamp set's;
 * `tooNew` for a set written by a later version; `broken` for one marked as a set's that does not
 * hold one.
 */
export type StampPackFileRead =
  { readonly kind: 'pack'; readonly pack: StampPackFile } | { readonly kind: 'notAPack' | 'tooNew' | 'broken' };

/**
 * The text of the description in a zip of a stamp set: the mark and version, the set's name, and
 * each stamp's name with the zip entry its picture is packed under, in the set's order. The pictures
 * go in beside it as they are held.
 */
export function writeStampPackFile(pack: StampPackFile): string {
  return JSON.stringify(
    {
      kind: STAMP_PACK_MARKER,
      version: STAMP_PACK_FILE_VERSION,
      name: pack.name,
      stamps: pack.stamps.map((stamp) => ({ name: stamp.name, file: stamp.file })),
    },
    null,
    2
  );
}

/**
 * A stamp set read back out of a description someone was handed. Nothing in it is trusted: a set
 * whose stamps are not each a name and an entry is broken, and a name that is not text reads as
 * none.
 */
export function readStampPackFile(text: string): StampPackFileRead {
  let held: unknown;
  try {
    held = JSON.parse(text);
  } catch {
    return { kind: 'notAPack' };
  }
  if (typeof held !== 'object' || held === null) return { kind: 'notAPack' };
  const raw = held as Record<string, unknown>;
  if (raw['kind'] !== STAMP_PACK_MARKER) return { kind: 'notAPack' };

  const version = raw['version'];
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) return { kind: 'broken' };
  if (version > STAMP_PACK_FILE_VERSION) return { kind: 'tooNew' };

  const stamps = raw['stamps'];
  if (!Array.isArray(stamps)) return { kind: 'broken' };
  const read: StampPackFileStamp[] = [];
  for (const stamp of stamps) {
    if (typeof stamp !== 'object' || stamp === null) return { kind: 'broken' };
    const { name, file } = stamp as Record<string, unknown>;
    if (typeof file !== 'string' || file.trim().length < 1) return { kind: 'broken' };
    read.push({ name: typeof name === 'string' ? name.trim() : '', file });
  }
  const name = raw['name'];
  return { kind: 'pack', pack: { name: typeof name === 'string' ? name.trim() : '', stamps: read } };
}

/** A name for the zip that survives a trip through a file system, whatever the set is called. */
export function stampPackFileName(name: string): string {
  const cleaned = name
    .replace(/[\\/:*?"<>|]/g, '')
    .trim()
    .slice(0, 40);
  return `${cleaned.length > 0 ? cleaned : 'stamps'}.axe-stamps.zip`;
}
