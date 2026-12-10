import { TranslateFn } from '@axe/application/i18n/translate.token';
import { ContextMenuAction } from '@axe/application/ui/context-menu.service';

/** What the chat's settings menu does, each by a call back to the window. */
export interface ChatSettingsMenuCallbacks {
  readonly onTabSetting: () => void;
  readonly onDiceTableSetting: () => void;
  readonly onChatSetting: () => void;
  readonly onTogglePaletteUnderInput: () => void;
}

/**
 * The chat's settings, as the button in the head of a docked chat opens them: the settings of its
 * tabs, of its dice tables and of the chat, and putting the speaker's palette under the input, or
 * taking it away where it is there. A floating chat offers the same from the row of its tabs.
 */
export function buildChatSettingsMenu(
  paletteUnderInput: boolean,
  callbacks: ChatSettingsMenuCallbacks,
  t: TranslateFn
): ContextMenuAction[] {
  return [
    { name: t('feature.chat.window.tabSetting'), action: () => callbacks.onTabSetting() },
    { name: t('feature.chat.window.diceTableSetting'), action: () => callbacks.onDiceTableSetting() },
    { name: t('feature.chat.window.chatSetting'), action: () => callbacks.onChatSetting() },
    {
      name: t(
        paletteUnderInput ? 'feature.chat.window.hidePaletteUnderInput' : 'feature.chat.window.showPaletteUnderInput'
      ),
      action: () => callbacks.onTogglePaletteUnderInput(),
    },
  ];
}
