import { toGraphemes } from '@axe/core/util/graphemes';
import { RubyPart, splitRubyNotation } from '@axe/ui/text-decoration/decorate-chat-text';

/**
 * Where each letter of a line ends, counted in the units a string is sliced by.
 *
 * A line is typed out one letter at a time, and cutting it by counting letters again on
 * every tick walks the whole line each time. The ends are worked out once, and each tick is
 * then one lookup and one cut.
 */
export function graphemeEnds(text: string): number[] {
  const ends: number[] = [];
  let at = 0;
  for (const grapheme of toGraphemes(text)) {
    at += grapheme.length;
    ends.push(at);
  }
  return ends;
}

/**
 * A line as it is typed out: the runs the chat's decorations and the ruby notation cut it into, and
 * its letters.
 *
 * Only the letters a reader sees are typed. The marks themselves never show, and a reading is
 * written over its word from the word's first letter on.
 */
export interface TypedLine {
  readonly parts: readonly RubyPart[];
  /** What a reader sees of the whole line, the readings left out. */
  readonly text: string;
  /** Where each letter ends in {@link text}. */
  readonly ends: readonly number[];
  /** Which run each letter is in. */
  readonly partOfLetter: readonly number[];
  /** Where each run begins in {@link text}. */
  readonly partStarts: readonly number[];
}

/**
 * Prepares a line for typing out: cut into ruby runs, with every letter's end and run worked out
 * once. A stamp put inside the line comes out whole, as one letter.
 */
export function typedLineOf(line: string): TypedLine {
  const parts = splitRubyNotation(line);
  const ends: number[] = [];
  const partOfLetter: number[] = [];
  const partStarts: number[] = [];
  let at = 0;
  parts.forEach((part, index) => {
    partStarts.push(at);
    for (const end of part.stamp ? [part.text.length] : graphemeEnds(part.text)) {
      ends.push(at + end);
      partOfLetter.push(index);
    }
    at += part.text.length;
  });
  return { parts, text: parts.map((part) => part.text).join(''), ends, partOfLetter, partStarts };
}

/** What a reader sees of a line once this many of its letters are typed. */
export function typedTextOf(line: TypedLine, typed: number): string {
  if (typed < 1) return '';
  if (typed >= line.ends.length) return line.text;
  return line.text.slice(0, line.ends[typed - 1]);
}

/**
 * The runs of a line still to be typed once this many of its letters are, which stand unseen after those
 * typed so the line is laid out from the first letter as it will be at the last.
 */
export function untypedPartsOf(line: TypedLine, typed: number): readonly RubyPart[] {
  if (typed >= line.ends.length) return [];
  if (typed < 1) return line.parts;
  const index = line.partOfLetter[typed - 1];
  const part = line.parts[index];
  const left = part.text.slice(line.ends[typed - 1] - line.partStarts[index]);
  const rest = line.parts.slice(index + 1);
  return left.length > 0 ? [{ ...part, text: left, reading: '' }, ...rest] : rest;
}

/** The runs of a line once this many of its letters are typed, the last one cut where typing stands. */
export function typedPartsOf(line: TypedLine, typed: number): readonly RubyPart[] {
  if (typed < 1) return [];
  if (typed >= line.ends.length) return line.parts;
  const index = line.partOfLetter[typed - 1];
  const part = line.parts[index];
  const shown = line.parts.slice(0, index);
  shown.push({ ...part, text: part.text.slice(0, line.ends[typed - 1] - line.partStarts[index]) });
  return shown;
}
