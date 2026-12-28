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
  };
}

describe('buildChatSettingsMenu()', () => {
  it('offers the settings of the tabs, the dice tables and the chat', () => {
    const menu = buildChatSettingsMenu(callbacks([]), translate);

    expect(menu.map((entry) => entry.name)).toEqual([
      'feature.chat.window.tabSetting',
      'feature.chat.window.diceTableSetting',
      'feature.chat.window.chatSetting',
    ]);
  });

  it('calls back for each, in the order offered', () => {
    const called: string[] = [];
    const menu = buildChatSettingsMenu(callbacks(called), translate);

    for (const entry of menu) entry.action?.();

    expect(called).toEqual(['tab', 'diceTable', 'chat']);
  });
});
