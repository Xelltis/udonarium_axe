import { afterNextRender, DestroyRef, Directive, ElementRef, inject } from '@angular/core';
import { balancedColumns } from '@axe/domain/ui/balanced-columns';

/** The CSS custom property the column count is written to. */
export const BALANCED_COLUMNS_PROPERTY = '--balanced-columns';

/**
 * Lays a row of equal cells, as a strip of tabs, in as few rows as their widest label allows, and those
 * rows as even as the count of cells lets them be (see {@link balancedColumns}), so that a cell left
 * over never stands alone in a row of its own drawn as wide as the row.
 *
 * Every child of the element is a cell, and each cell holds its label in its first child, which is
 * drawn `inline-block` and kept on one line: the cell is as narrow as that label and the cell's own
 * padding and border allow. The count is written to the element as the custom property
 * `--balanced-columns`, which its grid reads, as in
 * `grid-cols-[repeat(var(--balanced-columns,1),minmax(0,1fr))]`; a layout that stands the cells
 * otherwise leaves it unread.
 *
 * The count is first written before the element is drawn, and again in the frame after the element or
 * a label changes its width, as when the panel is made wider or the language changes. It waits for
 * that frame because the new count changes the element's height, which a count written while the
 * sizes are being reported would have the browser report again in the same frame, as a loop.
 */
@Directive({ selector: '[appBalancedGrid]' })
export class BalancedGridDirective {
  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      lay(element);
      if (typeof ResizeObserver !== 'function') return;

      let frame = 0;
      const sizes = new ResizeObserver(() => {
        if (frame) return;
        frame = requestAnimationFrame(() => {
          frame = 0;
          lay(element);
        });
      });
      const watch = () => {
        sizes.disconnect();
        sizes.observe(element);
        for (const cell of Array.from(element.children)) {
          if (cell.firstElementChild) sizes.observe(cell.firstElementChild);
        }
      };
      const cellsChanged = new MutationObserver(watch);
      cellsChanged.observe(element, { childList: true });
      watch();

      destroyRef.onDestroy(() => {
        cancelAnimationFrame(frame);
        cellsChanged.disconnect();
        sizes.disconnect();
      });
    });
  }
}

function lay(element: HTMLElement): void {
  const cells = Array.from(element.children) as HTMLElement[];
  const style = getComputedStyle(element);
  const width = element.clientWidth - pixels(style.paddingLeft) - pixels(style.paddingRight);
  const cell = Math.max(0, ...cells.map(cellWidth));
  const columns = String(balancedColumns(cells.length, width, cell, pixels(style.columnGap)));
  if (element.style.getPropertyValue(BALANCED_COLUMNS_PROPERTY) !== columns) {
    element.style.setProperty(BALANCED_COLUMNS_PROPERTY, columns);
  }
}

/**
 * How wide a cell must be to hold its label on one line: the label's own width, read untransformed so
 * that a panel still scaling as it opens reads as it will stand, a pixel for the width rounded to a
 * whole one, and the cell's padding and border.
 */
function cellWidth(cell: HTMLElement): number {
  const label = cell.firstElementChild as HTMLElement | null;
  if (!label) return 0;
  const style = getComputedStyle(cell);
  const sides = pixels(style.paddingLeft) + pixels(style.paddingRight);
  const borders = pixels(style.borderLeftWidth) + pixels(style.borderRightWidth);
  return label.offsetWidth + 1 + sides + borders;
}

function pixels(value: string): number {
  return parseFloat(value) || 0;
}
