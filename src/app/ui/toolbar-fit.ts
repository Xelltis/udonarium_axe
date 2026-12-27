import { BUTTON_NAME_MARK } from '@axe/ui/components/icon-button/icon-button.component';

/** What a toolbar puts, with a name of its own, on each cell of its row that may be put away where the row is full. */
export const BAR_CELL_MARK = 'data-bar-cell';

/** What a toolbar puts on the button that opens the cells put away, drawn only while there are any. */
export const BAR_MORE_MARK = 'data-bar-more';

/** What is written on a name the row has no room for: it is as good as not there, but the marks beside it keep their line. */
export const NAME_LEFT_OUT = 'data-left-out';

/** How far past its room, in px, a row may be measured before it counts as past it: a width is seldom a whole number. */
const SLACK_PX = 0.5;

/** The parts of a toolbar a row is fitted by. */
function partsOf(bar: HTMLElement) {
  return {
    names: [...bar.querySelectorAll<HTMLElement>(`[${BUTTON_NAME_MARK}]`)],
    cells: [...bar.querySelectorAll<HTMLElement>(`[${BAR_CELL_MARK}]`)],
    more: bar.querySelector<HTMLElement>(`[${BAR_MORE_MARK}]`),
  };
}

/** Draws everything a toolbar holds, with nothing left out or put away: as in a column, which has room for all of it. */
export function showWholeToolbar(bar: HTMLElement): void {
  const { names, cells, more } = partsOf(bar);
  for (const name of names) name.removeAttribute(NAME_LEFT_OUT);
  for (const cell of cells) cell.style.display = '';
  if (more) more.style.display = 'none';
}

/**
 * Has a toolbar's one row fit within `room` px, whatever it holds.
 *
 * A toolbar that names its tools first leaves names out, from the end, as the tools reached for most
 * are put at the front. A row still too wide then puts cells away, from the end as well, behind the
 * button that opens them (`BAR_MORE_MARK`), which lists them by name; a cell without `BAR_CELL_MARK` is
 * never put away. Nothing wraps, so the row is as high on every lineup and what stands under it is not
 * covered on some of them.
 *
 * It is measured laid out on one line as wide as it wants to be, stood at the left edge of the window,
 * and put back after: a bar fixed further in has that much less room to be laid out in. It starts from
 * everything each time, so what it answers does not depend on what was left out the time before.
 */
export function fitToolbarRow(bar: HTMLElement, room: number): void {
  showWholeToolbar(bar);
  const { names, cells, more } = partsOf(bar);

  const { flexWrap, maxWidth, minWidth, width, left } = bar.style;
  Object.assign(bar.style, {
    flexWrap: 'nowrap',
    maxWidth: 'none',
    minWidth: '0px',
    width: 'max-content',
    left: '0px',
  });
  const isOver = () => bar.getBoundingClientRect().width > room + SLACK_PX;
  for (let at = names.length - 1; at >= 0 && isOver(); at--) names[at].setAttribute(NAME_LEFT_OUT, '');
  if (more && isOver()) {
    more.style.display = '';
    for (let at = cells.length - 1; at >= 0 && isOver(); at--) cells[at].style.display = 'none';
  }
  Object.assign(bar.style, { flexWrap, maxWidth, minWidth, width, left });
}

/** Whether a toolbar's row has left a name out or put a cell away, so that it would be wider with more room. */
export function wantsMoreRoom(bar: HTMLElement): boolean {
  return cellsPutAway(bar).length > 0 || bar.querySelector(`[${NAME_LEFT_OUT}]`) !== null;
}

/** The names of the cells a toolbar's row has put away now, in the order they stand in. */
export function cellsPutAway(bar: HTMLElement): string[] {
  return partsOf(bar)
    .cells.filter((cell) => cell.style.display === 'none')
    .map((cell) => cell.getAttribute(BAR_CELL_MARK) ?? '');
}
