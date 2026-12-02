/**
 * How a line made of a few emoji alone is read, to draw them large as a stamp sent on its own is.
 *
 * Each emoji is counted as it is seen: one with a skin tone, a family or a trade joined into one,
 * a flag of two regional letters or of tags, a key cap and a sign asked to be drawn as an emoji are
 * each one. The sequences are read by the pattern alone, so the count is the same in a browser
 * that cannot cut text into what is seen.
 */

/** The most emoji a line may be made of for them to be drawn large. */
export const LARGE_EMOJI_MAX = 8;

/** A digit, `#` or `*` capped as a key. */
const KEY_CAP = '[0-9#*]\\uFE0F?\\u20E3';

/** A flag of two regional letters. */
const REGIONAL_FLAG = '\\p{Regional_Indicator}{2}';

/** One pictograph, with what asks it to be drawn as an emoji, its skin tone or the tags of a flag. */
const PICTOGRAPH = '\\p{Extended_Pictographic}(?:\\uFE0F|\\p{Emoji_Modifier})?(?:[\\u{E0020}-\\u{E007E}]+\\u{E007F})?';

/**
 * What a text is read piece by piece as: a key cap or a flag, pictographs joined into one, a run
 * of space, or any other single letter.
 */
const PIECE = new RegExp(`(${KEY_CAP}|${REGIONAL_FLAG})|(${PICTOGRAPH}(?:\\u200D${PICTOGRAPH})*)|(\\s+)|[^]`, 'gu');

/**
 * Whether pictographs are drawn as an emoji: the first is one by default, or they are asked to be,
 * given a skin tone, joined into one or tagged as a flag. A sign drawn as a letter by default, such
 * as `©` or `☺`, is a letter unless it is asked to be an emoji.
 */
const SHOWN_AS_EMOJI = /^\p{Emoji_Presentation}|[\uFE0F\u200D\p{Emoji_Modifier}\u{E007F}]/u;

/**
 * How many emoji a text is made of, where it holds nothing else but the space and the breaks
 * between them; null for a text with anything else in it, a digit, `#`, `*` or a sign drawn as a
 * letter among them, or with nothing at all.
 */
export function emojiAloneCount(text: string): number | null {
  let count = 0;
  for (const [, mark, pictographs, space] of text.matchAll(PIECE)) {
    if (space !== undefined) continue;
    if (mark === undefined && (pictographs === undefined || !SHOWN_AS_EMOJI.test(pictographs))) return null;
    count += 1;
  }
  return count > 0 ? count : null;
}
