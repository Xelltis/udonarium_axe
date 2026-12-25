import { DOCUMENT } from '@angular/common';
import { computed, DestroyRef, effect, inject, Injectable, signal } from '@angular/core';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { AttachedDocuments } from '@axe/domain/ui/attached-documents';

/** How large the words of the screen are drawn, in the order the one button for it goes through them. */
export const WORD_SIZES = ['standard', 'large', 'extraLarge', 'small'] as const;

export type WordSize = (typeof WORD_SIZES)[number];

/** How many times as large as usual each draws them. */
export const WORD_SCALES: Readonly<Record<WordSize, number>> = {
  small: 0.9,
  standard: 1,
  large: 1.15,
  extraLarge: 1.3,
};

/** The property of the page the styles multiply every size of letters by (`scripts/postcss-word-size.cjs`). */
const WORD_SIZE_PROPERTY = '--axe-word-size';

/**
 * How large the words of the panels, the menus and the widgets are drawn on this screen, chosen by the reader
 * and kept in their browser. What is drawn as a picture of the game, as the names over the pieces or a cut-in,
 * keeps its own size (`own-word-size` in the styles), and so does the log of the chat, which has a setting.
 */
@Injectable({ providedIn: 'root' })
export class WordSizeService {
  readonly setting = signal<WordSize>(storedSize());

  /** How many times as large as usual words are drawn. */
  readonly scale = computed(() => WORD_SCALES[this.setting()]);

  constructor() {
    AttachedDocuments.begin(inject(DOCUMENT));
    inject(DestroyRef).onDestroy(AttachedDocuments.onChange((documents) => this.write(documents)));
    effect(() => this.write(AttachedDocuments.all()));
  }

  /** Moves the size on to the next, round again from the last. */
  cycle(): void {
    const next = WORD_SIZES[(WORD_SIZES.indexOf(this.setting()) + 1) % WORD_SIZES.length];
    this.setting.set(next);
    writeLocal(STORAGE_KEYS.wordSize, next);
  }

  private write(documents: readonly Document[]): void {
    for (const { documentElement } of documents) {
      if (this.scale() === 1) documentElement.style.removeProperty(WORD_SIZE_PROPERTY);
      else documentElement.style.setProperty(WORD_SIZE_PROPERTY, `${this.scale()}`);
    }
  }
}

function storedSize(): WordSize {
  const stored = readLocal(STORAGE_KEYS.wordSize);
  return WORD_SIZES.find((size) => size === stored) ?? 'standard';
}
