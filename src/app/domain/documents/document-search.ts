/** A place in the words of a page where something looked for stands, with a little of what stands about it. */
export interface DocumentHit {
  readonly page: number;
  readonly before: string;
  readonly hit: string;
  readonly after: string;
}

/** How much is told of what stands before and after a hit, in letters. */
const ABOUT = 18;
/** The most hits told of one page. */
const MOST_ON_PAGE = 5;

/** Words with nothing between their letters and every letter in its plain form, with where each came from. */
interface Squeezed {
  readonly letters: string;
  readonly from: readonly number[];
}

/**
 * Letters as a search compares them: in one form whichever way they were typed, without regard to case, and
 * with no space between them, as a document sets Japanese a letter or two at a time with gaps read as spaces.
 */
function squeeze(text: string): Squeezed {
  let letters = '';
  const from: number[] = [];
  let at = 0;
  for (const char of text) {
    const plain = char.normalize('NFKC').toLowerCase().replace(/\s/g, '');
    for (let k = 0; k < plain.length; k++) from.push(at);
    letters += plain;
    at += char.length;
  }
  return { letters, from };
}

/** Where in words something looked for stands, each by where it starts and ends; none for nothing looked for. */
export function placesOf(words: string, looked: string): [start: number, end: number][] {
  const wanted = squeeze(looked).letters;
  if (!wanted) return [];
  const { letters, from } = squeeze(words);
  const places: [number, number][] = [];
  for (let at = letters.indexOf(wanted); at >= 0; at = letters.indexOf(wanted, at + wanted.length)) {
    const last = from[at + wanted.length - 1];
    places.push([from[at], last + (words.codePointAt(last)! > 0xffff ? 2 : 1)]);
  }
  return places;
}

/** The first few places on a page where something looked for stands, from its top. */
export function hitsOnPage(page: number, words: string, looked: string): DocumentHit[] {
  return placesOf(words, looked)
    .slice(0, MOST_ON_PAGE)
    .map(([start, end]) => ({
      page,
      before: words.slice(Math.max(0, start - ABOUT), start),
      hit: words.slice(start, end),
      after: words.slice(end, end + ABOUT),
    }));
}
