import { TranslateFn } from '@axe/application/i18n/translate.token';
import { ContextMenuAction } from '@axe/application/ui/context-menu.service';

export interface ChatTabMenuCallbacks {
  onToggleStream: () => void;
}

/** What can be done with a tab itself, as opposed to what is said in it, the tab named as the reader is shown it. */
export function buildChatTabContextMenu(
  tabName: string,
  isStreamOpen: boolean,
  callbacks: ChatTabMenuCallbacks,
  t: TranslateFn
): ContextMenuAction[] {
  return [
    {
      name: isStreamOpen ? t('feature.chat.stream.close') : t('feature.chat.stream.open', { name: tabName }),
      action: () => callbacks.onToggleStream(),
    },
  ];
}
