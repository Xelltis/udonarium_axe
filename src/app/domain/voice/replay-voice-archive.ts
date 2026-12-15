/** The folder of an archive the pieces of voice of a recording's call go in, apart from what every build reads. */
export const REPLAY_VOICE_ARCHIVE_DIR = 'voices/';
/** The list of the pieces of voice an archive holds, beside its manifest. */
export const REPLAY_VOICE_INDEX_NAME = 'voices.json';

const INDEX_VERSION = 1;
const SAFE_FILE = /^[\w.-]+$/;

/** One piece of voice as an archive lists it: its file in {@link REPLAY_VOICE_ARCHIVE_DIR}, and what is known of it. */
export interface ReplayVoiceIndexEntry {
  readonly file: string;
  readonly userId: string;
  /** The name the speaker went by as the piece was taken down. */
  readonly name: string;
  /** When its sound began and ended, in milliseconds on the clock the recording's events are timed by. */
  readonly startedAt: number;
  readonly endedAt: number;
  /** The space the room's call rang in as the piece was taken down, empty for none. */
  readonly space: string;
  /** The kind of file it is. */
  readonly type: string;
}

/** The name the file of the piece at `index` goes into an archive under, ending as its kind of file does. */
export function replayVoiceFileName(index: number, type: string): string {
  return `${String(index).padStart(6, '0')}${extensionOf(type)}`;
}

/** The list of an archive's pieces of voice, as written beside its manifest. */
export function writeReplayVoiceIndex(entries: readonly ReplayVoiceIndexEntry[]): string {
  return JSON.stringify({ version: INDEX_VERSION, pieces: entries }, null, 2);
}

/**
 * The pieces of voice an archive lists. One written wrongly, or naming a file anywhere but in its
 * folder, is passed over; text that does not parse, or a list from a later version, lists none.
 */
export function readReplayVoiceIndex(text: string): ReplayVoiceIndexEntry[] {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return [];
  }
  if (!isRecord(raw) || raw['version'] !== INDEX_VERSION || !Array.isArray(raw['pieces'])) return [];
  return raw['pieces'].flatMap((piece: unknown) => {
    const entry = entryOf(piece);
    return entry ? [entry] : [];
  });
}

function entryOf(piece: unknown): ReplayVoiceIndexEntry | null {
  if (!isRecord(piece)) return null;
  const { file, userId, name, startedAt, endedAt, space, type } = piece;
  if (typeof file !== 'string' || !SAFE_FILE.test(file) || file.startsWith('.')) return null;
  if (typeof userId !== 'string' || userId.length < 1) return null;
  if (typeof startedAt !== 'number' || typeof endedAt !== 'number') return null;
  if (!Number.isFinite(startedAt) || !Number.isFinite(endedAt) || endedAt <= startedAt) return null;
  return {
    file,
    userId,
    name: typeof name === 'string' ? name : '',
    startedAt,
    endedAt,
    space: typeof space === 'string' ? space : '',
    type: typeof type === 'string' ? type : '',
  };
}

function extensionOf(type: string): string {
  if (type.startsWith('audio/webm')) return '.webm';
  if (type.startsWith('audio/ogg')) return '.ogg';
  if (type.startsWith('audio/mp4')) return '.m4a';
  return '.bin';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
