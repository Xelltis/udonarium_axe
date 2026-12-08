/** A page standing for that of a window of its own, and the call that ends the stand-in. */
export interface OtherWindowPage {
  readonly page: Document;
  /** Has this window's kinds of node answer as before. Called after every test that made a page. */
  readonly restore: () => void;
}

/**
 * A page of a window of its own, as a panel taken out into one is drawn in, for a test.
 *
 * In a browser every window has its own kinds of node: a node of another window's page is no instance
 * of this window's `Node`, `Element` or `HTMLInputElement`, though it holds and does all the same. happy-dom
 * gives every window it makes the one set of kinds, and loads no page into a frame, so nothing there
 * answers as a browser does. Until `restore` is called, this window's kinds of node answer no for every
 * node of the page handed back, the page itself included; the nodes are real ones of that page.
 */
export function otherWindowPage(): OtherWindowPage {
  const page = document.implementation.createHTMLDocument('a window of its own');
  const held = Object.getOwnPropertyDescriptor(Node, Symbol.hasInstance);
  const asked = Function.prototype[Symbol.hasInstance];
  Object.defineProperty(Node, Symbol.hasInstance, {
    configurable: true,
    value(this: unknown, value: unknown): boolean {
      return !isOf(page, value) && asked.call(this, value);
    },
  });
  return {
    page,
    restore: () => {
      if (held) Object.defineProperty(Node, Symbol.hasInstance, held);
      else Reflect.deleteProperty(Node, Symbol.hasInstance);
    },
  };
}

function isOf(page: Document, value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false;
  return value === page || (value as { ownerDocument?: unknown }).ownerDocument === page;
}
