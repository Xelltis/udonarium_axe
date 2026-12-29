import { StreamUnzip } from '@axe/core/util/stream-unzip';
import type { ReplayBoardScene } from '@axe/domain/replay/replay-board-view';
import { unpackBoards, type WatchBoards } from '@axe/domain/replay/watch/watch-boards';
import {
  readWatchHead,
  WATCH_BOARDS_NAME,
  WATCH_HEAD_NAME,
  type WatchHead,
  type WatchLook,
} from '@axe/domain/replay/watch/watch-file';
import { MAX_WATCH_BYTES } from '@axe/domain/replay/watch/watch-link';

/** Why a replay cannot be shown: the file holds none, or one written by a later version than this page. */
export type WatchReadProblem = 'none' | 'newer';

export class WatchReadError extends Error {
  constructor(readonly problem: WatchReadProblem) {
    super(`could not read the replay: ${problem}`);
    this.name = 'WatchReadError';
  }
}

/**
 * Reads a replay to be shown as it comes in. What it is laid out by comes first, so `whenLaidOut` settles, and it may be
 * shown, long before the last of its pictures and sounds is here; each of those settles for itself, and one the file
 * turns out not to hold settles as null once the file is through.
 */
export class WatchReader {
  private readonly unzip = new StreamUnzip((name, bytes) => this.take(name, bytes), { maxEntryBytes: MAX_WATCH_BYTES });
  private readonly files = new Map<string, Blob>();
  private readonly waiting = new Map<string, ((file: Blob | null) => void)[]>();
  private settle!: () => void;
  private refuse!: (reason: unknown) => void;
  private isThrough = false;
  private isLaidOut = false;

  head: WatchHead | null = null;
  readonly looks = new Map<string, WatchLook>();
  boards: ReadonlyMap<number, ReplayBoardScene | null> = new Map();
  readonly whenLaidOut = new Promise<void>((resolve, reject) => {
    this.settle = resolve;
    this.refuse = reject;
  });

  constructor() {
    this.whenLaidOut.catch(() => undefined);
  }

  push(bytes: Uint8Array): void {
    this.unzip.push(bytes);
  }

  /** Says that the file is through. Throws where it was cut short, or holds no replay. */
  end(): void {
    let reason: unknown = new WatchReadError('none');
    try {
      this.unzip.end();
    } catch (cut) {
      if (this.head) reason = cut;
    }
    const isWhole = this.isLaidOut && reason instanceof WatchReadError;
    this.giveUp(reason);
    if (!isWhole) throw reason;
  }

  /** Says that no more of the file will come, and why: what waits for the rest of it waits no longer. */
  giveUp(reason: unknown): void {
    this.isThrough = true;
    for (const waiting of this.waiting.values()) for (const settle of waiting) settle(null);
    this.waiting.clear();
    this.refuse(reason);
  }

  image(identifier: string): Promise<Blob | null> {
    return this.file(this.head?.images[identifier]);
  }

  sound(identifier: string): Promise<Blob | null> {
    return this.file(this.head?.sounds[identifier]);
  }

  private file(entry: string | undefined): Promise<Blob | null> {
    const held = entry ? this.files.get(entry) : null;
    if (!entry || held || this.isThrough) return Promise.resolve(held ?? null);
    return new Promise((resolve) => this.waiting.set(entry, [...(this.waiting.get(entry) ?? []), resolve]));
  }

  private take(name: string, bytes: Uint8Array<ArrayBuffer>): void {
    if (this.head === null) {
      const head = name === WATCH_HEAD_NAME ? readWatchHead(jsonIn(bytes)) : null;
      if (head === null || head === 'newer') {
        const problem = new WatchReadError(head ?? 'none');
        this.refuse(problem);
        throw problem;
      }
      this.head = head;
      return;
    }
    if (name === WATCH_BOARDS_NAME) {
      this.boards = unpackBoards(jsonIn(bytes) as WatchBoards);
      this.isLaidOut = true;
      this.settle();
      return;
    }
    if (this.head.looks.some(({ entry }) => entry === name)) {
      this.looks.set(name, jsonIn(bytes) as WatchLook);
      return;
    }
    const file = new Blob([bytes], { type: typeOf(name) });
    this.files.set(name, file);
    for (const settle of this.waiting.get(name) ?? []) settle(file);
    this.waiting.delete(name);
  }
}

function jsonIn(bytes: Uint8Array): unknown {
  return JSON.parse(new TextDecoder().decode(bytes));
}

/** The kind of file an entry is, by the ending the writer gave it: a picture or a sound, and nothing a page would run. */
function typeOf(name: string): string {
  const ending = /\.([\w-]+)$/.exec(name)?.[1] ?? '';
  if (name.startsWith('sounds/')) return `audio/${ending}`;
  if (ending === 'svg') return 'image/svg+xml';
  return /^(png|jpeg|webp|gif|avif)$/.test(ending) ? `image/${ending}` : 'application/octet-stream';
}
