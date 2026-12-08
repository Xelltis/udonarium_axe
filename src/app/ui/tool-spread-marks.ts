/**
 * Marks a tool that stands where a hand put it: it is not moved out of the way of another. The
 * directives that place the tools write it, `TableToolSpread` reads it.
 */
export const PUT_BY_HAND_ATTRIBUTE = 'data-put-by-hand';

/** Marks the menu button, which the other tools keep out of the way of and which is never moved. */
export const TABLE_ANCHOR_ATTRIBUTE = 'data-table-anchor';

/** Marks a thing while a hand drags it: it is left out of the spreading until it is let go. */
export const DRAGGED_ATTRIBUTE = 'data-dragged';

/** How far down `TableToolSpread` has drawn an element from where it stands, in px. */
export function shiftOf(element: HTMLElement): number {
  const parts = element.style.translate.trim().split(/\s+/);
  const down = Number.parseFloat(parts[1] ?? '');
  return Number.isFinite(down) ? down : 0;
}

/** Marks an element as standing where a hand put it, or takes the mark off. */
export function markPutByHand(element: HTMLElement, byHand: boolean): void {
  if (byHand === element.hasAttribute(PUT_BY_HAND_ATTRIBUTE)) return;
  if (byHand) element.setAttribute(PUT_BY_HAND_ATTRIBUTE, '');
  else element.removeAttribute(PUT_BY_HAND_ATTRIBUTE);
}
