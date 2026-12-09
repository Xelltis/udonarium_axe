import {
  documentOf,
  elementsAt,
  followViewSize,
  isDomNode,
  isElementNode,
  isHtmlElement,
  isHtmlTag,
  isMouseEvent,
  isPointerEvent,
  isShiftHeld,
  isSvgElement,
  putCaretAtEnd,
  viewSizeOf,
} from '@axe/core/util/dom-node';
import { type OtherWindowPage, otherWindowPage } from '@axe/testing/other-window-page';

describe('telling what a value from the page is', () => {
  let other: OtherWindowPage;

  beforeEach(() => {
    other = otherWindowPage();
  });

  afterEach(() => {
    other.restore();
  });

  it('works on a page this window’s kinds of node refuse, as a browser’s refuse another window’s', () => {
    const field = other.page.createElement('input');

    expect(field instanceof Node).toBe(false);
    expect(field instanceof Element).toBe(false);
    expect(field instanceof HTMLInputElement).toBe(false);
    expect(other.page instanceof Document).toBe(false);
    expect(document.createElement('input') instanceof HTMLInputElement).toBe(true);
  });

  it('takes an element of this window and of another alike for an element', () => {
    for (const page of [document, other.page]) {
      const box = page.createElement('div');

      expect(isDomNode(box)).toBe(true);
      expect(isElementNode(box)).toBe(true);
      expect(isHtmlElement(box)).toBe(true);
    }
  });

  it('names an HTML element of another window by its tag, as its own window names it by its kind', () => {
    expect(isHtmlTag(other.page.createElement('input'), 'input')).toBe(true);
    expect(isHtmlTag(other.page.createElement('select'), 'select')).toBe(true);
    expect(isHtmlTag(other.page.createElement('textarea'), 'input')).toBe(false);
  });

  it('takes an SVG element for an element and not for an HTML one, and a run of text for a node alone', () => {
    const drawing = other.page.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const words = other.page.createTextNode('words');

    expect(isElementNode(drawing)).toBe(true);
    expect(isHtmlElement(drawing)).toBe(false);
    expect(isSvgElement(drawing)).toBe(true);
    expect(isSvgElement(other.page.createElement('div'))).toBe(false);
    expect(isDomNode(words)).toBe(true);
    expect(isElementNode(words)).toBe(false);
  });

  it('takes nothing that is no node for one, whatever it holds', () => {
    for (const value of [null, undefined, 1, 'div', {}, { nodeType: 1 }, window]) {
      expect(isDomNode(value)).toBe(false);
      expect(isElementNode(value)).toBe(false);
    }
  });
});

describe('telling what an event is', () => {
  it('takes a mouse event and a pointer event for the pointer’s, whichever window made them', () => {
    const fromElsewhere = { clientX: 3, clientY: 4, button: 0, pointerType: 'mouse' };

    expect(isMouseEvent(new MouseEvent('click', { clientX: 3 }))).toBe(true);
    expect(isMouseEvent(fromElsewhere)).toBe(true);
    expect(isPointerEvent(fromElsewhere)).toBe(true);
    expect(isPointerEvent(new MouseEvent('click'))).toBe(false);
  });

  it('takes an event that carries no place for none of the pointer’s', () => {
    for (const value of [new KeyboardEvent('keydown'), new Event('wheel'), null, { clientX: 1 }]) {
      expect(isMouseEvent(value)).toBe(false);
      expect(isPointerEvent(value)).toBe(false);
    }
  });

  it('tells Shift held through a press by the pointer or by a key, and none held through anything else', () => {
    expect(isShiftHeld(new MouseEvent('click', { shiftKey: true }))).toBe(true);
    expect(isShiftHeld(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true }))).toBe(true);
    expect(isShiftHeld(new MouseEvent('click'))).toBe(false);
    expect(isShiftHeld(new Event('input'))).toBe(false);
    expect(isShiftHeld(undefined)).toBe(false);
  });
});

