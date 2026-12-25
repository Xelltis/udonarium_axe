import type { TranslateFn } from '@axe/application/i18n/translate.token';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { wordsToTranslate } from '@axe/features/chat/chat-message/chat-readable-text';

const plainly: TranslateFn = (key) => key;

function said(fields: Partial<Record<keyof ChatMessage, unknown>>): ChatMessage {
  return Object.create(
    { text: '', vnEmote: '', sentStamp: '', isSendFromSelf: false },
    Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, { value }]))
  ) as ChatMessage;
}

describe('wordsToTranslate', () => {
  it('gives what another person said, without the notation it was written in', () => {
    expect(wordsToTranslate(said({ text: '**Open** the |gate《ge:t》' }), false, plainly)).toBe(
      'Open the gate（ge:t）'
    );
  });

  it.each([
    ['of the reader’s own', { isSendFromSelf: true }],
    ['of a dice bot', { isDicebot: true }],
    ['of the app', { isSystemMessage: true }],
    ['that is a stamp', { sentStamp: 'sfx-1' }],
    ['taken back', { isPseudoDeleted: true }],
    ['with no words', { text: '  ' }],
  ])('gives nothing for a line %s', (_, fields) => {
    expect(wordsToTranslate(said({ text: 'Open the gate', ...fields }), false, plainly)).toBeNull();
  });

  it('keeps a sealed line from one who may not read it, and gives it to one who may', () => {
    const sealed = said({ text: 'Open the gate', isSecret: true });

    expect(wordsToTranslate(sealed, false, plainly)).toBeNull();
    expect(wordsToTranslate(sealed, true, plainly)).toBe('Open the gate');
  });
});
