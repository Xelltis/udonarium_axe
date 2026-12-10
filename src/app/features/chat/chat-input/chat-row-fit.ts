import { isHtmlElement } from '@axe/core/util/dom-node';

/** The gap kept between the parts of the row over a chat input's box (`gap-x-2`). */
const ROW_GAP_PX = 8;

/** What the widths read in whole pixels may come short by, summed. */
const ROUNDING_PX = 2;

/**
 * The width an element would take laid out on one line, all it holds side by side and nothing cut
 * short, measured without its being drawn so: its style is put back before the page is painted. It
 * is read as laid out, so that a panel growing into place as it opens does not shrink it.
 */
export function oneLineWidth(element: HTMLElement): number {
  const style = element.style;
  const kept = style.cssText;
  style.flex = 'none';
  style.width = 'max-content';
  style.maxWidth = 'none';
  style.flexWrap = 'nowrap';
  const width = element.offsetWidth;
  style.cssText = kept;
  return width;
}

/**
 * Whether the parts of the row over a chat input's box and the bar of buttons that edit the line
 * fit that row side by side, each as wide as it is on one line, wherever the bar stands now; null
 * while the row is laid out nowhere, as in a panel put out of sight, where nothing can be told.
 */
export function barFitsRow(row: HTMLElement, bar: HTMLElement): boolean | null {
  if (row.clientWidth === 0) return null;
  const parts = Array.from(row.children).filter(
    (child): child is HTMLElement => isHtmlElement(child) && child !== bar && !child.contains(bar)
  );
  const widths = [...parts, bar].map(oneLineWidth).filter((width) => width > 0);
  const need = widths.reduce((sum, width) => sum + width, 0) + ROW_GAP_PX * Math.max(0, widths.length - 1);
  return need <= row.clientWidth - ROUNDING_PX;
}
