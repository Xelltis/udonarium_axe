import {
  buildChatSettingsMenu,
  type ChatSettingsMenuCallbacks,
} from '@axe/features/chat/chat-window/chat-settings-menu';

const translate = (key: string) => key;

function callbacks(called: string[]): ChatSettingsMenuCallbacks {
  return {
    onTabSetting: () => called.push('tab'),
    onDiceTableSetting: () => called.push('diceTable'),
    onChatSetting: () => called.push('chat'),
    onTogglePaletteUnderInput: () => called.push('palette'),
  };
}

describe('buildChatSettingsMenu()', () => {
  it('offers the settings of the tabs, the dice tables and the chat, and putting the palette under the input', () => {
    const menu = buildChatSettingsMenu(false, callbacks([]), translate);

    expect(menu.map((entry) => entry.name)).toEqual([
      'feature.chat.window.tabSetting',
      'feature.chat.window.diceTableSetting',
      'feature.chat.window.chatSetting',
      'feature.chat.window.showPaletteUnderInput',
    ]);
  });

  it('offers to take the palette away once it stands under the input', () => {
    const menu = buildChatSettingsMenu(true, callbacks([]), translate);

    expect(menu[3].name).toBe('feature.chat.window.hidePaletteUnderInput');
  });

  it('calls back for each, in the order offered', () => {
    const called: string[] = [];
    const menu = buildChatSettingsMenu(false, callbacks(called), translate);

    for (const entry of menu) entry.action?.();

    expect(called).toEqual(['tab', 'diceTable', 'chat', 'palette']);
  });
});
