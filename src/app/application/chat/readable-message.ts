import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TranslateFn } from '@axe/application/i18n/translate.token';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import type { ReadsLine } from '@axe/domain/chat/speech-bubble';

/**
 * What a line says, in the reader's own language.
 *
 * What the room says of itself - a log cleared, somebody arriving - is kept as a key and its
 * parts rather than as words, so that everyone reads it in their own language, and so is what a
 * piece is made to say of what its player did, such as answering a roll call. Anything showing a
 * line has to look the words up, or it shows the key.
 */
export function readableMessageText(message: ChatMessage | null | undefined, translate: TranslateFn): string {
  return readsLinesIn(translate)(message?.text ?? '');
}

/**
 * How the words of any line are read by this reader, for what cuts them short or takes them apart
 * before they are shown: it has to be given them read, as a key cut short can no longer be looked up.
 */
export function readsLinesIn(translate: TranslateFn): ReadsLine {
  return (text) => decodeI18nMessage(text, translate);
}

/** The name a line is spoken under, read the same way. */
export function readableMessageName(message: ChatMessage | null | undefined, translate: TranslateFn): string {
  const name = message?.name ?? '';
  return message?.isSystemMessage ? decodeI18nMessage(name, translate) : name;
}
