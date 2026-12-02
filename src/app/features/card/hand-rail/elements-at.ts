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

/**
 * The page an event of the pointer came from: that of the element it was heard on, which is a window's
 * own where a list of the hands was moved out into one, and this window's otherwise. The element is
 * read by what it holds rather than asked whether it is an `Element`: one made by another window's
 * page is that window's kind of element, which this window does not take for one of its own.
 */
export function pageOf(event: Event): Document {
  return (event.currentTarget as Partial<Node> | null)?.ownerDocument ?? document;
}
