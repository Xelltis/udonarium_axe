import { placesOf } from '@axe/domain/documents/document-search';

/** The highlight the words found on a page are lit with, which the stylesheet of the page colours. */
export const DOCUMENT_SEARCH_HIGHLIGHT = 'document-search';

type HighlightWindow = Window & typeof globalThis;

/**
 * Lights what is looked for in the words laid over a page, wherever it falls, though a document breaks it over
 * lines or sets it in pieces; nothing looked for puts every light out. A browser without highlights lights none.
 */
export function lightWords(laid: HTMLElement, looked: string): void {
  const view = laid.ownerDocument.defaultView as HighlightWindow | null;
  if (!view || typeof view.Highlight !== 'function' || !view.CSS?.highlights) return;
  const ranges = looked ? rangesOf(laid, looked) : [];
  if (ranges.length > 0) view.CSS.highlights.set(DOCUMENT_SEARCH_HIGHLIGHT, new view.Highlight(...ranges));
  else view.CSS.highlights.delete(DOCUMENT_SEARCH_HIGHLIGHT);
}

function rangesOf(laid: HTMLElement, looked: string): Range[] {
  const document = laid.ownerDocument;
  const walker = document.createTreeWalker(laid, NodeFilter.SHOW_TEXT);
  const pieces: { readonly node: Node; readonly from: number }[] = [];
  let words = '';
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    pieces.push({ node, from: words.length });
    words += node.textContent ?? '';
  }
  const ranges: Range[] = [];
  let at = 0;
  for (const [start, end] of placesOf(words, looked)) {
    while (at + 1 < pieces.length && pieces[at + 1].from <= start) at++;
    let last = at;
    while (last + 1 < pieces.length && pieces[last + 1].from < end) last++;
    const range = document.createRange();
    range.setStart(pieces[at].node, start - pieces[at].from);
    range.setEnd(pieces[last].node, end - pieces[last].from);
    ranges.push(range);
  }
  return ranges;
}
