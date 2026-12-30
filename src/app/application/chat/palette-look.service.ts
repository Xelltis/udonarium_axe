import { computed, inject, Injectable, signal } from '@angular/core';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { WordSizeService } from '@axe/application/ui/word-size.service';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import {
  PALETTE_FONT_SIZE_USUAL,
  paletteFontSize,
  type PaletteLayout,
  type PaletteLook,
  type PaletteTabWidth,
  parsePaletteLook,
} from '@axe/domain/chat/palette-look';

/**
 * How this reader has the lines of chat palettes drawn, wherever a palette stands: in the chat window, the
 * strip under the table, a window of its own or novel mode.
 *
 * Kept in this browser rather than in the room, since it is a way of reading a palette.
 */
@Injectable({ providedIn: 'root' })
export class PaletteLookService {
  private readonly viewport = inject(ViewportService);
  private readonly wordSize = inject(WordSizeService);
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

  /** How large the words of a line are drawn, in px, as this reader set it; null while they go by those of the screen. */
  readonly fontSize = computed(() => this.held().fontSize);

  /** How many times as large as usual the words of a palette are drawn. */
  readonly scale = computed(() => {
    const own = this.fontSize();
    return own === null ? this.wordSize.scale() : own / PALETTE_FONT_SIZE_USUAL;
  });

  /**
   * What the styles multiply the sizes of letters in a palette by (`--axe-words`), in place of what the screen
   * has; null to leave them to the screen.
   */
  readonly ownWords = computed(() => (this.fontSize() === null ? null : this.scale()));

  /**
   * How high the rows of a palette are drawn, as a share of their usual height (`--palette-row`): with words of
   * the reader's own smaller than usual the rows come closer together, for more of them to be in sight. Larger
   * ones make their rows higher by themselves. Null while the words go by those of the screen.
   */
  readonly rowShare = computed(() => {
    const own = this.ownWords();
    return own === null || own >= 1 ? null : own;
  });

  /** How wide the names of the pieces whose palettes are out are drawn. */
  readonly pieceWidth = computed(() => this.held().pieceWidth);

  /** How wide the tabs of a palette, and the headings to jump to, are drawn. */
  readonly tabWidth = computed(() => this.held().tabWidth);

  /** Whether a window of palettes let out of the chat opens with a box of its own. */
  readonly ownBox = computed(() => this.held().ownBox);

  /** Has windows of palettes opened from now on have a box of their own, or not. */
  setOwnBox(ownBox: boolean): void {
    this.keep({ ownBox });
  }

  /** Has the words of a palette drawn so many px large, or go by those of the screen again for null. */
  setFontSize(px: number | null): void {
    this.keep({ fontSize: px === null ? null : paletteFontSize(px) });
  }

  /** Has the names of the pieces drawn as wide as each is, or all alike. */
  setPieceWidth(pieceWidth: PaletteTabWidth): void {
    this.keep({ pieceWidth });
  }

  /** Has the tabs of a palette drawn as wide as each is, or all alike. */
  setTabWidth(tabWidth: PaletteTabWidth): void {
    this.keep({ tabWidth });
  }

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
