import { chatToolButtonOf, ChatToolLine } from '@axe/features/chat/chat-message/chat-line-tools';

const translate = (key: string) => key;

function line(partial: Partial<ChatToolLine> = {}): ChatToolLine {
  return {
    canInteract: vi.fn(() => true),
    canReact: vi.fn(() => true),
    canBookmark: vi.fn(() => true),
    text: vi.fn(() => 'こんにちは'),
    canShareAsMemo: vi.fn(() => true),
    canShowInTicker: vi.fn(() => true),
    targetNumberPin: vi.fn(() => null),
    hasHistory: vi.fn(() => true),
    isHistoryOpen: vi.fn(() => false),
    hasOriginal: vi.fn(() => true),
    canChange: vi.fn(() => true),
    canPseudoDelete: vi.fn(() => true),
    reply: vi.fn(),
    quote: vi.fn(),
    react: vi.fn(),
    openBookmarks: vi.fn(),
    copyText: vi.fn(),
    shareAsMemo: vi.fn(),
    showInTicker: vi.fn(),
    toggleTargetNumberPin: vi.fn(),
    toggleHistory: vi.fn(),
    jumpToOriginal: vi.fn(),
    edit: vi.fn(),
    pseudoDelete: vi.fn(),
    ...partial,
  };
}

const press = (event: Partial<MouseEvent> = {}) => event as MouseEvent;

describe('chatToolButtonOf', () => {
  it('asks only what the tool it makes a button for needs', () => {
    const asked = line();
    chatToolButtonOf('reply', asked, translate);
    expect(asked.canInteract).toHaveBeenCalled();
    for (const other of [
      asked.canReact,
      asked.canBookmark,
      asked.text,
      asked.canShareAsMemo,
      asked.canShowInTicker,
      asked.targetNumberPin,
      asked.hasHistory,
      asked.hasOriginal,
      asked.canChange,
      asked.canPseudoDelete,
    ]) {
      expect(other).not.toHaveBeenCalled();
    }
  });

  it('makes no button where the reader may not do that with the line', () => {
    const shut = line({
      canInteract: () => false,
      canReact: () => false,
      canBookmark: () => false,
      text: () => '',
      canShowInTicker: () => false,
      hasHistory: () => false,
      hasOriginal: () => false,
      canChange: () => false,
      canPseudoDelete: () => false,
    });
    for (const tool of [
      'reply',
      'quote',
      'react',
      'bookmark',
      'copyText',
      'shareAsMemo',
      'ticker',
      'targetNumber',
      'history',
      'original',
      'edit',
      'delete',
    ] as const) {
      expect(chatToolButtonOf(tool, shut, translate)).toBeNull();
    }
  });

  it('offers the note only to a reader who may both answer the line and make things on the table', () => {
    expect(chatToolButtonOf('shareAsMemo', line({ canShareAsMemo: () => false }), translate)).toBeNull();
    expect(chatToolButtonOf('shareAsMemo', line({ canInteract: () => false }), translate)).toBeNull();
    expect(chatToolButtonOf('shareAsMemo', line(), translate)?.testId).toBe('memo');
  });

  it('copies the words the line showed as the button was made', () => {
    const copied = line();
    chatToolButtonOf('copyText', copied, translate)!.press(press());
    expect(copied.copyText).toHaveBeenCalledWith('こんにちは');
  });

  it('opens the stamps and the marks under the button pressed', () => {
    const opened = line();
    const button = document.createElement('button');
    chatToolButtonOf('react', opened, translate)!.press(press({ currentTarget: button }));
    expect(opened.react).toHaveBeenCalledWith(button);
    const event = press({ currentTarget: button });
    chatToolButtonOf('bookmark', opened, translate)!.press(event);
    expect(opened.openBookmarks).toHaveBeenCalledWith(event);
  });

  it('names the history button by whether the history is open', () => {
    expect(chatToolButtonOf('history', line(), translate)?.title).toBe('feature.chat.message.history.open');
    expect(chatToolButtonOf('history', line({ isHistoryOpen: () => true }), translate)?.title).toBe(
      'feature.chat.message.history.close'
    );
  });

  it('names the number-to-beat button by what pressing it does to the line', () => {
    expect(chatToolButtonOf('targetNumber', line({ targetNumberPin: () => 'pin' }), translate)?.title).toBe(
      'feature.chat.message.pinTargetNumber'
    );
    expect(chatToolButtonOf('targetNumber', line({ targetNumberPin: () => 'unpin' }), translate)?.title).toBe(
      'feature.chat.message.unpinTargetNumber'
    );
  });

  it('marks deleting as a button that warns, which asks before it deletes', () => {
    const deleting = line();
    const button = chatToolButtonOf('delete', deleting, translate)!;
    expect(button.danger).toBe(true);
    button.press(press());
    expect(deleting.pseudoDelete).toHaveBeenCalled();
  });
});
