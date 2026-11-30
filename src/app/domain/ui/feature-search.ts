import { foldForSearch, searchTerms } from '@axe/core/util/search-fold';

/** What an entry of the guide is found by, as it is written on screen in the language in use. */
export interface FeatureText {
  readonly name: string;
  readonly summary: string;
  /** The way to it that no menu shows; empty where it has none. */
  readonly way: string;
  /** The other words it is known by, which are never shown. */
  readonly keywords: string;
}

/** The texts of an entry as a search compares them. */
export interface FoldedFeatureText {
  readonly name: string;
  readonly keywords: string;
  readonly rest: string;
}

/** An entry's texts brought to the form a search compares, once, rather than at every key typed. */
export function foldFeatureText(text: FeatureText): FoldedFeatureText {
  return {
    name: foldForSearch(text.name),
    keywords: foldForSearch(text.keywords),
    rest: foldForSearch(`${text.summary}\n${text.way}`),
  };
}

const NAME_STARTS = 0;
const NAME_HOLDS = 1;
const KEYWORD_HOLDS = 2;
const REST_HOLDS = 3;

/** The texts of an entry a word can be found in: its name, what else it is known by, and what is said of it. */
const PLACES = 3;

/**
 * How near one word of a search is to an entry, or null where the entry does not hold it.
 *
 * Where it is found settles it first: the name ahead of what else the entry is known by, and that
 * ahead of what is said of it. Among entries that hold it in the same place, the one that holds it
 * in more of its texts is nearer, as the entry a word is about says it more than once.
 */
function nearness(text: FoldedFeatureText, term: string): number | null {
  const inName = text.name.includes(term);
  const inKeywords = text.keywords.includes(term);
  const inRest = text.rest.includes(term);
  const found = Number(inName) + Number(inKeywords) + Number(inRest);
  if (found < 1) return null;
  const best = text.name.startsWith(term) ? NAME_STARTS : inName ? NAME_HOLDS : inKeywords ? KEYWORD_HOLDS : REST_HOLDS;
  return best * PLACES + (PLACES - found);
}

/**
 * How near an entry is to a search, smaller being nearer, or null where it does not answer it.
 *
 * Every word asked for has to be found somewhere in the entry, as a search of two words means both.
 */
export function featureNearness(text: FoldedFeatureText, terms: readonly string[]): number | null {
  let total = 0;
  for (const term of terms) {
    const near = nearness(text, term);
    if (near === null) return null;
    total += near;
  }
  return total;
}

/**
 * The entries a search finds, the nearest first and the rest in the order they were listed.
 *
 * A blank search finds everything, in the order listed: the guide then reads as the whole catalog.
 */
export function searchFeatures<T>(entries: readonly T[], textOf: (entry: T) => FoldedFeatureText, query: string): T[] {
  const terms = searchTerms(query);
  if (terms.length < 1) return [...entries];
  const found: { entry: T; near: number; at: number }[] = [];
  entries.forEach((entry, at) => {
    const near = featureNearness(textOf(entry), terms);
    if (near !== null) found.push({ entry, near, at });
  });
  found.sort((a, b) => a.near - b.near || a.at - b.at);
  return found.map((held) => held.entry);
}
