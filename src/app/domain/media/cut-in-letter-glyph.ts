/**
 * The glyphs a decoding layer's letters show before they settle on their own letters.
 *
 * Like a letter's pose, a glyph is a function of the moment and nothing else: the words as they were
 * written, the letter's place among the letters and the step of the clock it falls in. Every screen
 * and every replay video therefore shows the same glyph at the same moment, a layer shows other glyphs
 * than a layer of other words, and nothing here draws on `Math.random`.
 */
import { type LetterRun, letterScrambledAt } from '@axe/domain/media/cut-in-letter-motion';

/**
 * How long a scrambled letter shows one glyph before turning to the next, in ms. It is fixed, and
 * only the letters turn over, never the whole screen.
 */
export const SCRAMBLE_STEP_MS = 50;

/** The glyphs a scrambled letter is drawn from. */
interface GlyphPool {
  readonly size: number;
  at(pick: number): string;
}

function listed(glyphs: string): GlyphPool {
  const all = [...glyphs];
  return { size: all.length, at: (pick) => all[pick] };
}

/** Latin letters, figures and the signs beside them on a keyboard, for Latin letters and figures. */
const LATIN = listed('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789#$%&*+=?@<>/\\|^~');
/** Katakana, for kana and kanji. */
const KANA = listed(
  'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲンガギグゲゴザジズゼゾダヂヅデドバビブベボパピプペポ'
);
/** Every Hangul syllable, for Hangul. */
const HANGUL: GlyphPool = { size: 11172, at: (pick) => String.fromCodePoint(0xac00 + pick) };
/** Signs, for every other letter. */
const SIGNS = listed('#$%&*+=?@<>/\\|^~※◆◇○●□■△▲▽▼☆★');

const BLANK = /^\s*$/u;
const HANGUL_LETTER = /\p{Script=Hangul}/u;
const KANA_OR_KANJI = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}ー]/u;
const LATIN_LETTER = /[\p{Script=Latin}\p{Nd}\x21-\x7E]/u;

/** A number standing for the words as they were written, before any word in them was filled in. */
export function scrambleSeedOf(written: string): number {
  let hash = 0x811c9dc5;
  for (let at = 0; at < written.length; at++) {
    hash ^= written.charCodeAt(at);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * The glyph the letter at `index`, in reading order, shows `sinceMs` after its layer came on: a
 * scrambled one while `letterScrambledAt` says so, and the letter itself otherwise.
 */
export function letterGlyphAt(run: LetterRun, seed: number, index: number, letter: string, sinceMs: number): string {
  if (!letterScrambledAt(run, index, sinceMs)) return letter;
  return scrambledLetter(letter, seed, index, Math.floor(Math.max(0, sinceMs) / SCRAMBLE_STEP_MS));
}

/**
 * How far past the middle of a letter's box a glyph standing in for it is set, as a screen sets it over
 * the letter: the letter keeps its own box, and the glyph is centred in it where it fits, and set from
 * the start of the box, running over its end, where it is wider, as a browser sets a line too long for
 * the box it is centred in. Both widths are along the line, with whatever spacing follows each letter.
 */
export function glyphShiftOver(letterWidth: number, glyphWidth: number): number {
  return Math.max(0, (glyphWidth - letterWidth) / 2);
}

/**
 * A glyph standing in for a letter at one step of the clock, never the letter itself: Latin letters
 * and figures from Latin letters, figures and signs, kana and kanji from katakana, Hangul from Hangul,
 * and anything else from signs. A space stays a space.
 */
export function scrambledLetter(letter: string, seed: number, index: number, step: number): string {
  const pool = poolOf(letter);
  if (!pool) return letter;
  const pick = mix(seed, index, step);
  const glyph = pool.at(pick % pool.size);
  return glyph === letter ? pool.at((pick + 1) % pool.size) : glyph;
}

/** The glyphs a letter is scrambled into, by its first character; none for a space. */
function poolOf(letter: string): GlyphPool | null {
  if (BLANK.test(letter)) return null;
  const first = String.fromCodePoint(letter.codePointAt(0)!);
  if (HANGUL_LETTER.test(first)) return HANGUL;
  if (KANA_OR_KANJI.test(first)) return KANA;
  if (LATIN_LETTER.test(first)) return LATIN;
  return SIGNS;
}

/** A whole number that looks random but is the same for the same three numbers anywhere. */
function mix(seed: number, index: number, step: number): number {
  let hash = seed ^ Math.imul(index + 1, 0x9e3779b1);
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  hash ^= Math.imul(step + 1, 0xc2b2ae35);
  hash = Math.imul(hash ^ (hash >>> 13), 0x27d4eb2f);
  return (hash ^ (hash >>> 16)) >>> 0;
}
