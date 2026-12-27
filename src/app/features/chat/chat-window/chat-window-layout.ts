/**
 * Where a chat window has its palettes: `beside` the log, `stacked` under it in a column at the side of
 * the screen, in a pane of their `own` after the box in a band, or `swapped` for the log in the same
 * place where there is room for one of the two.
 */
export type PalettePlace = 'beside' | 'stacked' | 'own' | 'swapped';

/** What the place of the palettes is read from. */
export interface ChatWindowRoom {
  /** The width and height the window's content has, in px. */
  readonly width: number;
  readonly height: number;
  /** The kind of edge the window is docked at, or null while it floats. */
  readonly docked: 'column' | 'band' | null;
  /** Whether it is laid out as a floating window made low is, with the box beside the log. */
  readonly low: boolean;
  /** Whether it is drawn on a phone's screen. */
  readonly compact: boolean;
}

/** The least width of a floating window that has its palettes beside the log, in px. */
const BESIDE_LEAST_PX = 600;
/** The least height of a docked column that has its palettes under the log, in px. */
const STACKED_LEAST_PX = 480;
/** The least width of a band that parts the log, the box and the palettes, in px, as its styles have it. */
const BAND_PARTED_LEAST_PX = 720;

/** How wide the palettes beside the log are until the reader draws their edge, in px. */
export const PALETTE_BESIDE_PX = 264;
/** The least the log keeps beside them, in px: a face and some fifteen letters after it. */
export const LOG_BESIDE_LEAST_PX = 300;
/** The least the palettes beside the log are drawn at, in px. */
export const PALETTE_BESIDE_LEAST_PX = 200;

/** Where a chat window of this size has its palettes; one not measured yet, wherever a wide one has them. */
export function palettePlaceOf(room: ChatWindowRoom): PalettePlace {
  if (room.compact) return 'swapped';
  if (room.docked === 'column') return room.height > 0 && room.height < STACKED_LEAST_PX ? 'swapped' : 'stacked';
  if (room.docked === 'band') return room.width >= BAND_PARTED_LEAST_PX ? 'own' : 'swapped';
  if (room.low) return 'swapped';
  return room.width > 0 && room.width < BESIDE_LEAST_PX ? 'swapped' : 'beside';
}

/** How wide the palettes stand beside the log: as wide as asked, as far as the log keeps its least. */
export function paletteWidthBeside(asked: number, room: number): number {
  return Math.max(PALETTE_BESIDE_LEAST_PX, Math.min(asked, room - LOG_BESIDE_LEAST_PX));
}
