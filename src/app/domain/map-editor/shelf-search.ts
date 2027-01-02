import { foldForSearch, searchTerms } from '@axe/core/util/search-fold';

/** Words that go for another in the names of things: a part of a name, and what else a reader may look for it by. */
export type ShelfWords = readonly { readonly part: string; readonly also: string }[];

/** Reads the words of a language as its dictionary writes them: `椅子=いす チェア;寝台=ベッド`. */
export function readShelfWords(written: string): ShelfWords {
  return written.split(';').flatMap((line) => {
    const [part, also] = line.split('=');
    return part?.trim() && also?.trim() ? [{ part: foldForSearch(part.trim()), also: foldForSearch(also) }] : [];
  });
}

/** What a thing of a name is found by: its name, and what goes for any part of it. */
export function foundBy(name: string, words: ShelfWords): string {
  const folded = foldForSearch(name);
  return [folded, ...words.filter(({ part }) => folded.includes(part)).map(({ also }) => also)].join(' ');
}

/** Whether what a thing is found by answers all the words looked for, however they are written. */
export function answersSearch(found: string, sought: string): boolean {
  return searchTerms(sought).every((term) => found.includes(term));
}
