/** The least sure a guess at a language is believed. */
const SURE_ENOUGH = 0.6;
/** Letters over this many times those of East Asia make a text one in another script, with a name among them. */
const OTHER_SCRIPT_LEADS = 2;

const KANA = /[\p{Script=Hiragana}\p{Script=Katakana}]/gu;
const HANGUL = /\p{Script=Hangul}/gu;
const HAN = /\p{Script=Han}/gu;
const LETTER = /\p{L}/gu;
const LINK = /https?:\/\/\S+/g;
/** Letters Chinese is written with at every turn and Japanese without kana never is, simplified and traditional. */
const CHINESE_ONLY = /[你您她们們这這吗嗎么麼呢吧啊哦很沒还说說给让讓从從对對个为與过來會进开问应，]/u;
/** The first word of a line a dice bot rolls: letters, figures and signs with no gap, with a figure among them. */
const ROLL = /^(?=\S*\d)(?=\S*[A-Za-z+\-*/<>=])[\w+\-*/<>=().,:;#@[\]{}^~!?%&|$]+(?=\s|$)/;

/**
 * What the letters of a line tell of its language: the language, or none for a line with no words; that it is
 * to be guessed at; or that Japanese and Chinese both write it so, as 了解, and only who said it can tell.
 */
export type TongueByLetters = { readonly tongue: string | null } | 'ask' | 'either';

function countOf(text: string, letters: RegExp): number {
  return text.match(letters)?.length ?? 0;
}

/** The part of the language's name that two ways of writing it share, as `zh` of `zh-Hant`. */
function baseOf(tongue: string): string {
  return tongue.split('-')[0].toLowerCase();
}

/** Whether a reader of one language reads the other without its being translated, as either way of writing Chinese. */
export function readsAlike(one: string, other: string): boolean {
  return baseOf(one) === baseOf(other);
}

/** A language as the browser's translation names it: simplified Chinese is `zh` there. */
export function translatorTongue(tongue: string): string {
  return tongue === 'zh-Hans' ? 'zh' : tongue;
}

/** The language of a line as its letters tell it: Japanese by its kana, Korean by its Hangul. */
export function tongueByLetters(text: string): TongueByLetters {
  const words = text.replace(LINK, ' ');
  const letters = countOf(words, LETTER);
  if (letters < 2) return { tongue: null };
  const kana = countOf(words, KANA);
  const hangul = countOf(words, HANGUL);
  const han = countOf(words, HAN);
  const others = letters - kana - hangul - han;
  if (others > OTHER_SCRIPT_LEADS * (kana + hangul + han)) return 'ask';
  if (hangul > kana) return { tongue: 'ko' };
  if (kana > 0) return { tongue: 'ja' };
  return CHINESE_ONLY.test(words) ? 'ask' : 'either';
}

/** A guess at a language, or null for one not to be believed. */
export function believedTongue(guess: { readonly tongue: string; readonly sureness: number } | null): string | null {
  return guess && guess.sureness >= SURE_ENOUGH ? guess.tongue : null;
}

/** A line parted into the roll it opens with, which is left as it is, and the words after it. */
export function partRoll(text: string): { readonly roll: string; readonly words: string } {
  const roll = ROLL.exec(text)?.[0] ?? '';
  return { roll, words: text.slice(roll.length).trim() };
}
