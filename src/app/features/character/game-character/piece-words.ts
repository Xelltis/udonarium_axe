import { DestroyRef, signal } from '@angular/core';
import { pieceWord$, type PieceWordTone } from '@axe/core/event/domain-events';

/** How long a word floats over a piece: as long as the number of a change does. */
const FLOATING_WORD_MS = 1300;
/** How many words float over a piece at once at the most, the oldest going first. */
const FLOATING_WORD_LIMIT = 4;

/** A word floating over a piece, in the reader's own language. */
export interface FloatingWord {
  readonly key: number;
  readonly word: string;
  readonly tone: PieceWordTone;
}

/** What the words over a piece ask of the piece's component. */
export interface PieceWordsHost {
  /** The piece they are shown over, by its identifier; nothing before one is bound. */
  identifier(): string | undefined;
  /** Puts a message into the reader's own language. */
  say(message: string): string;
  /** Ends the display with the piece's component. */
  readonly destroyRef: DestroyRef;
}

/** The words shown over a piece for a moment as they come in, such as that a blow missed it. */
export class PieceWords {
  /** The words floating over the piece now, oldest first. */
  readonly floating = signal<readonly FloatingWord[]>([]);

  private lastKey = 0;
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();

  constructor(private readonly host: PieceWordsHost) {
    pieceWord$.subscribe(({ identifier, word, tone }) => {
      if (identifier === this.host.identifier()) this.show(this.host.say(word), tone);
    }, host.destroyRef);
    host.destroyRef.onDestroy(() => this.timers.forEach(clearTimeout));
  }

  private show(word: string, tone: PieceWordTone): void {
    const key = ++this.lastKey;
    this.floating.update((words) => [...words, { key, word, tone }].slice(-FLOATING_WORD_LIMIT));
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      this.floating.update((words) => words.filter((one) => one.key !== key));
    }, FLOATING_WORD_MS);
    this.timers.add(timer);
  }
}
