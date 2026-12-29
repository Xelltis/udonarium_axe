import type { ReplaySoundtrack } from '@axe/domain/replay/replay-soundtrack';
import type { ReplayVideoSegment, ReplayVideoStyle } from '@axe/domain/replay/video/replay-video-timeline';

export const WATCH_FILE_KIND = 'udonarium-axe-watch';
/** The version of the file this app writes, and the newest it reads. */
export const WATCH_FILE_VERSION = 1;
export const WATCH_EXTENSION = 'axe-watch.zip';

export const WATCH_HEAD_NAME = 'watch.json';
export const WATCH_BOARDS_NAME = 'boards.json';

/** Which way up a replay is laid out: for a wide screen, or for a phone held upright. */
export const WATCH_WAYS = ['wide', 'upright'] as const;
export type WatchWay = (typeof WATCH_WAYS)[number];

export const WATCH_SIZES: Readonly<Record<WatchWay, { readonly width: number; readonly height: number }>> = {
  wide: { width: 1280, height: 720 },
  upright: { width: 720, height: 1280 },
};

/** What a file to be shown says of itself, which comes first in it. */
export interface WatchHead {
  readonly kind: typeof WATCH_FILE_KIND;
  readonly version: number;
  readonly title: string;
  readonly startedAt: number;
  readonly lang: string;
  /** The looks it was laid out in, each with the entry that holds it. */
  readonly looks: readonly WatchLookEntry[];
  /** The entry each picture and each sound is held in, by its identifier. */
  readonly images: Readonly<Record<string, string>>;
  readonly sounds: Readonly<Record<string, string>>;
}

export interface WatchLookEntry {
  readonly style: ReplayVideoStyle;
  readonly way: WatchWay;
  readonly entry: string;
}

/** A replay laid out in one look: what is drawn when, and what sounds. */
export interface WatchLook {
  readonly segments: readonly ReplayVideoSegment[];
  readonly totalMs: number;
  readonly sound: ReplaySoundtrack;
}

/** A name to be told as another wherever a file to be shown says it. */
export interface WatchRename {
  readonly from: string;
  readonly to: string;
}

/** What ties the parts of a file together, or says how they are drawn, and is no words of anybody's. */
const TIES: ReadonlySet<string> = new Set([
  'aliasName',
  'audioIdentifier',
  'background',
  'backgroundImageIdentifier',
  'color',
  'entry',
  'focus',
  'fromId',
  'gridColor',
  'id',
  'identifier',
  'imageIdentifier',
  'images',
  'kind',
  'mode',
  'openCells',
  'outcome',
  'pictureEffects',
  'portrait',
  'portraitEffects',
  'shape',
  'sideImageIdentifier',
  'sounds',
  'style',
  'targetId',
  'toIds',
  'way',
]);

/** What is told before it goes in, as it is broken to fit or taken apart there: a line, and a roll of the dice. */
const TOLD_BEFORE: ReadonlySet<string> = new Set(['comment', 'pages', 'result', 'steps']);

/**
 * How something said is told with names told as others, or null where none is. The longest name goes first, so that one
 * within another does not break it, whether that one is told as another or not, and what was told is not told again.
 */
export function namesTeller(renames: readonly WatchRename[]): ((said: string) => string) | null {
  const told = new Map(renames.filter(({ from }) => from.trim() !== '').map(({ from, to }) => [from, to]));
  if ([...told].every(([from, to]) => from === to)) return null;
  const names = [...told.keys()].sort((a, b) => b.length - a.length);
  const named = new RegExp(names.map((name) => name.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')).join('|'), 'g');
  return (said) => said.replace(named, (name) => told.get(name) ?? name);
}

/**
 * Something to be written into the file with names told as others, wherever in it they are said: in a line, over a
 * piece, in a notice. What only ties the parts of the file together is left as it is, as a short name may well stand
 * somewhere in it, and so is what was told before it came here, so that nobody is told as somebody told already.
 */
export function withNamesTold<T>(value: T, tell: ((said: string) => string) | null): T {
  if (!tell) return value;
  const walk = (held: unknown): unknown => {
    if (typeof held === 'string') return tell(held);
    if (Array.isArray(held)) return held.map(walk);
    if (typeof held !== 'object' || held === null) return held;
    return Object.fromEntries(
      Object.entries(held).map(([key, one]) => [key, TIES.has(key) || TOLD_BEFORE.has(key) ? one : walk(one)])
    );
  };
  return walk(value) as T;
}

/** Reads what a file says of itself; null for one that is no replay to be shown, and `newer` for one of a later app. */
export function readWatchHead(value: unknown): WatchHead | 'newer' | null {
  const head = value as Partial<WatchHead> | null;
  if (typeof head !== 'object' || head === null || head.kind !== WATCH_FILE_KIND) return null;
  if (typeof head.version !== 'number' || head.version < 1) return null;
  if (head.version > WATCH_FILE_VERSION) return 'newer';
  const looks = (Array.isArray(head.looks) ? head.looks : []).filter(
    (look: Partial<WatchLookEntry> | null) =>
      typeof look?.entry === 'string' && typeof look.style === 'string' && WATCH_WAYS.includes(look.way as WatchWay)
  );
  if (looks.length < 1) return null;
  return {
    kind: WATCH_FILE_KIND,
    version: head.version,
    title: typeof head.title === 'string' ? head.title.slice(0, 200) : '',
    startedAt: typeof head.startedAt === 'number' ? head.startedAt : 0,
    lang: typeof head.lang === 'string' ? head.lang : 'ja',
    looks,
    images: namesOf(head.images),
    sounds: namesOf(head.sounds),
  };
}

function namesOf(value: unknown): Record<string, string> {
  if (typeof value !== 'object' || value === null) return {};
  return Object.fromEntries(
    Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === 'string')
  );
}
