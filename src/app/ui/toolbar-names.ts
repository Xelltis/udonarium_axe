import { BUTTON_NAME_MARK } from '@axe/ui/components/icon-button/icon-button.component';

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
 * the answer does not depend on which names were hidden the time before. That says how many names
 * to hide; the bar as it is then drawn has the last word, and gives up one more name for as long as
 * it still stands taller than one row, so a width that comes out a fraction of a pixel short in the
 * sum does not leave it wrapped.
 *
 * All of it is read with the bar stood at the left edge of the window and put back after: a bar
 * fixed further in has that much less room to be laid out in and wraps there before it has to, and
 * would be taken for too wide whatever was hidden.
 */
export function fitToolbarNames(bar: HTMLElement, room: number): void {
  const names = Array.from(bar.querySelectorAll<HTMLElement>(`[${BUTTON_NAME_MARK}]`));
  if (names.length === 0) return;
  for (const name of names) name.hidden = false;

  const kept = { wrap: bar.style.flexWrap, most: bar.style.maxWidth, width: bar.style.width, left: bar.style.left };
  bar.style.left = '0px';
  bar.style.flexWrap = 'nowrap';
  bar.style.maxWidth = 'none';
  bar.style.width = 'max-content';
  const whole = bar.getBoundingClientRect().width;
  const oneRow = bar.offsetHeight;
  const gap = Number.parseFloat(getComputedStyle(names[0].parentElement ?? bar).columnGap) || 0;
  const widths = names.map((name) => name.getBoundingClientRect().width + gap);
  bar.style.flexWrap = kept.wrap;
  bar.style.maxWidth = kept.most;
  bar.style.width = kept.width;

  let hidden = namesToHide(widths, whole - room);
  for (const name of names.slice(names.length - hidden)) name.hidden = true;
  while (hidden < names.length && bar.offsetHeight > oneRow) {
    hidden += 1;
    names[names.length - hidden].hidden = true;
  }
  bar.style.left = kept.left;
}
