/** The two ways a palette lists its lines: named first, or as they are written with little room between them. */
export type PaletteLayout = 'named' | 'dense';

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
}

/** How a palette is drawn for a reader who has set nothing of it. */
export const DEFAULT_PALETTE_LOOK: PaletteLook = {
  layout: 'named',
  wraps: { named: true, dense: false },
  sendMark: true,
  wrapsTabs: null,
};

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
    };
  } catch {
    return usual;
  }
}

function answer(kept: unknown, usual: boolean): boolean {
  return typeof kept === 'boolean' ? kept : usual;
}
