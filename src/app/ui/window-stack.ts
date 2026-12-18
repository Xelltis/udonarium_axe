/** Marks an element whose place in the stack was chosen for it, which bringing others forward leaves alone. */
export const Z_LAYER_ATTRIBUTE = 'data-z-layer';

/**
 * Marks what is stacked with the panels floating over the table: the frames of the panels, and the
 * tools drawn among them, the toolbars, the widgets and the mini player. Each is drawn in front of
 * the others as it is pressed or opened, so whatever was last pressed or opened stands at the
 * front; an element carrying `DraggableDirective` is numbered in the stack once it wears the mark.
 * The menu column stays over all of them, as the bands of a move and a panel filling the screen do.
 */
export const WINDOW_STACK_ATTRIBUTE = 'data-window-stack';

/** What picks out the panels and the tools stacked with them (see `WINDOW_STACK_ATTRIBUTE`), as a stack to number. */
export const WINDOW_STACK_SELECTOR = `[${WINDOW_STACK_ATTRIBUTE}]`;

/**
 * The elements of a stack in a page, back to front, leaving out anything on a layer of its own: by
 * their numbers, one not numbered yet at the back, and those of one number as the page draws them,
 * in the order they stand in it. None where there is no stack.
 */
export function stackOrderOf(document: Document, selector: string): HTMLElement[] {
  if (selector.length < 1) return [];
  return [...document.querySelectorAll<HTMLElement>(selector)]
    .filter((element) => !element.hasAttribute(Z_LAYER_ATTRIBUTE))
    .map((element, index) => ({ element, index, z: parseInt(element.style.zIndex) || 0 }))
    .sort((a, b) => a.z - b.z || a.index - b.index)
    .map(({ element }) => element);
}
