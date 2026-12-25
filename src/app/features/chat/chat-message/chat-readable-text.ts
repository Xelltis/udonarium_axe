import { readableMessageText } from '@axe/application/chat/readable-message';
import { TranslateFn } from '@axe/application/i18n/translate.token';
import { withoutChatDecoration } from '@axe/domain/chat/chat-decoration';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { readingOf, RUBY_NOTATION } from '@axe/domain/chat/chat-ruby-notation';
import { vnBodyOf } from '@axe/domain/visual-novel/vn-emote';

/**
 * Whether the words of a line are kept from this reader: a secret roll is, until it is disclosed,
 * from everyone but the one who rolled it and those who may see what is hidden.
 */
export function isChatTextHidden(message: ChatMessage, canSeeHidden: boolean): boolean {
  return message.isSecret && !message.isSendFromSelf && !canSeeHidden;
}

/**
 * The words of a line that a reader may want in their own language, as plain text: what another person said, where
 * the reader may read it. Null for the reader's own lines, for what the app or a dice bot says, for a stamp and
 * for a line taken back.
 */
export function wordsToTranslate(message: ChatMessage, canSeeHidden: boolean, translate: TranslateFn): string | null {
  if (message.isSystemMessage || message.isSystem || message.isDicebot || message.isSendFromSelf) return null;
  if (message.sentStamp || message.isPseudoDeleted) return null;
  return readableChatText(message, isChatTextHidden(message, canSeeHidden), translate) || null;
}

/** The `\s` the chat writes a space as. */
const ESCAPED_SPACE = /\\s/g;

/**
 * The words of a line as this reader is shown them, as plain text, or nothing where they are kept
 * from the reader.
 *
 * A notice from the room is read in the reader's language. Ruby comes out as the words with their
 * reading after them in brackets, since plain text cannot set a reading over its words, and the
 * log saved from chat keeps the reading as well. The chat's decorations are left out.
 */
export function readableChatText(message: ChatMessage, hidden: boolean, translate: TranslateFn): string {
  if (hidden) return '';
  const text = readableMessageText(message, translate);
  return withoutChatDecoration(vnBodyOf(message.vnEmote, text))
    .replace(RUBY_NOTATION, (_, base: string, reading: string) => `${base}（${readingOf(reading)}）`)
    .replace(ESCAPED_SPACE, ' ')
    .trim();
}
