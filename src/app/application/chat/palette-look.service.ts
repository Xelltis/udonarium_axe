import { computed, inject, Injectable, signal } from '@angular/core';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { type PaletteLayout, type PaletteLook, parsePaletteLook } from '@axe/domain/chat/palette-look';

/**
 * How this reader has the lines of chat palettes drawn, wherever a palette stands: in the chat window, the
 * strip under the table, a window of its own or novel mode.
 *
 * Kept in this browser rather than in the room, since it is a way of reading a palette.
 */
@Injectable({ providedIn: 'root' })
export class PaletteLookService {
  private readonly viewport = inject(ViewportService);
  private readonly held = signal<PaletteLook>(parsePaletteLook(readLocal(STORAGE_KEYS.paletteLook)));

  /** Whether lines are listed as they are written, close together, rather than by their names. */
  readonly dense = computed(() => this.held().layout === 'dense');

  /** Whether a line too long for the list goes on to the next row, in the way lines are listed now. */
  readonly wraps = computed(() => this.held().wraps[this.held().layout]);

  /** Whether a line has the mark at its end that sends it at one press. */
  readonly sendMark = computed(() => this.held().sendMark);

  /**
   * Whether tabs too many for a row go on to the next. Until the reader says, they do but on a phone, where a
   * finger goes across them easily and rows of them would leave no room for the lines.
   */
  readonly wrapsTabs = computed(() => this.held().wrapsTabs ?? !this.viewport.isCompact());

  /** Lists lines the one way or the other, each as this reader last left it. */
  setLayout(layout: PaletteLayout): void {
    this.keep({ layout });
  }

  /** Has long lines go on to the next row or not, in the way lines are listed now. */
  setWraps(wraps: boolean): void {
    this.keep({ wraps: { ...this.held().wraps, [this.held().layout]: wraps } });
  }

  /** Has lines carry the mark that sends them at one press, or not. */
  setSendMark(sendMark: boolean): void {
    this.keep({ sendMark });
  }

  /** Has tabs too many for a row go on to the next, or be scrolled across. */
  setWrapsTabs(wrapsTabs: boolean): void {
    this.keep({ wrapsTabs });
  }

  private keep(part: Partial<PaletteLook>): void {
    this.held.update((held) => ({ ...held, ...part }));
    writeLocal(STORAGE_KEYS.paletteLook, JSON.stringify(this.held()));
  }
}
