const KATAKANA_FIRST = 0x30a1;
const KATAKANA_LAST = 0x30f6;
const KANA_SHIFT = 0x60;

/**
 * A text as a search compares it, character for character: letters in lower case and katakana as
 * hiragana, so that neither the case nor the kind of kana typed matters. Every character stays where
 * it was, so a place found in the folded text is the same place in the text as written.
 */
export function foldLetters(text: string): string {
  let folded = '';
  for (const unit of text) {
    const code = unit.codePointAt(0) ?? 0;
    folded +=
      code >= KATAKANA_FIRST && code <= KATAKANA_LAST ? String.fromCodePoint(code - KANA_SHIFT) : unit.toLowerCase();
  }
  return folded;
}

/**
 * A text as a search compares it: full-width letters and half-width kana brought to their plain
 * forms, letters in lower case and katakana as hiragana.
 */
export function foldForSearch(text: string): string {
  return foldLetters(text.normalize('NFKC'));
}

/** The words a search asks for, as the search compares them; none for a blank search. */
export function searchTerms(query: string): string[] {
  return foldForSearch(query)
    .split(/\s+/)
    .filter((term) => term.length > 0);
}
