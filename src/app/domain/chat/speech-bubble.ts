/**
 * What a character's line looks like in the bubble over its piece: which lines get one, the words
 * it shows, and how long it stays.
 *
 * A bubble is for what a character says aloud on the table. A line kept from some of the room, a
 * notice from the tool, and a line the tool answered as a command (a roll, a resource change) are
 * not speech, and get none.
 */
import { toGraphemes } from '@axe/core/util/graphemes';
import { withoutChatDecoration } from '@axe/domain/chat/chat-decoration';
import type { ChatMessage } from '@axe/domain/chat/chat-message';
import { RUBY_NOTATION } from '@axe/domain/chat/chat-ruby-notation';
import { withInlineStampsAsSpaces } from '@axe/domain/chat/inline-stamp';

/** The most letters a bubble shows before it cuts the words short. */
export const SPEECH_BUBBLE_MAX_LETTERS = 80;
/** The most lines a bubble shows before it cuts the words short. */
export const SPEECH_BUBBLE_MAX_LINES = 4;
/** The most bubbles shown at once; past it the one shown longest gives way. */
export const SPEECH_BUBBLE_LIMIT = 8;

const BASE_MS = 3000;
const PER_LETTER_MS = 90;
const MAX_MS = 9000;
const STAMP_MS = 4000;

/** The mark put where the words were cut short. */
const CUT_SHORT = '…';

const QUOTED = /「([^「」]*)」/g;

/**
 * How the words of a line are read by whoever it is shown to: a line may be kept as a key to be looked
 * up in the reader's own language rather than as words.
 */
export type ReadsLine = (text: string) => string;

/** What a bubble shows: the words, and the stamp sent with them, either of which may be missing. */
export interface SpeechBubbleContent {
  readonly text: string;
  readonly stamp: string | null;
}

function cutShort(text: string): string {
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  let budget = SPEECH_BUBBLE_MAX_LETTERS;
  let cut = lines.length > SPEECH_BUBBLE_MAX_LINES;
  const kept: string[] = [];
  for (const line of lines.slice(0, SPEECH_BUBBLE_MAX_LINES)) {
    const letters = toGraphemes(line);
    if (letters.length > budget) {
      kept.push(letters.slice(0, budget).join(''));
      cut = true;
      break;
    }
    kept.push(line);
    budget -= letters.length;
    if (budget <= 0 && kept.length < lines.length) {
      cut = true;
      break;
    }
  }
  return kept.join('\n') + (cut ? CUT_SHORT : '');
}

/** A line with the chat's decorations left out and ruby read as the words it sits on. */
function plainOf(text: string): string {
  return withoutChatDecoration(`${text ?? ''}`.replace(/\r\n?/g, '\n')).replace(RUBY_NOTATION, '$1');
}

/** What a plain line puts inside 「」, each quote apart, the empty ones left out. */
function quotesIn(plain: string): string[] {
  return [...plain.matchAll(QUOTED)].map((match) => match[1].trim()).filter((said) => said.length > 0);
}

/**
 * The words of a line as a bubble shows them: what is inside 「」 where the line quotes anything,
 * the whole line otherwise, with ruby read as the words it sits on, the chat's decorations left out,
 * and cut short past {@link SPEECH_BUBBLE_MAX_LETTERS} letters or {@link SPEECH_BUBBLE_MAX_LINES} lines.
 */
export function speechTextOf(text: string): string {
  const plain = plainOf(text);
  const quoted = quotesIn(plain);
  return cutShort(quoted.length > 0 ? quoted.join('\n') : plain);
}

/**
 * The last thing a line says: the last of what it puts inside 「」, or the whole line where it quotes
 * nothing, read as {@link speechTextOf} reads it but never cut short, with the stamps put inside it
 * left out.
 */
export function lastSaidOf(text: string): string {
  const plain = plainOf(withInlineStampsAsSpaces(`${text ?? ''}`));
  return quotesIn(plain).at(-1) ?? plain.trim();
}

/**
 * The words of the tool's answer to a roll as a balloon shows them: the whole answer, what it quotes
 * and all, since the result is what it says, with the chat's decorations left out, and cut short as
 * a line's words are.
 */
export function rollAnswerTextOf(text: string): string {
  return cutShort(withoutChatDecoration(`${text ?? ''}`.replace(/\r\n?/g, '\n')));
}

/**
 * Whether a line could be said aloud on the table: said to everyone, in the open, by someone
 * rather than by the tool, and still standing. Whether its tab may be read and whether the tool
 * answered it are asked apart.
 */
export function isSpeechLine(message: ChatMessage): boolean {
  return !(
    message.isDirect ||
    message.isSecret ||
    message.isSystem ||
    message.isSystemMessage ||
    message.isSystemToPL ||
    message.isPseudoDeleted ||
    message.isOutOfStory
  );
}

/** What the bubble for a line shows, or null where it would show nothing. */
export function speechBubbleContentOf(message: ChatMessage, read: ReadsLine): SpeechBubbleContent | null {
  const stamp = message.sentStamp;
  const text = speechTextOf(read(stamp ? message.saidWithStamp : `${message.text ?? ''}`));
  if (!stamp && text.length < 1) return null;
  return { text, stamp };
}

/** How long a bubble stays: longer for more words, a stamp alone a little longer than a word. */
export function speechBubbleDurationMs(content: SpeechBubbleContent): number {
  const letters = toGraphemes(content.text.replace(/\n/g, '')).length;
  const forWords = letters > 0 ? Math.min(MAX_MS, BASE_MS + letters * PER_LETTER_MS) : 0;
  return content.stamp ? Math.max(STAMP_MS, forWords) : forWords;
}

/** One line, by where it was said, who said it and when. */
export function speechLineKey(tabIdentifier: string, from: string, timestamp: number): string {
  return `${tabIdentifier}\n${from}\n${timestamp}`;
}

/**
 * The lines a notice from the tool answers, where it is an answer: the tool posts its answer to a
 * roll one moment after the line and its answer to a resource change two after, under the name
 * of whoever said it. Empty for anything else.
 */
export function answeredLineKeys(message: ChatMessage): string[] {
  const asker = `${message.originFrom ?? ''}`;
  if (!message.isSystem || asker.length < 1) return [];
  const tab = message.tabIdentifier;
  return [1, 2].map((after) => speechLineKey(tab, asker, message.timestamp - after));
}
