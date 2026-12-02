import { toGraphemes } from '@axe/core/util/graphemes';
import { breakIntoLines, type LineMeasure } from '@axe/core/util/line-break';
import type { CutInTextAlign } from '@axe/domain/media/cut-in-layer';
import { lettersOf, type PlacedLetter } from '@axe/domain/media/cut-in-letter-motion';

/** The box a text layer's words are set in, in the layer's own pixels. */
export interface CutInTextBox {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** How a text layer sets its words. */
export interface CutInTextSetting {
  readonly fontSizePx: number;
  /** How far apart the lines are, as a multiple of the font size, held to no less than 0.4. */
  readonly lineHeight: number;
  readonly letterSpacingPx: number;
  /** Whether the words run downwards, a character at a time down columns going right to left. */
  readonly vertical: boolean;
  readonly textAlign: CutInTextAlign;
}

/** A run of text to draw at a point, with the rank of its first letter among the layer's. */
export interface CutInTextRun {
  readonly text: string;
  readonly rank: number;
  readonly x: number;
  readonly y: number;
}

/**
 * Where the words of a text layer are drawn: the runs, and the alignment each is drawn at its point
 * with. Set a letter at a time, there is one run to each letter, in the order they are read.
 */
export interface CutInTextLayout {
  readonly align: CutInTextAlign;
  readonly runs: readonly CutInTextRun[];
}

/** The lowest the lines are ever set, as a multiple of the font size. */
const LINE_HEIGHT_MIN = 0.4;

/**
 * Where the words of a text layer are drawn, the way the browser lays them out, with every point
 * at the middle of its line.
 *
 * Lines are broken where they were written, and again where they would run past the box, as the
 * browser breaks them. A layer that runs downwards is set a character at a time down columns going
 * right to left, which is how vertical Japanese is set, the first line the rightmost column. A layer
 * whose letters come on one at a time is set a letter at a time, each centred where it would stand in
 * its line, measured with `measure` as the font set; it may break between any two letters, as the
 * browser breaks letters each set in a box of its own. Any other is set a line at a time, at the
 * alignment it asks for, broken as `breakIntoLines` breaks a paragraph.
 */
export function layoutCutInText(
  words: string,
  box: CutInTextBox,
  setting: CutInTextSetting,
  byLetter: boolean,
  measure: (text: string) => number
): CutInTextLayout {
  const step = setting.fontSizePx * Math.max(LINE_HEIGHT_MIN, setting.lineHeight);

  if (setting.vertical) {
    const down = setting.fontSizePx + setting.letterSpacingPx;
    const columns = wrapped(words, byLetter, (text) => toGraphemes(text).length * down, box.height);
    const blockWidth = step * columns.length;
    const rightmost = box.left + (box.width - blockWidth) / 2 + blockWidth - step / 2;
    const runs = columns.flatMap((letters, column) => {
      const x = rightmost - column * step;
      const startY = box.top + (box.height - letters.length * down) / 2 + down / 2;
      return letters.map((letter, at) => ({ text: letter.text, rank: letter.rank, x, y: startY + at * down }));
    });
    return { align: 'center', runs };
  }

  const widths = new Map<string, number>();
  const widthOf = (text: string) => {
    const known = widths.get(text);
    if (known !== undefined) return known;
    const width = measure(text);
    widths.set(text, width);
    return width;
  };
  const lines = wrapped(words, byLetter, byLetter ? widthOf : measure, box.width);
  const startY = box.top + (box.height - lines.length * step) / 2 + step / 2;

  if (byLetter) {
    const runs = lines.flatMap((letters, at) => {
      const y = startY + at * step;
      const lineWidth = letters.reduce((sum, letter) => sum + widthOf(letter.text), 0);
      const lineLeft =
        setting.textAlign === 'left'
          ? box.left
          : setting.textAlign === 'right'
            ? box.left + box.width - lineWidth
            : box.left + (box.width - lineWidth) / 2;
      let before = 0;
      return letters.map((letter) => {
        const width = widthOf(letter.text);
        const x = lineLeft + before + width / 2;
        before += width;
        return { text: letter.text, rank: letter.rank, x, y };
      });
    });
    return { align: 'center', runs };
  }

  const align = setting.textAlign === 'left' ? 'left' : setting.textAlign === 'right' ? 'right' : 'center';
  const x = align === 'left' ? box.left : align === 'right' ? box.left + box.width : box.left + box.width / 2;
  const runs = lines.map((letters, at) => ({
    text: letters.map((letter) => letter.text).join(''),
    rank: letters[0]?.rank ?? 0,
    x,
    y: startY + at * step,
  }));
  return { align, runs };
}

/**
 * The lines of the words, each no longer than `room` as `measure` says where it can be helped. Set a
 * letter at a time every letter keeps its rank and a line breaks before the letter that would run
 * over; set whole, a line that fits is kept as written and one that does not is broken as a browser
 * breaks a paragraph.
 */
function wrapped(words: string, byLetter: boolean, measure: LineMeasure, room: number): PlacedLetter[][] {
  const written = lettersOf(words);
  if (byLetter) return written.flatMap((letters) => wrapLetters(letters, measure, room));

  let rank = 0;
  return written.flatMap((letters) => {
    const line = letters.map((letter) => letter.text).join('');
    if (measure(line) <= room) {
      rank += letters.length;
      return [letters];
    }
    return breakIntoLines(line, measure, room).map((part) => toGraphemes(part).map((text) => ({ text, rank: rank++ })));
  });
}

/** A line of letters broken before each letter that would run past `room`, never leaving a line empty. */
function wrapLetters(letters: readonly PlacedLetter[], measure: LineMeasure, room: number): PlacedLetter[][] {
  const lines: PlacedLetter[][] = [];
  let line: PlacedLetter[] = [];
  let taken = 0;
  for (const letter of letters) {
    const width = measure(letter.text);
    if (line.length > 0 && taken + width > room) {
      lines.push(line);
      line = [];
      taken = 0;
    }
    line.push(letter);
    taken += width;
  }
  lines.push(line);
  return lines;
}