describe('the document a node belongs to', () => {
  let other: OtherWindowPage;

  beforeEach(() => {
    other = otherWindowPage();
  });

  afterEach(() => {
    other.restore();
  });

  it('is the page an element of another window was drawn in, and the page itself for a page', () => {
    const box = other.page.createElement('div');
    other.page.body.appendChild(box);

    expect(documentOf(box)).toBe(other.page);
    expect(documentOf(other.page)).toBe(other.page);
  });

  it('is the page an event was heard on in', () => {
    const box = other.page.createElement('div');
    other.page.body.appendChild(box);
    let heard: Document | null = null;
    box.addEventListener('pointermove', (event) => (heard = documentOf(event.currentTarget)));

    box.dispatchEvent(new PointerEvent('pointermove'));

    expect(heard).toBe(other.page);
  });

  it('is the document of a window, and this window’s for nothing', () => {
    expect(documentOf({ document: other.page } as unknown as EventTarget)).toBe(other.page);
    expect(documentOf(window)).toBe(document);
    expect(documentOf(null)).toBe(document);
    expect(documentOf(undefined)).toBe(document);
  });
});

describe('the size of the window a node stands in', () => {
  it('is that of the window the node’s page is shown in, and this window’s where the page is shown nowhere', () => {
    const page = document.implementation.createHTMLDocument('a window of its own');
    const box = page.createElement('div');

    expect(viewSizeOf(box)).toEqual({ width: window.innerWidth, height: window.innerHeight });
    vi.spyOn(page, 'defaultView', 'get').mockReturnValue({ innerWidth: 480, innerHeight: 360 } as Window &
      typeof globalThis);
    expect(viewSizeOf(box)).toEqual({ width: 480, height: 360 });
    expect(viewSizeOf(null)).toEqual({ width: window.innerWidth, height: window.innerHeight });
    vi.restoreAllMocks();
  });
});

describe('following the size of the window a node stands in', () => {
  afterEach(() => vi.restoreAllMocks());

  it('tells it at once and on each resize of that window, never of this one, until stopped', () => {
    const page = document.implementation.createHTMLDocument('a window of its own');
    const view = Object.assign(new EventTarget(), { innerWidth: 480, innerHeight: 360 });
    vi.spyOn(page, 'defaultView', 'get').mockReturnValue(view as unknown as Window & typeof globalThis);
    const told: { width: number; height: number }[] = [];

    const stop = followViewSize(page.createElement('div'), (size) => told.push(size));
    window.dispatchEvent(new Event('resize'));
    view.innerWidth = 320;
    view.dispatchEvent(new Event('resize'));
    stop();
    view.innerWidth = 200;
    view.dispatchEvent(new Event('resize'));

    expect(told).toEqual([
      { width: 480, height: 360 },
      { width: 320, height: 360 },
    ]);
  });
});

describe('the elements under a point', () => {
  it('are looked for in the page given, a window of its own, rather than this window’s', () => {
    const own = document.implementation.createHTMLDocument('popped out');
    const found = own.createElement('section');
    own.body.appendChild(found);
    Object.defineProperty(own, 'elementsFromPoint', { configurable: true, value: () => [found] });

    expect(elementsAt(10, 20, own)).toEqual([found]);
  });

  it('are the topmost alone where the page cannot answer for all of them', () => {
    const own = document.implementation.createHTMLDocument('popped out');
    const found = own.createElement('section');
    Object.defineProperty(own, 'elementsFromPoint', { configurable: true, value: undefined });
    Object.defineProperty(own, 'elementFromPoint', { configurable: true, value: () => found });

    expect(elementsAt(10, 20, own)).toEqual([found]);
  });
});

describe('putting the caret at the end of an element', () => {
  it('places it by the selection of the page the element stands in', () => {
    const own = document.implementation.createHTMLDocument('popped out');
    const box = own.createElement('div');
    box.textContent = 'words typed';
    own.body.appendChild(box);
    const selection = { removeAllRanges: vi.fn(), addRange: vi.fn() };
    Object.defineProperty(own, 'getSelection', { configurable: true, value: () => selection });
    const mine = vi.spyOn(document, 'getSelection');

    putCaretAtEnd(box);

    const range = selection.addRange.mock.calls[0][0] as Range;
    expect(range.collapsed).toBe(true);
    expect(range.startContainer).toBe(box);
    expect(range.startOffset).toBe(box.childNodes.length);
    expect(mine).not.toHaveBeenCalled();
    mine.mockRestore();
  });
});
