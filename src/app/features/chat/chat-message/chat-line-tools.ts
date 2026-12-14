import { TranslateFn } from '@axe/application/i18n/translate.token';
import type { ChatToolName } from '@axe/domain/ui/menu-command';
import {
  type ChatMessageMenuState,
  TARGET_NUMBER_PIN_KEYS,
} from '@axe/features/chat/chat-message/chat-message-context-menu';

/** One chat tool as the toolbar over a line draws it: its mark, what it is called, and what pressing it does. */
export interface ChatToolButton {
  /** The entry of the arrangement it stands for, which tells two entries of one tool apart. */
  readonly id: string;
  readonly tool: ChatToolName;
  /** What the tests reach the button by, after `chat-message-action-`. */
  readonly testId: string;
  readonly icon: string;
  readonly title: string;
  /** The kind of thing the press opens, for the screen reader, where it opens one. */
  readonly popup?: 'menu' | 'listbox';
  /** Whether the button warns of what it does, as deleting does. */
  readonly danger?: boolean;
  readonly press: (event: MouseEvent) => void;
}

/**
 * What the buttons over a line are worked out from and what they do. Each answer is asked only by the
 * tool that needs it, so a toolbar follows only what the tools arranged on it read.
 */
export interface ChatToolLine {
  /** Whether the line can be replied to, quoted or made into a note. */
  canInteract(): boolean;
  /** Whether a stamp may be put on the line. */
  canReact(): boolean;
  /** Whether the reader may mark the line with one kind of mark or the other. */
  canBookmark(): boolean;
  /** The words of the line as the reader is shown them; empty where they are kept from the reader. */
  text(): string;
  canShareAsMemo(): boolean;
  canShowInTicker(): boolean;
  /** Whether the line may be set as its tab's number to beat, or taken off as that; null where neither. */
  targetNumberPin(): ChatMessageMenuState['targetNumberPin'];
  /** Whether earlier wordings of the line were kept, and whether they are open under it. */
  hasHistory(): boolean;
  isHistoryOpen(): boolean;
  /** Whether the line answers or quotes another one the reader is shown, to be followed back to. */
  hasOriginal(): boolean;
  /** Whether the pencil is offered on the line. */
  canChange(): boolean;
  /** Whether the reader may delete the line, leaving it in the log. */
  canPseudoDelete(): boolean;
  reply(): void;
  quote(): void;
  /** Opens the stamps under what was pressed. */
  react(anchor: EventTarget | null): void;
  /** Opens the choice of the room's mark and the reader's own under the button pressed. */
  openBookmarks(event: MouseEvent): void;
  copyText(text: string): void;
  shareAsMemo(): void;
  showInTicker(): void;
  toggleTargetNumberPin(): void;
  toggleHistory(): void;
  /** Scrolls the log to the line this one answers or quotes. */
  jumpToOriginal(): void;
  edit(): void;
  pseudoDelete(): void;
}

/** A chat tool as a button over a line, or null where the reader may not do that with the line. */
export function chatToolButtonOf(
  tool: ChatToolName,
  line: ChatToolLine,
  t: TranslateFn
): Omit<ChatToolButton, 'icon' | 'id'> | null {
  switch (tool) {
    case 'reply':
      return line.canInteract()
        ? { tool, testId: 'reply', title: t('feature.chat.message.reply'), press: () => line.reply() }
        : null;
    case 'quote':
      return line.canInteract()
        ? { tool, testId: 'quote', title: t('feature.chat.message.quote'), press: () => line.quote() }
        : null;
    case 'react':
      return line.canReact()
        ? {
            tool,
            testId: 'react',
            title: t('feature.chat.message.react'),
            popup: 'listbox',
            press: (event) => line.react(event.currentTarget),
          }
        : null;
    case 'bookmark':
      return line.canBookmark()
        ? {
            tool,
            testId: 'bookmark',
            title: t('feature.chat.message.bookmarks.button'),
            popup: 'menu',
            press: (event) => line.openBookmarks(event),
          }
        : null;
    case 'copyText': {
      const text = line.text();
      return text.length > 0
        ? { tool, testId: 'copy', title: t('feature.chat.message.copyText'), press: () => line.copyText(text) }
        : null;
    }
    case 'shareAsMemo':
      return line.canInteract() && line.canShareAsMemo()
        ? { tool, testId: 'memo', title: t('feature.chat.message.shareAsMemo'), press: () => line.shareAsMemo() }
        : null;
    case 'ticker':
      return line.canShowInTicker()
        ? { tool, testId: 'ticker', title: t('feature.chat.message.ticker'), press: () => line.showInTicker() }
        : null;
    case 'targetNumber': {
      const pin = line.targetNumberPin();
      return pin
        ? {
            tool,
            testId: 'target-number',
            title: t(`feature.chat.message.${TARGET_NUMBER_PIN_KEYS[pin]}`),
            press: () => line.toggleTargetNumberPin(),
          }
        : null;
    }
    case 'history':
      return line.hasHistory()
        ? {
            tool,
            testId: 'history',
            title: t(`feature.chat.message.history.${line.isHistoryOpen() ? 'close' : 'open'}`),
            press: () => line.toggleHistory(),
          }
        : null;
    case 'original':
      return line.hasOriginal()
        ? {
            tool,
            testId: 'original',
            title: t('feature.chat.message.jumpToOriginal'),
            press: () => line.jumpToOriginal(),
          }
        : null;
    case 'edit':
      return line.canChange()
        ? { tool, testId: 'edit', title: t('feature.chat.message.edit'), press: () => line.edit() }
        : null;
    case 'delete':
      return line.canPseudoDelete()
        ? {
            tool,
            testId: 'delete',
            title: t('feature.chat.message.deleteLine'),
            danger: true,
            press: () => line.pseudoDelete(),
          }
        : null;
  }
}
