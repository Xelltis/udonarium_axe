/**
 * Telling what a value from the page is, for a node of any window the app draws into.
 *
 * A panel taken out into a window of its own has its nodes made by that window's document, and every
 * node and event over there is of that window's kinds: asked whether it is an `Element`, meaning this
 * window's `Element`, each of them answers no. What a node holds is the same in every window, so these
 * read that instead: its `nodeType`, its namespace, its tag and the document it belongs to.
 */

const ELEMENT_NODE = 1;
const DOCUMENT_NODE = 9;
const HTML_NAMESPACE = 'http://www.w3.org/1999/xhtml';
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

/** Whether a value is a node of any window's page: an element, a run of text, a document. */
export function isDomNode(value: unknown): value is Node {
  if (typeof value !== 'object' || value === null) return false;
  const node = value as { nodeType?: unknown; nodeName?: unknown };
  return typeof node.nodeType === 'number' && typeof node.nodeName === 'string';
}

/** Whether a value is an element of any window's page, an HTML one or an SVG one alike. */
export function isElementNode(value: unknown): value is Element {
  return isDomNode(value) && value.nodeType === ELEMENT_NODE;
}

/** Whether a value is an HTML element of any window's page, what that window calls an `HTMLElement`. */
export function isHtmlElement(value: unknown): value is HTMLElement {
  return isElementNode(value) && value.namespaceURI === HTML_NAMESPACE;
}

/** Whether a value is an SVG element of any window's page, what that window calls an `SVGElement`. */
export function isSvgElement(value: unknown): value is SVGElement {
  return isElementNode(value) && value.namespaceURI === SVG_NAMESPACE;
}

/**
 * Whether a value is an HTML element of the tag given, of any window's page: `isHtmlTag(target, 'input')`
 * where its own window would ask whether it is an `HTMLInputElement`.
 */
export function isHtmlTag<K extends keyof HTMLElementTagNameMap>(
  value: unknown,
  tag: K
): value is HTMLElementTagNameMap[K] {
  return isHtmlElement(value) && value.localName === tag;
}

/**
 * The document a node, or what an event was heard on, belongs to: a document itself, the document of
 * a window, the one a node was drawn in, and this window's for anything else or nothing. A panel taken
 * out into a window of its own is looked through, listened to and has its focus read there, in that
 * window's document rather than this one's.
 */
export function documentOf(target: EventTarget | null | undefined): Document {
  if (isDomNode(target)) {
    return target.nodeType === DOCUMENT_NODE ? (target as Document) : (target.ownerDocument ?? document);
  }
  const shown = (target as { document?: unknown } | null | undefined)?.document;
  return isDomNode(shown) && shown.nodeType === DOCUMENT_NODE ? (shown as Document) : document;
}

/**
 * The size of the window a node stands in: a panel taken out into a window of its own is kept on that
 * window's screen, and fills that one, rather than this window's.
 */
export function viewSizeOf(node: Node | null | undefined): { width: number; height: number } {
  const view = documentOf(node).defaultView ?? window;
  return { width: view.innerWidth, height: view.innerHeight };
}

/**
 * Tells the size of the window a node stands in now, and again each time that window is resized,
 * until the stop it answers is called. The window is the one the node stands in when asked, so a
 * dialog in a panel taken out into a window of its own follows that window rather than this one.
 */
export function followViewSize(node: Node, onSize: (size: { width: number; height: number }) => void): () => void {
  const view = documentOf(node).defaultView ?? window;
  const tell = () => onSize(viewSizeOf(node));
  tell();
  view.addEventListener('resize', tell);
  return () => view.removeEventListener('resize', tell);
}

/**
 * Puts the caret after all an element holds, as the selection of the page the element stands in: the
 * selection of this window cannot take a place in another window's page, and leaves it where it was.
 */
export function putCaretAtEnd(element: Element): void {
  const page = documentOf(element);
  const range = page.createRange();
  range.selectNodeContents(element);
  range.collapse(false);
  const selection = page.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

/**
 * Every element under a point of a page, topmost first, in the document given: this window's unless
 * another is, as the page of a panel taken out into a window of its own is (see `documentOf`). Where
 * `elementsFromPoint` is unavailable only the topmost element is returned.
 */
export function elementsAt(x: number, y: number, page: Document = document): Element[] {
  if (typeof page.elementsFromPoint !== 'function') {
    const single = page.elementFromPoint(x, y);
    return single ? [single] : [];
  }
  return page.elementsFromPoint(x, y);
}

/**
 * Whether an event is one of the pointer's, a mouse event or a pointer event of any window, by the
 * place and the button it carries, where its own window would ask whether it is a `MouseEvent`.
 */
export function isMouseEvent(value: unknown): value is MouseEvent {
  if (typeof value !== 'object' || value === null) return false;
  const event = value as { clientX?: unknown; clientY?: unknown; button?: unknown };
  return typeof event.clientX === 'number' && typeof event.clientY === 'number' && typeof event.button === 'number';
}

/** Whether an event is a pointer event of any window: a mouse event that names the kind of pointer. */
export function isPointerEvent(value: unknown): value is PointerEvent {
  return isMouseEvent(value) && typeof (value as { pointerType?: unknown }).pointerType === 'string';
}

/**
 * Whether Shift was held through a press, by the pointer or by a key, of any window; no press, or
 * one that tells nothing of the keys held, holds none.
 */
export function isShiftHeld(event: Event | null | undefined): boolean {
  return (event as { shiftKey?: unknown } | null | undefined)?.shiftKey === true;
}
