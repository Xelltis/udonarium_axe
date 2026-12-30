import { computed, linkedSignal, signal } from '@angular/core';
import { chatSearchOffsets, chatSearchQuery } from '@axe/features/chat/chat-search/chat-search';

/** A stretch of a text, by its offsets. */
export interface TextStretch {
  readonly from: number;
  readonly to: number;
}

/** Looks for words in the text of a palette as it is written, width and case aside, going round from the last to the first. */
export class PaletteTextFind {
  /** What is typed to look for. */
  readonly query = signal('');

  constructor(private readonly text: () => string) {}

  /** Where it stands in the text, in order. */
  readonly found = computed<readonly TextStretch[]>(() =>
    chatSearchOffsets(this.text(), chatSearchQuery(this.query())).map(([from, to]) => ({ from, to }))
  );

  /** Which of them the reader is at; back to the first as something else is looked for. */
  readonly at = linkedSignal({ source: this.query, computation: () => 0 });

  /** The one the reader is at, or null for none found. */
  readonly current = computed(() => {
    const found = this.found();
    return found[Math.min(this.at(), found.length - 1)] ?? null;
  });

  /** Goes on to the next, or back to the one before. */
  step(by: 1 | -1): void {
    const count = this.found().length;
    if (count > 0) this.at.update((at) => (Math.min(at, count - 1) + by + count) % count);
  }
}
