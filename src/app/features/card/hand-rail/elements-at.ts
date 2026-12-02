/**
 * Every element under a point of a page, topmost first, used to tell where a card was let go of. The
 * page is the one given, this window's unless another is: a list of the hands moved out into a window
 * of its own is looked through in that window's page, where the pointer that carries the card is.
 *
 * Where `elementsFromPoint` is unavailable only the topmost element is returned.
 */
export function elementsAt(x: number, y: number, page: Document = document): Element[] {
  if (typeof page.elementsFromPoint !== 'function') {
    const single = page.elementFromPoint(x, y);
    return single ? [single] : [];
  }
  return page.elementsFromPoint(x, y);
}
