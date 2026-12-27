/**
 * How what a strip shows is laid out: down a column as high as the strip, and on to the next at its right,
 * scrolled across, so that no column has its foot out of sight while the next is read.
 */
export const PALETTE_FLOW_CLASS =
  'columns-[220px] gap-0 overflow-x-auto overflow-y-hidden py-0.5 [column-fill:auto] [column-rule:1px_solid_var(--color-ui-border-panel)]';

/** Has a wheel turned up or down over a strip go across it; one turned sideways goes across by itself. */
export function scrollAcrossByWheel(strip: HTMLElement, event: WheelEvent): void {
  if (event.deltaY === 0 || event.deltaX !== 0 || event.ctrlKey || strip.scrollWidth <= strip.clientWidth) return;
  event.preventDefault();
  const line = event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? 1 : 40;
  strip.scrollLeft += event.deltaY * line;
}
