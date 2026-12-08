/**
 * The value a note's or an item's format is kept as where its words are drawn with formatting. Every
 * other value, empty included, is drawn as typed: words saved before there was formatting, and words
 * a newer version marks some way this one does not know.
 */
export const FORMATTED_TEXT = 'formatted';

/**
 * The attribute an item that holds words keeps its format in (`DataElementAttribute.TEXT_FORMAT`),
 * here for what reads a recorded item without the item itself.
 */
export const TEXT_FORMAT_ATTRIBUTE = 'cs-text-format';

/** Whether a kept format asks for the words to be drawn with formatting. */
export function isFormattedText(format: unknown): boolean {
  return format === FORMATTED_TEXT;
}

/**
 * One block of words drawn with formatting: a paragraph of lines, a heading, a run of list items, a
 * quote of lines, or a block of code kept as it was typed. The words of every block but code still
 * carry their marks within the line (decorations, ruby, code between backticks) for whoever draws them.
 */
export type FormattedBlock =
  | { readonly kind: 'paragraph'; readonly lines: readonly string[] }
  | { readonly kind: 'heading'; readonly level: 1 | 2 | 3; readonly text: string }
  | { readonly kind: 'bullets'; readonly items: readonly string[] }
  | { readonly kind: 'numbers'; readonly start: number; readonly items: readonly string[] }
  | { readonly kind: 'quote'; readonly lines: readonly string[] }
  | { readonly kind: 'code'; readonly text: string };

/** A run of a line: words, or code between backticks kept as it was typed. */
export interface FormattedRun {
  readonly text: string;
  readonly code: boolean;
}

const FENCE = /^```/;
const HEADING = /^(#{1,3})\s+(.*)$/;
const BULLET = /^-\s+(.*)$/;
const NUMBERED = /^(\d+)\.\s+(.*)$/;
const QUOTE = /^>\s?(.*)$/;
const INLINE_CODE = /`([^`\n]+)`/g;

/** The lines from `start` that `pattern` takes, as far as they run, each as what its group holds. */
function run(lines: readonly string[], start: number, pattern: RegExp, group: number): string[] {
  const taken: string[] = [];
  for (let at = start; at < lines.length; at++) {
    const match = pattern.exec(lines[at]);
    if (!match) break;
    taken.push(match[group]);
  }
  return taken;
}

/**
 * Reads words written as plain text into the blocks they are drawn as with formatting, from the marks
 * that start their lines: `#` to `###` and a space for a heading, `- ` for a bullet, `1. ` for a
 * numbered item, numbered from the first item's number, `>` for a quote, and a line starting with
 * three backticks to open and close a block of code, which runs to the end where it is never closed.
 * A run of lines with the same mark is one list or one quote. A blank line ends a paragraph; a single
 * break stays within it.
 *
 * Only marks at the start of a line are read, so stars and underscores, ordinary in a sum such as
 * `2*3`, stay as they were. The words themselves are never rewritten: drawn as typed, they read as
 * they always did.
 */
export function formattedBlocksOf(text: string): FormattedBlock[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const blocks: FormattedBlock[] = [];
  let paragraph: string[] = [];
  const closeParagraph = () => {
    if (paragraph.length > 0) blocks.push({ kind: 'paragraph', lines: paragraph });
    paragraph = [];
  };

  let at = 0;
  while (at < lines.length) {
    const line = lines[at];
    if (FENCE.test(line)) {
      closeParagraph();
      const code: string[] = [];
      at++;
      while (at < lines.length && !FENCE.test(lines[at])) code.push(lines[at++]);
      at++;
      blocks.push({ kind: 'code', text: code.join('\n') });
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      closeParagraph();
      blocks.push({ kind: 'heading', level: heading[1].length as 1 | 2 | 3, text: heading[2] });
      at++;
      continue;
    }
    if (BULLET.test(line)) {
      closeParagraph();
      const items = run(lines, at, BULLET, 1);
      blocks.push({ kind: 'bullets', items });
      at += items.length;
      continue;
    }
    const numbered = NUMBERED.exec(line);
    if (numbered) {
      closeParagraph();
      const items = run(lines, at, NUMBERED, 2);
      const start = Number(numbered[1]);
      blocks.push({ kind: 'numbers', start: Number.isSafeInteger(start) ? start : 1, items });
      at += items.length;
      continue;
    }
    if (QUOTE.test(line)) {
      closeParagraph();
      const quoted = run(lines, at, QUOTE, 1);
      blocks.push({ kind: 'quote', lines: quoted });
      at += quoted.length;
      continue;
    }
    if (line.trim().length === 0) closeParagraph();
    else paragraph.push(line);
    at++;
  }
  closeParagraph();
  return blocks;
}

/** Cuts words at the code written between backticks within a line, the backticks left out. */
export function formattedRunsOf(text: string): FormattedRun[] {
  const runs: FormattedRun[] = [];
  let at = 0;
  for (const match of text.matchAll(INLINE_CODE)) {
    if (match.index > at) runs.push({ text: text.slice(at, match.index), code: false });
    runs.push({ text: match[1], code: true });
    at = match.index + match[0].length;
  }
  if (at < text.length || runs.length === 0) runs.push({ text: text.slice(at), code: false });
  return runs;
}
