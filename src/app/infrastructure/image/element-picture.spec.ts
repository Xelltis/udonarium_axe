import { markupOfElement, pictureOfMarkup } from '@axe/infrastructure/image/element-picture';

describe('writing an element of the page out to be pictured', () => {
  let element: HTMLElement;

  beforeEach(() => {
    element = document.createElement('div');
    element.innerHTML = '<i class="material-icons">lightbulb</i>';
    document.body.appendChild(element);
  });

  afterEach(() => {
    element.remove();
    delete (document as { fonts?: unknown }).fonts;
    vi.restoreAllMocks();
  });

  it('reads how the element is laid out only once the fonts the page is loading have come', async () => {
    let settle!: () => void;
    const ready = new Promise<void>((resolve) => (settle = resolve));
    Object.defineProperty(document, 'fonts', { configurable: true, value: { status: 'loading', ready } });
    const read = vi.spyOn(window, 'getComputedStyle');

    const taking = markupOfElement(element, { left: 0, top: 0, width: 36, height: 36 });
    await Promise.resolve();
    await Promise.resolve();
    expect(read).not.toHaveBeenCalled();

    settle();
    await taking;
    expect(read).toHaveBeenCalledWith(element);
  });

  it('has every image in the picture read before it is drawn, none left to load later', async () => {
    element.innerHTML = '<img src="data:image/png;base64,AAAA" loading="lazy" alt="" /><p>words</p>';

    const drawn = await markupOf(element);

    const image = /<img [^>]*>/.exec(drawn)?.[0] ?? '';
    expect(image).toContain('decoding="sync"');
    expect(image).not.toContain('loading=');
  });

  describe('the pictures the element shows', () => {
    let fetched: string[];

    beforeEach(() => {
      fetched = [];
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
        fetched.push(String(input));
        return { blob: async () => new Blob(['GIF89a'], { type: 'image/gif' }) } as Response;
      });
    });

    it('carries a picture that comes with the app in the copy as data, as it does one held as a blob', async () => {
      element.innerHTML = '<img src="assets/images/trump/c01.gif" alt="" />';

      const drawn = await markupOf(element);

      const image = /<img [^>]*>/.exec(drawn)?.[0] ?? '';
      expect(image).toContain('src="data:image/gif;base64,');
      expect(image).not.toContain('assets/images');
      expect(fetched).toEqual([new URL('assets/images/trump/c01.gif', location.href).href]);
    });

    it('carries a background picture at a url of its own in the copy as data', async () => {
      element.innerHTML = '<div style="background-image: url(&quot;assets/images/board.gif&quot;)"></div>';

      const drawn = await markupOf(element);

      expect(drawn).toMatch(/background-image: url\((&quot;)?data:image\/gif;base64,/);
      expect(drawn).not.toContain('assets/images');
    });

    it('fetches nothing for a picture already held as data', async () => {
      element.innerHTML = '<img src="data:image/png;base64,AAAA" alt="" />';

      const drawn = await markupOf(element);

      expect(fetched).toEqual([]);
      expect(drawn).toContain('src="data:image/png;base64,AAAA"');
    });
  });

  it('lays the copy out at the size of the region, to be drawn finer only onto the canvas', async () => {
    const drawn = await markupOfElement(element, { left: 0, top: 0, width: 36, height: 24 });

    const svg = /<svg [^>]*>/.exec(drawn?.markup ?? '')?.[0] ?? '';
    expect(svg).toContain('width="36"');
    expect(svg).toContain('height="24"');
    expect(svg).not.toContain('viewBox');
    expect(drawn).toMatchObject({ width: 36, height: 24 });
  });

  it('writes out nothing for a region of no size', async () => {
    expect(await markupOfElement(element, { left: 0, top: 0, width: 0, height: 24 })).toBeNull();
  });

  it('writes the same element out the same way each time, so pictures of one look can be shared', async () => {
    const first = await markupOf(element);

    expect(await markupOf(element)).toBe(first);
  });

  it('draws no picture from markup that cannot be drawn', async () => {
    vi.spyOn(HTMLImageElement.prototype, 'decode').mockRejectedValue(new Error('not drawn here'));

    expect(await pictureOfMarkup({ markup: '<svg></svg>', width: 36, height: 36 })).toBeNull();
  });

  it('reads it at once where no font is loading', async () => {
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { status: 'loaded', ready: new Promise<void>(() => undefined) },
    });
    const read = vi.spyOn(window, 'getComputedStyle');

    await markupOf(element);

    expect(read).toHaveBeenCalledWith(element);
  });
});

/** The markup an element is pictured from, of a region the size of an icon. */
async function markupOf(element: HTMLElement): Promise<string> {
  return (await markupOfElement(element, { left: 0, top: 0, width: 36, height: 36 }))?.markup ?? '';
}
