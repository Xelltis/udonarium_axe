/**
 * Scrolls a box just far enough for something in it to be in sight there. `scrollIntoView` scrolls whatever stands
 * round the box as well, which moves the whole page where the box is partly off the screen.
 */
export function scrollWithin(box: HTMLElement, element: Element): void {
  const seen = box.getBoundingClientRect();
  const { left, right, top, bottom } = element.getBoundingClientRect();
  const across = shift(left, right, seen.left, seen.left + box.clientWidth);
  const down = shift(top, bottom, seen.top, seen.top + box.clientHeight);
  if (across !== 0) box.scrollLeft += across;
  if (down !== 0) box.scrollTop += down;
}

/** How far a stretch is to move to lie between two ends, its start first where it is longer than they are apart. */
function shift(from: number, to: number, first: number, last: number): number {
  if (from < first) return from - first;
  return to > last ? Math.min(to - last, from - first) : 0;
}
