import { foldForSearch, searchTerms } from '@axe/core/util/search-fold';
import { BUILTIN_STAMPS, BuiltinStamp } from '@axe/domain/chat/stamp-catalog';

/** A stamp of one of the room's sets, under the name the set gives it. */
export interface NamedRoomStamp {
  readonly stampId: string;
  readonly name: string;
}

/**
 * The stamps whose words hold every word of a search, or null for a blank search, which leaves the
 * stamps to be chosen a tab at a time.
 *
 * It looks through every family that comes with the app, under the words `wordsOf` gives them in
 * the reader's language, their names and whatever else it reads of them, then through the room's
 * sets, under the names the sets give them, and finds each stamp once, in that order. A word is found
 * in those words as every search finds it, with widths, cases and the two kinds of kana read as the
 * same. Nothing but those words is read: a stamp is found by a word that means the same as its name
 * only where `wordsOf` gives that word.
 */
export function searchStamps(
  query: string,
  wordsOf: (stamp: BuiltinStamp) => string,
  roomStamps: readonly NamedRoomStamp[]
): string[] | null {
  const terms = searchTerms(query);
  if (terms.length < 1) return null;
  const holds = (name: string) => {
    const folded = foldForSearch(name);
    return terms.every((term) => folded.includes(term));
  };
  const found = new Set<string>();
  for (const stamp of BUILTIN_STAMPS) {
    if (holds(wordsOf(stamp))) found.add(stamp.id);
  }
  for (const stamp of roomStamps) {
    if (holds(stamp.name)) found.add(stamp.stampId);
  }
  return [...found];
}
