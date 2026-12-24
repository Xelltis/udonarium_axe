import { withoutChatDecoration } from '@axe/domain/chat/chat-decoration';
import { RUBY_NOTATION } from '@axe/domain/chat/chat-ruby-notation';
import { isSwitchWordHeard, type SwitchWord } from '@axe/domain/tabletop/board-switch/switch-heard';

/** What stands for any run of letters on one line in a word a switch listens for: half- or full-width stars. */
const WILD = /[*＊]+/;

/**
 * A line as a switch hears it, which is as the chat shows it: the marks of its decorations left out,
 * ruby read as the words it sits on, and every break of a line written the same.
 */
export function heardTextOf(text: string): string {
  return withoutChatDecoration(`${text ?? ''}`.replace(/\r\n?/g, '\n')).replace(RUBY_NOTATION, '$1');
}

/**
 * Whether a word a switch listens for stands in a line where it has to (`SwitchWordMatch`), the line
 * read as {@link heardTextOf} gives it.
 *
 * The two are held together as they are written: spaces, the widths of letters and their cases are
 * told apart, and no space at either end is left out. A break of a line reads as one half-width
 * space. A star, half- or full-width, stands for any run of letters on one line, none among them, so
 * it stands for a star as well. A word of nothing but blanks stands nowhere.
 */
export function wordFits(word: Pick<SwitchWord, 'text' | 'match'>, said: string): boolean {
  if (!isSwitchWordHeard(word)) return false;
  const flat = said.replace(/\n/g, ' ');
  const pieces = word.text.replace(/\r\n?|\n/g, ' ').split(WILD);
  if (pieces.length < 2) {
    if (word.match === 'whole') return flat === pieces[0];
    return word.match === 'end' ? flat.endsWith(pieces[0]) : flat.includes(pieces[0]);
  }
  if (pieces.some((piece) => !flat.includes(piece))) return false;
  const ends = piecesEndingAt(pieces, said, flat, word.match === 'whole');
  return word.match === 'inside' ? ends.size > 0 : ends.has(flat.length);
}

/**
 * Every place in a line where pieces standing one after another may end, with only letters of one line
 * between each and the next: the first anywhere, or at the very start of the line where it has to be.
 */
function piecesEndingAt(pieces: readonly string[], said: string, flat: string, fromStart: boolean): Set<number> {
  let ends = new Set<number>();
  for (let at = flat.indexOf(pieces[0]); at >= 0; at = at < flat.length ? flat.indexOf(pieces[0], at + 1) : -1) {
    if (!fromStart || at === 0) ends.add(at + pieces[0].length);
  }
  for (const piece of pieces.slice(1)) {
    const next = new Set<number>();
    let reached = false;
    for (let at = 0; at <= flat.length; at++) {
      if (ends.has(at)) reached = true;
      if (reached && flat.startsWith(piece, at)) next.add(at + piece.length);
      if (said[at] === '\n') reached = false;
    }
    ends = next;
  }
  return ends;
}

/**
 * The places, among the words a switch listens for, of those a line is heard as, in the order they are
 * written, the line read as {@link heardTextOf} gives it. Of words written alike only the first that
 * fits is heard, as the same word is heard once in a line.
 */
export function wordsFitting(words: readonly Pick<SwitchWord, 'text' | 'match'>[], said: string): number[] {
  const heard = new Set<string>();
  const fitting: number[] = [];
  for (const [at, word] of words.entries()) {
    if (heard.has(word.text) || !wordFits(word, said)) continue;
    heard.add(word.text);
    fitting.push(at);
  }
  return fitting;
}
