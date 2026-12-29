import { clamp } from '@axe/core/util/clamp';

/**
 * How what a strip shows is laid out: down a column as high as the strip, and on to the next at its right,
 * scrolled across, so that no column has its foot out of sight while the next is read.
 */
export const PALETTE_FLOW_CLASS =
  'gap-0 overflow-x-auto overflow-y-hidden py-0.5 [column-fill:auto] [column-rule:1px_solid_var(--color-ui-border-panel)]';

/** The least a column of a strip is drawn at, in px: some fifteen letters of a name with its command after it. */
const COLUMN_LEAST_PX = 220;

/** How the lines of a strip are drawn, for its columns to be as wide as they need. */
export interface PaletteLineRoom {
  /** How high a line stands, in px. */
  readonly line: number;
  /** How many rows a line takes on the whole, one long enough to go on to a second counted in. */
  readonly rows: number;
  /** The widest a column is drawn, in px, for a palette of a few lines: a line is still read across at a glance. */
  readonly most: number;
}

const NAMED_ROOM: PaletteLineRoom = { line: 24, rows: 1.3, most: 300 };
/** How high a line stands listed close together, in px, with words of the usual size. */
const DENSE_LINE_PX = 19;
/** How high the words of a line stand named first, in px, with those of the usual size, and the room over and under them. */
const NAMED_WORDS_PX = 19.5;
const NAMED_ROOM_ROUND_PX = 4;

/**
 * The room lines need by how the reader has them listed, with words so many times the usual size; on one row
 * each, a wide column shows more of them. `rowShare` is how high the rows stand of what they usually do, for
 * words of the reader's own smaller than usual, which bring them closer together.
 */
export function paletteLineRoom(
  look: { readonly dense: boolean; readonly wraps: boolean },
  words = 1,
  rowShare = 1
): PaletteLineRoom {
  const { rows, most } = NAMED_ROOM;
  const line = look.dense
    ? DENSE_LINE_PX * Math.max(rowShare, words)
    : Math.max(NAMED_ROOM.line * rowShare, NAMED_WORDS_PX * words + NAMED_ROOM_ROUND_PX);
  return { line, rows: look.wraps ? rows : 1, most: look.wraps ? most : 640 };
}

/**
 * How wide the columns of a strip are drawn, in px: wider for a few lines than for many, as far as all of them fit it.
 * `strip` is measured with the bar it is scrolled by, which comes and goes with the columns: sized by what the bar
 * leaves, they would bring it and send it away again by turns.
 */
export function paletteColumnPx(
  lines: number,
  strip: { readonly width: number; readonly height: number },
  room = NAMED_ROOM
): number {
  const down = Math.max(1, Math.floor(strip.height / room.line));
  const across = Math.max(1, Math.ceil((lines * room.rows) / down));
  // A strip measured in whole pixels may be up to one narrower, and columns a hair too wide lose the last of them.
  return Math.floor(clamp((strip.width - 1) / across, COLUMN_LEAST_PX, room.most));
}

/** Has a wheel turned up or down over a strip go across it; one turned sideways goes across by itself. */
export function scrollAcrossByWheel(strip: HTMLElement, event: WheelEvent): void {
  if (event.deltaY === 0 || event.deltaX !== 0 || event.ctrlKey || strip.scrollWidth <= strip.clientWidth) return;
  event.preventDefault();
  const line = event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? 1 : 40;
  strip.scrollLeft += event.deltaY * line;
}
