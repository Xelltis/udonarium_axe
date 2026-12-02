import { pageOf } from '@axe/features/card/hand-rail/elements-at';

describe('pageOf', () => {
  it('reads the page off the element an event was heard on', () => {
    const page = document.implementation.createHTMLDocument('hands');
    const element = page.createElement('div');
    page.body.appendChild(element);
    let heard: Document | null = null;
    element.addEventListener('pointermove', (event) => (heard = pageOf(event)));

    element.dispatchEvent(new PointerEvent('pointermove'));

    expect(heard).toBe(page);
  });

  it('reads it off an element of another window’s kind as well, which this window does not take for one of its own', () => {
    const page = document.implementation.createHTMLDocument('hands');
    const foreign = { ownerDocument: page };

    expect(foreign instanceof Element).toBe(false);
    expect(pageOf({ currentTarget: foreign } as unknown as Event)).toBe(page);
  });

  it('answers this window’s page for an event heard on nothing', () => {
    expect(pageOf({ currentTarget: null } as unknown as Event)).toBe(document);
  });
});
