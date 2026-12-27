/**
 * Where a chat window has its palettes. The log keeps its room in every one of them: in a strip `under`
 * the table, for a chat docked at the side of the screen, which gives them nothing of its own; `beside` the
 * log of a floating window, down its other side with the box for writing under them; in a pane of their
 * `own` after the box, in a band wide enough; or `stacked` under the log in a window too
 * narrow for two, as a phone's is upright.
 */
export type PalettePlace = 'under' | 'beside' | 'own' | 'stacked';

/** What the place of the palettes is read from. */
export interface ChatWindowRoom {
  /** The width the window's content has, in px. */
  readonly width: number;
  /** The kind of edge the window is docked at, or null while it floats. */
  readonly docked: 'column' | 'band' | null;
  /** Whether it is drawn on a phone's screen. */
  readonly compact: boolean;
}

/** The least width of a band that parts the log, the box and the palettes, in px, as its styles have it. */
const BAND_PARTED_LEAST_PX = 720;

/** How wide the palettes beside the log are until the reader draws their edge, in px. */
export const PALETTE_BESIDE_PX = 340;
/** The least the log keeps beside them, in px: a face and some fifteen letters after it. */
export const LOG_BESIDE_LEAST_PX = 300;
/** What the log keeps before the palettes are drawn at their least, in px: in a window drawn narrower they give way first. */
export const LOG_BESIDE_KEPT_PX = 400;
/** The least the log stands at beside palettes that come out by themselves, in px; a floating window is drawn wider for it. */
export const LOG_BESIDE_GOOD_PX = 500;
/** The least the palettes beside the log are drawn at, in px: a box to write in is under them. */
export const PALETTE_BESIDE_LEAST_PX = 280;
/** How wide the edge drawn between the log and the palettes is, in px. */
export const PALETTE_EDGE_PX = 8;
/** The least height of a window that has the box open under the palettes beside the log, in px. */
export const BOX_BESIDE_LEAST_PX = 340;
/** The same where a finger presses them, whose lines stand higher: with less, four of them would be left in sight. */
export const BOX_BESIDE_LEAST_TOUCH_PX = 480;
/** The most of the height the palettes stacked under the log take from it, as a share. */
export const PALETTE_STACKED_MOST = 0.58;

/** Where a chat window of this size has its palettes; one not measured yet, wherever a wide one has them. */
export function palettePlaceOf(room: ChatWindowRoom): PalettePlace {
  if (room.docked === 'band' && room.width >= BAND_PARTED_LEAST_PX) return 'own';
  if (room.docked) return 'under';
  const least = LOG_BESIDE_LEAST_PX + PALETTE_EDGE_PX + PALETTE_BESIDE_LEAST_PX;
  if (room.width > 0) return room.width < least ? 'stacked' : 'beside';
  return room.compact ? 'stacked' : 'beside';
}

/** How wide the palettes stand beside the log: as wide as asked, as far as the log keeps what is its own. */
export function paletteWidthBeside(asked: number, room: number): number {
  return Math.max(PALETTE_BESIDE_LEAST_PX, Math.min(asked, room - PALETTE_EDGE_PX - LOG_BESIDE_KEPT_PX));
}
