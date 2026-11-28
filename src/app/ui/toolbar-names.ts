/** The mark a button puts on the name it writes beside its icon, which a toolbar finds its names by. */
export const BUTTON_NAME_MARK = 'data-button-name';

/**
 * How many names, counted from the end, a row gives up to come within its room.
 *
 * `widths` is the width each name adds to the row, first to last, and `over` how far the row with
 * every name written runs past its room. The names at the front are kept, since that is where the
 * tools reached for most are put, and the count stops at the first one that brings the row in. A
 * row still too wide with no name left gives up all of them.
 */
export function namesToHide(widths: readonly number[], over: number): number {
  let left = over;
  let hidden = 0;
  while (left > 0 && hidden < widths.length) {
    hidden += 1;
    left -= widths[widths.length - hidden];
  }
  return hidden;
}

/**
 * Writes as many of a toolbar's names as fit on one row of `room` px, from the front.
 *
 * A toolbar that names its tools stays one row however many it holds: the tools past the room are
 * drawn as their icon alone, as every tool is on the toolbar that names none, and each still says
 * what it is to the pointer held over it. Nothing is taken off the bar and nothing is moved into a
 * menu.
 *
 * The row is measured with every name written, laid out on one line as wide as it wants to be, so
 * the answer does not depend on which names were hidden the time before.
 */
export function fitToolbarNames(bar: HTMLElement, room: number): void {
  const names = Array.from(bar.querySelectorAll<HTMLElement>(`[${BUTTON_NAME_MARK}]`));
  if (names.length === 0) return;
  for (const name of names) name.hidden = false;

  const kept = { wrap: bar.style.flexWrap, most: bar.style.maxWidth, width: bar.style.width };
  bar.style.flexWrap = 'nowrap';
  bar.style.maxWidth = 'none';
  bar.style.width = 'max-content';
  const whole = bar.offsetWidth;
  const gap = Number.parseFloat(getComputedStyle(names[0].parentElement ?? bar).columnGap) || 0;
  const widths = names.map((name) => name.offsetWidth + gap);
  bar.style.flexWrap = kept.wrap;
  bar.style.maxWidth = kept.most;
  bar.style.width = kept.width;

  const hidden = namesToHide(widths, whole - room);
  for (const name of names.slice(names.length - hidden)) name.hidden = true;
}
