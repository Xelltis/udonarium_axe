import { toGraphemes } from '@axe/core/util/graphemes';

/** How wide a run of text is drawn, in the units the width it must fit is given in. */
export type LineMeasure = (text: string) => number;

/** Characters a line may not start with: closing brackets, stops, small kana and the like. */
const NO_LINE_START = new Set([
  ...'、。，．・：；？！゛゜ヽヾゝゞ々ー〜～…‥」』）］｝〉》〕】〙〗’”'.split(''),
  ...'ぁぃぅぇぉっゃゅょゎゕゖァィゥェォッャュョヮヵヶ'.split(''),
  ...',.:;!?)]}%'.split(''),
]);

/** Characters a line may not end with: opening brackets. */
const NO_LINE_END = new Set([...'「『（［｛〈《〔【〘〖‘“'.split(''), ...'([{'.split('')]);

/** A run of letters or digits that is kept whole, as a word is: Latin, Hangul and the like. */
const WORD_CHAR = /[\p{Script=Latin}\p{Script=Hangul}\p{Script=Cyrillic}\p{Script=Greek}\p{Nd}'’\-_@#&]/u;

/**
 * Breaks a paragraph, one with no line breaks in it, into lines no wider than `maxWidth`, the way
 * a browser breaks a paragraph of Japanese.
 *
 * Japanese and Chinese may break between any two characters, kept from starting a line with a
 * closing bracket or a stop and from ending one with an opening bracket (kinsoku). Words in
 * alphabetic scripts and in Hangul are kept whole, breaking at spaces, so a mixed line breaks each
 * part its own way. A word wider than a whole line is broken where it must. Spaces at the end of a
 * line are dropped. An empty paragraph is one empty line.
 */
export function breakIntoLines(paragraph: string, measure: LineMeasure, maxWidth: number): string[] {
  if (paragraph.length < 1) return [''];
  const units = unitsOf(paragraph);
  const lines: string[] = [];
  let line = '';

  for (let i = 0; i < units.length; i++) {
    const unit = units[i];
    const candidate = line + unit;
    if (line.length < 1) {
      line = startLine(unit, measure, maxWidth, lines);
      continue;
    }
    if (measure(candidate) <= maxWidth) {
      line = candidate;
      continue;
    }
    if (NO_LINE_START.has(firstChar(unit))) {
      line = candidate;
      continue;
    }
    let carried = '';
    while (line.length > 0 && NO_LINE_END.has(lastChar(line))) {
      carried = lastChar(line) + carried;
      line = line.slice(0, -lastChar(line).length);
    }
    lines.push(line.trimEnd());
    line = startLine((carried + unit).trimStart(), measure, maxWidth, lines);
  }
  if (line.length > 0 || lines.length < 1) lines.push(line.trimEnd());
  return lines;
}

/** The places a line may break, as units: a whole word, a space, or one character of Japanese. */
function unitsOf(paragraph: string): string[] {
  const units: string[] = [];
  let word = '';
  for (const char of toGraphemes(paragraph)) {
    if (WORD_CHAR.test(char)) {
      word += char;
      continue;
    }
    if (word.length > 0) {
      units.push(word);
      word = '';
    }
    units.push(char);
  }
  if (word.length > 0) units.push(word);
  return units;
}

/**
 * Starts a new line with a run of text, breaking it where it must when it is wider than a whole
 * line: the full lines go out, and what is left over is the line it returns.
 */
function startLine(text: string, measure: LineMeasure, maxWidth: number, lines: string[]): string {
  if (measure(text) <= maxWidth) return text;
  const pieces = breakLongUnit(text, measure, maxWidth);
  lines.push(...pieces.slice(0, -1));
  return pieces[pieces.length - 1];
}

function breakLongUnit(unit: string, measure: LineMeasure, maxWidth: number): string[] {
  const pieces: string[] = [];
  let piece = '';
  for (const char of toGraphemes(unit)) {
    if (piece.length > 0 && measure(piece + char) > maxWidth) {
      pieces.push(piece);
      piece = '';
    }
    piece += char;
  }
  pieces.push(piece);
  return pieces;
}

function firstChar(text: string): string {
  return [...text][0] ?? '';
}

function lastChar(text: string): string {
  const chars = [...text];
  return chars[chars.length - 1] ?? '';
}
