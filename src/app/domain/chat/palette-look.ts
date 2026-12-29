import { clamp } from '@axe/core/util/clamp';

/** The two ways a palette lists its lines: named first, or as they are written with little room between them. */
export type PaletteLayout = 'named' | 'dense';

/** How wide tabs are drawn: each as wide as its name, or all of them alike, by how many letters there is room for. */
export const PALETTE_TAB_WIDTHS = ['auto', 'small', 'medium', 'large'] as const;

export type PaletteTabWidth = (typeof PALETTE_TAB_WIDTHS)[number];

/** How this reader has the lines of a palette drawn, whosever palette it is. */
export interface PaletteLook {
  readonly layout: PaletteLayout;
  /** Whether a line too long for the list goes on to the next row, set for each of the two ways apart. */
  readonly wraps: Readonly<Record<PaletteLayout, boolean>>;
  /** Whether a line has the mark at its end that sends it at one press. */
  readonly sendMark: boolean;
  /**
   * Whether tabs too many for a row go on to the next, rather than the row being scrolled across; null for a
   * reader who has not said, for whom it goes by the screen.
   */
  readonly wrapsTabs: boolean | null;
  /**
   * How large the words of a line are drawn, in px, the names and headings round it as much larger or smaller
   * than usual; null for a reader who has them go by the words of the screen.
   */
  readonly fontSize: number | null;
  /** How wide the names of the pieces whose palettes are out are drawn. */
  readonly pieceWidth: PaletteTabWidth;
  /** How wide the tabs of a palette, and the headings to jump to, are drawn. */
  readonly tabWidth: PaletteTabWidth;
  /** Whether a window of palettes let out of the chat opens with a box of its own to say their lines from. */
  readonly ownBox: boolean;
}

/** How a palette is drawn for a reader who has set nothing of it. */
export const DEFAULT_PALETTE_LOOK: PaletteLook = {
  layout: 'named',
  wraps: { named: true, dense: false },
  sendMark: true,
  wrapsTabs: null,
  fontSize: null,
  pieceWidth: 'auto',
  tabWidth: 'auto',
  ownBox: false,
};

/** The words of a line at the usual size of the screen's, in px, which a size of the reader's own is measured by. */
export const PALETTE_FONT_SIZE_USUAL = 13;
/** The least and the most a reader may have the words of a palette, in px, as those of the log are. */
export const PALETTE_FONT_SIZE_MIN = 10;
export const PALETTE_FONT_SIZE_MAX = 24;

/** A size of words as a palette may be drawn in, in px; the usual one for what is no number. */
export function paletteFontSize(px: number): number {
  if (!Number.isFinite(px)) return PALETTE_FONT_SIZE_USUAL;
  return clamp(Math.round(px), PALETTE_FONT_SIZE_MIN, PALETTE_FONT_SIZE_MAX);
}

/** What was kept of how a palette is drawn, anything missing or unread being as for a reader who set nothing. */
export function parsePaletteLook(raw: string | null): PaletteLook {
  const usual = DEFAULT_PALETTE_LOOK;
  try {
    const kept = JSON.parse(raw ?? 'null') as Partial<Record<keyof PaletteLook, unknown>> | null;
    const wraps = (kept?.wraps ?? {}) as Partial<Record<PaletteLayout, unknown>>;
    return {
      layout: kept?.layout === 'dense' ? 'dense' : usual.layout,
      wraps: { named: answer(wraps.named, usual.wraps.named), dense: answer(wraps.dense, usual.wraps.dense) },
      sendMark: answer(kept?.sendMark, usual.sendMark),
      wrapsTabs: typeof kept?.wrapsTabs === 'boolean' ? kept.wrapsTabs : usual.wrapsTabs,
      fontSize: typeof kept?.fontSize === 'number' ? paletteFontSize(kept.fontSize) : usual.fontSize,
      pieceWidth: width(kept?.pieceWidth, usual.pieceWidth),
      tabWidth: width(kept?.tabWidth, usual.tabWidth),
      ownBox: answer(kept?.ownBox, usual.ownBox),
    };
  } catch {
    return usual;
  }
}

function answer(kept: unknown, usual: boolean): boolean {
  return typeof kept === 'boolean' ? kept : usual;
}

function width(kept: unknown, usual: PaletteTabWidth): PaletteTabWidth {
  return PALETTE_TAB_WIDTHS.find((one) => one === kept) ?? usual;
}
