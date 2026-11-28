import { foldForSearch, foldLetters, searchTerms } from '@axe/core/util/search-fold';
import { readingOf } from '@axe/features/effect/effect-library-panel/effect-readings';

/** A run of a text, and whether it is what the search asked for. */
export interface HighlightPart {
  readonly text: string;
  readonly hit: boolean;
}

/**
 * What a search is compared with for the texts an effect is found by: each as written and as it is
 * read, so that one named in kanji is found by its reading too.
 */
export function searchTextOf(fields: readonly string[]): string {
  return fields
    .flatMap((field) => {
      const written = foldForSearch(field);
      const read = foldForSearch(readingOf(field));
      return read === written ? [written] : [written, read];
    })
    .join('\n');
}

/** Whether a text made by {@link searchTextOf} holds every word of a search; a blank search matches everything. */
export function matchesSearch(searchText: string, query: string): boolean {
  return searchTerms(query).every((term) => searchText.includes(term));
}

/**
 * A text cut into the runs a search asked for and the runs between them, in order, for the runs
 * asked for to be marked. Only what matches as written is marked: an effect found by its reading is
 * shown with nothing marked. A blank search and a text holding none of it come back as one run.
 */
export function highlightParts(text: string, query: string): HighlightPart[] {
  const terms = searchTerms(query);
  const folded = foldLetters(text);
  if (terms.length < 1 || text.length < 1 || folded.length !== text.length) return [{ text, hit: false }];

  const marked = new Array<boolean>(text.length).fill(false);
  for (const term of terms) {
    for (let at = folded.indexOf(term); at >= 0; at = folded.indexOf(term, at + term.length)) {
      marked.fill(true, at, at + term.length);
    }
  }

  const parts: HighlightPart[] = [];
  let from = 0;
  for (let at = 1; at <= text.length; at++) {
    if (at < text.length && marked[at] === marked[from]) continue;
    parts.push({ text: text.slice(from, at), hit: marked[from] });
    from = at;
  }
  return parts;
}
