import { clamp } from '@axe/core/util/clamp';

/**
 * How what a strip shows is laid out: down a column as high as the strip, and on to the next at its right,
 * scrolled across, so that no column has its foot out of sight while the next is read.
 */
export const PALETTE_FLOW_CLASS =
  'gap-0 overflow-x-auto overflow-y-hidden py-0.5 [column-fill:auto] [column-rule:1px_solid_var(--color-ui-border-panel)]';

/** The least a column of a strip is drawn at, in px: some fifteen letters of a name with its command after it. */
const COLUMN_LEAST_PX = 220;
/** The most, for a palette of a few lines: a line is still read across at a glance. */
const COLUMN_MOST_PX = 300;
/** How high a line stands in a strip, in px. */
const LINE_PX = 24;
/** How many rows of a strip a line takes on the whole, one long enough to go on to a second counted in. */
const ROWS_TO_A_LINE = 1.3;

/**
 * How wide the columns of a strip are drawn, in px: wider for a few lines than for many, as far as all of them fit it.
 * `strip` is measured with the bar it is scrolled by, which comes and goes with the columns: sized by what the bar
 * leaves, they would bring it and send it away again by turns.
 */
export function paletteColumnPx(lines: number, strip: { readonly width: number; readonly height: number }): number {
  const down = Math.max(1, Math.floor(strip.height / LINE_PX));
  const across = Math.max(1, Math.ceil((lines * ROWS_TO_A_LINE) / down));
  // A strip measured in whole pixels may be up to one narrower, and columns a hair too wide lose the last of them.
  return Math.floor(clamp((strip.width - 1) / across, COLUMN_LEAST_PX, COLUMN_MOST_PX));
}

/** Has a wheel turned up or down over a strip go across it; one turned sideways goes across by itself. */
export function scrollAcrossByWheel(strip: HTMLElement, event: WheelEvent): void {
  if (event.deltaY === 0 || event.deltaX !== 0 || event.ctrlKey || strip.scrollWidth <= strip.clientWidth) return;
  event.preventDefault();
  const line = event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? 1 : 40;
  strip.scrollLeft += event.deltaY * line;
}
