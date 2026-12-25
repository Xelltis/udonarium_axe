import { DOCUMENT_SEARCH_HIGHLIGHT, lightWords } from '@axe/features/documents/document-search-light';

describe('lightWords', () => {
  class FakeHighlight {
    readonly ranges: Range[];
    constructor(...ranges: Range[]) {
      this.ranges = ranges;
    }
  }
  const registry = new Map<string, FakeHighlight>();
  const lit = () => (registry.get(DOCUMENT_SEARCH_HIGHLIGHT)?.ranges ?? []).map((range) => range.toString());

  function laid(...pieces: string[]): HTMLElement {
    const words = document.createElement('div');
    for (const piece of pieces) words.appendChild(document.createElement('span')).textContent = piece;
    return words;
  }

  beforeEach(() => {
    registry.clear();
    vi.stubGlobal('Highlight', FakeHighlight);
    vi.stubGlobal('CSS', { highlights: registry });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('lights only the words looked for, though the page sets them in pieces', () => {
    lightWords(laid('水門を開くには、合', '言', '葉が要る。', '合言葉は月'), '合言葉');

    expect(lit()).toEqual(['合言葉', '合言葉']);
  });

  it('puts the lights out once nothing is looked for, or nothing is found', () => {
    const words = laid('合言葉は月');
    lightWords(words, '月');
    expect(lit()).toEqual(['月']);

    lightWords(words, '扉');
    expect(registry.size).toBe(0);
    lightWords(words, '月');
    lightWords(words, '');
    expect(registry.size).toBe(0);
  });

  it('leaves a browser without highlights as it is', () => {
    vi.stubGlobal('CSS', {});

    expect(() => lightWords(laid('合言葉は月'), '月')).not.toThrow();
  });
});
