import { TestBed } from '@angular/core/testing';
import { Network } from '@axe/core/network/network';
import { ObjectSerializer } from '@axe/core/sync/object-serializer';
import { ObjectStore } from '@axe/core/sync/object-store';
import { ChatLogExporter } from '@axe/domain/chat/chat-log-exporter';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { canSpeakInTab } from '@axe/domain/chat/chat-tab-permission';
import { SYSTEM_CHAT_TAB_IDENTIFIER, SYSTEM_CHAT_TAB_NAME } from '@axe/domain/chat/constants';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { ReloadCheck } from '@axe/domain/peer/reload-check';

describe('ChatTabList', () => {
  let store: ObjectStore;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    store = ObjectStore.instance;
    // Reset singleton
    ChatTabList.forget();
  });

  afterEach(() => {
    ChatTabList.forget();
  });

  describe('instance (singleton)', () => {
    it('returns the one instance', () => {
      const instance1 = ChatTabList.instance;
      const instance2 = ChatTabList.instance;
      expect(instance1).toBe(instance2);
    });

    it('identifies itself as the tab list', () => {
      expect(ChatTabList.instance.identifier).toBe('ChatTabList');
    });
  });

  describe('the defaults of the synchronised fields', () => {
    it('starts sending the system messages to the first tab', () => {
      expect(ChatTabList.instance.systemMessageTabIndex).toBe(0);
    });
  });

  describe('chatTabs', () => {
    it('starts empty', () => {
      expect(ChatTabList.instance.chatTabs).toEqual([]);
    });
  });

  describe('addChatTab()', () => {
    it('adds a tab by name', () => {
      const tab = ChatTabList.instance.addChatTab('テストタブ');
      expect(tab).toBeTruthy();
      expect(tab.name).toBe('テストタブ');
      expect(ChatTabList.instance.chatTabs).toHaveLength(1);
    });

    it('adds one it is given', () => {
      const tab = new ChatTab();
      tab.name = 'テスト';
      tab.initialize();
      ChatTabList.instance.addChatTab(tab);
      expect(ChatTabList.instance.chatTabs).toHaveLength(1);
    });

    it('adds one against an identifier', () => {
      const tab = ChatTabList.instance.addChatTab('タブ', 'custom-tab-id');
      expect(tab.identifier).toBe('custom-tab-id');
    });
  });

  describe('systemMessageTab', () => {
    it('returns nothing while there are no tabs', () => {
      expect(ChatTabList.instance.systemMessageTab).toBeFalsy();
    });

    it('returns the tab at an index', () => {
      ChatTabList.instance.addChatTab('メイン');
      ChatTabList.instance.addChatTab('サブ');
      ChatTabList.instance.systemMessageTabIndex = 1;
      expect(ChatTabList.instance.systemMessageTab!.name).toBe('サブ');
    });
  });

  describe('the portrait settings', () => {
    it('starts at the default height', () => {
      expect(ChatTabList.instance.portraitHeight).toBe(200);
    });

    it('starts at the default smallest size', () => {
      expect(ChatTabList.instance.minPortraitSize).toBe(100);
    });

    it('starts at the default largest', () => {
      expect(ChatTabList.instance.maxPortraitSize).toBe(500);
    });

    it('starts with the portrait outside the window', () => {
      expect(ChatTabList.instance.isPortraitInWindow).toBe(false);
    });
  });

  describe('simpleDispFlag', () => {
    it('starts with the simple time display off', () => {
      expect(ChatTabList.instance.simpleDispFlagTime).toBe(0);
    });

    it('takes the simple time display', () => {
      ChatTabList.instance.simpleDispFlagTime = 1;
      expect(ChatTabList.instance.simpleDispFlagTime).toBe(1);
    });

    it('starts with the simple user display off', () => {
      expect(ChatTabList.instance.simpleDispFlagUserId).toBe(0);
    });
  });

  describe('the system tab', () => {
    it('adds exactly one, under its own identifier', () => {
      const list = ChatTabList.instance;
      list.addChatTab('メイン');

      const system = list.ensureSystemTab();

      expect(system.isSystemTab).toBe(true);
      expect(list.ensureSystemTab()).toBe(system);
      expect(list.chatTabs.filter((tab) => tab.isSystemTab)).toHaveLength(1);
    });

    it('stays the system tab through a rename', () => {
      const list = ChatTabList.instance;
      const system = list.ensureSystemTab();
      system.name = 'お知らせ';

      // It is known by its identifier; known by its name, a rename would make it something else.
      expect(system.isSystemTab).toBe(true);
      expect(list.systemMessageTab).toBe(system);
    });

    it('sends the system messages to that tab', () => {
      const list = ChatTabList.instance;
      const main = list.addChatTab('メイン');
      const system = list.ensureSystemTab();
      list.systemMessageTabIndex = 0;

      // It wins over the tab named by number.
      expect(list.systemMessageTab).toBe(system);
      expect(list.systemMessageTab).not.toBe(main);
    });

    it('falls back to that number in a room that has none', () => {
      const list = ChatTabList.instance;
      list.addChatTab('メイン');
      const sub = list.addChatTab('サブ');
      list.systemMessageTabIndex = 1;

      expect(list.systemMessageTab).toBe(sub);
    });

    it('keeps it out of the conversation tabs', () => {
      const list = ChatTabList.instance;
      const main = list.addChatTab('メイン');
      list.ensureSystemTab();

      expect(list.spokenChatTabs).toEqual([main]);
    });

    it('leaves nobody able to speak in it', () => {
      const system = ChatTabList.instance.ensureSystemTab();

      expect(system.plCanSpeak).toBe(false);
      expect(system.guestCanSpeak).toBe(false);
      expect(system.plCanView).toBe(true);
      expect(canSpeakInTab(system, { role: PeerRole.GameMaster, userId: 'gm' })).toBe(false);
    });

    it('sets it right again when it has been made speakable', () => {
      const list = ChatTabList.instance;
      const system = list.ensureSystemTab();
      system.plCanSpeak = true;
      system.name = 'お知らせ';

      list.ensureSystemTab();

      expect(system.plCanSpeak).toBe(false);
      expect(system.name).toBe(SYSTEM_CHAT_TAB_NAME);
    });

    it('keeps it out of the room data', () => {
      const list = ChatTabList.instance;
      list.addChatTab('メイン');
      list.ensureSystemTab();

      const xml = list.toXml();

      expect(xml).toContain('name="メイン"');
      expect(xml).not.toContain(`name="${SYSTEM_CHAT_TAB_NAME}"`);
    });

    it('leaves exactly one of it after a room is loaded', () => {
      const reloadCheck = new ReloadCheck('ReloadCheck');
      reloadCheck.initialize();
      reloadCheck.reloadCheckStart(false);

      const list = ChatTabList.instance;
      list.addChatTab('メインタブ', 'MainTab');
      const system = list.ensureSystemTab();

      // Older room data gives its tabs no identifier, so each load builds them afresh.
      ObjectSerializer.instance.parseXml(
        '<chat-tab-list _systemMessageTabIndex="0">' +
          '<chat-tab name="Main" plCanView="true" plCanSpeak="true"></chat-tab>' +
          '<chat-tab name="Sub" plCanView="true" plCanSpeak="true"></chat-tab>' +
          '</chat-tab-list>'
      );

      const systemTabs = ChatTabList.instance.chatTabs.filter((tab) => tab.isSystemTab);
      expect(systemTabs).toHaveLength(1);
      expect(systemTabs[0]).toBe(system);
      expect(store.get(SYSTEM_CHAT_TAB_IDENTIFIER)).toBe(system);
      expect(ChatTabList.instance.chatTabs.map((tab) => tab.name)).toEqual(['Main', 'Sub', SYSTEM_CHAT_TAB_NAME]);
    });

    it('gathers the notices back into one tab from room data written while it was still exported', () => {
      const reloadCheck = new ReloadCheck('ReloadCheck');
      reloadCheck.initialize();
      reloadCheck.reloadCheckStart(false);

      const list = ChatTabList.instance;
      list.addChatTab('メインタブ', 'MainTab');
      list.ensureSystemTab();

      ObjectSerializer.instance.parseXml(
        '<chat-tab-list _systemMessageTabIndex="0">' +
          '<chat-tab name="Main"></chat-tab>' +
          `<chat-tab name="${SYSTEM_CHAT_TAB_NAME}"></chat-tab>` +
          '</chat-tab-list>'
      );

      expect(ChatTabList.instance.chatTabs.filter((tab) => tab.name === SYSTEM_CHAT_TAB_NAME)).toHaveLength(1);
      expect(ChatTabList.instance.systemMessageTab!.isSystemTab).toBe(true);
    });

    it('gathers those notices in the order they were saved, the ones said at the same moment too', () => {
      const reloadCheck = new ReloadCheck('ReloadCheck');
      reloadCheck.initialize();
      reloadCheck.reloadCheckStart(false);
      ChatTabList.instance.addChatTab('メインタブ', 'MainTab');
      ChatTabList.instance.ensureSystemTab();
      const notices = ['一', '二', '三', '四'].map((number) => `お知らせ${number}`);
      let place = 1;
      const drawn = vi.spyOn(Math, 'random').mockImplementation(() => (place *= 0.9));

      ObjectSerializer.instance.parseXml(
        '<chat-tab-list _systemMessageTabIndex="0">' +
          '<chat-tab name="Main"></chat-tab>' +
          `<chat-tab name="${SYSTEM_CHAT_TAB_NAME}">` +
          notices.map((notice) => `<chat from="System" name="System" timestamp="1000">${notice}</chat>`).join('') +
          '</chat-tab>' +
          '</chat-tab-list>'
      );
      drawn.mockRestore();

      const gathered = ChatTabList.instance.systemMessageTab!.chatMessages.map((line) => line.text);
      expect(gathered.filter((text) => notices.includes(text))).toEqual(notices);
    });

    it('says the tabs and lines coming back under the names just taken away are coming back, before they come', () => {
      const reloadCheck = new ReloadCheck('ReloadCheck');
      reloadCheck.initialize();
      reloadCheck.reloadCheckStart(false);
      ChatTabList.instance.addChatTab('メインタブ', 'MainTab');
      ChatTabList.instance.ensureSystemTab();
      const internals = Network.instance as unknown as { connection: unknown; sendQueue(): void };
      const send = vi.fn();
      internals.connection = { send };
      try {
        internals.sendQueue();
        send.mockClear();

        ObjectSerializer.instance.parseXml(
          '<chat-tab-list _systemMessageTabIndex="0"><chat-tab identifier="MainTab" name="Main">' +
            '<chat identifier="line-1" from="u" name="n" timestamp="5">hello</chat></chat-tab></chat-tab-list>'
        );
        for (let i = 0; i < 5; i++) internals.sendQueue();

        const events = send.mock.calls.flatMap(
          (call) => call[0] as { eventName: string; data: { identifier?: string; identifiers?: string[] } }[]
        );
        const deleted = events.findIndex(
          (e) => e.eventName === 'DELETE_GAME_OBJECT' && e.data.identifier === 'MainTab'
        );
        const told = events.findIndex((e) => e.eventName === 'FORGET_DELETED_OBJECTS');
        const made = events.findIndex((e) => e.eventName === 'UPDATE_GAME_OBJECT' && e.data.identifier === 'MainTab');
        expect(events[told]?.data.identifiers).toEqual(expect.arrayContaining(['MainTab', 'line-1']));
        expect(deleted).toBeLessThan(told);
        expect(told).toBeLessThan(made);
      } finally {
        internals.connection = null;
      }
    });

    it('gives the tabs and lines a load brings back under the names just taken away a version past theirs', () => {
      const reloadCheck = new ReloadCheck('ReloadCheck');
      reloadCheck.initialize();
      reloadCheck.reloadCheckStart(false);
      const main = ChatTabList.instance.addChatTab('メインタブ', 'MainTab');
      ChatTabList.instance.ensureSystemTab();
      const line = ObjectSerializer.instance.parseXml(
        '<chat identifier="line-1" from="u" name="n" timestamp="5">hello</chat>'
      )!;
      main.appendChild(line as ChatTab['children'][number]);
      for (let i = 0; i < 5; i++) {
        main.name = `メインタブ${i}`;
        line.update();
      }
      const tabBefore = main.version;
      const lineBefore = line.version;

      ObjectSerializer.instance.parseXml(
        '<chat-tab-list _systemMessageTabIndex="0"><chat-tab identifier="MainTab" name="Main">' +
          '<chat identifier="line-1" from="u" name="n" timestamp="5">hello</chat></chat-tab></chat-tab-list>'
      );

      expect(store.get('MainTab')).not.toBe(main);
      expect(store.get('MainTab')!.version).toBeGreaterThan(tabBefore);
      expect(store.get('line-1')!.version).toBeGreaterThan(lineBefore);
    });

    it('leaves a tab of the room named like the system tab alone, as only old room data carried that one', () => {
      const reloadCheck = new ReloadCheck('ReloadCheck');
      reloadCheck.initialize();
      reloadCheck.reloadCheckStart(false);
      ChatTabList.instance.ensureSystemTab();

      ObjectSerializer.instance.parseXml(
        '<chat-tab-list _systemMessageTabIndex="0">' +
          `<chat-tab identifier="user-tab" name="${SYSTEM_CHAT_TAB_NAME}"><chat identifier="u-1" from="u">x</chat></chat-tab>` +
          '</chat-tab-list>'
      );

      const kept = store.get<ChatTab>('user-tab');
      expect(kept).toBeInstanceOf(ChatTab);
      expect(kept!.chatMessages.map((message) => message.identifier)).toEqual(['u-1']);
      expect(ChatTabList.instance.chatTabs.filter((tab) => tab.isSystemTab)).toHaveLength(1);
    });

    it('survives the same room data being loaded twice over', () => {
      const reloadCheck = new ReloadCheck('ReloadCheck');
      reloadCheck.initialize();
      reloadCheck.reloadCheckStart(false);

      ChatTabList.instance.addChatTab('メインタブ', 'MainTab');
      ChatTabList.instance.ensureSystemTab();

      const roomXml = '<chat-tab-list _systemMessageTabIndex="0"><chat-tab name="Main"></chat-tab></chat-tab-list>';
      ObjectSerializer.instance.parseXml(roomXml);
      ObjectSerializer.instance.parseXml(roomXml);

      const tabs = ChatTabList.instance.chatTabs;
      expect(tabs.map((tab) => tab.name)).toEqual(['Main', SYSTEM_CHAT_TAB_NAME]);
      for (const tab of tabs) expect(store.get(tab.identifier)).toBe(tab);
    });

    it('keeps it out of an export of every tab', () => {
      const list = ChatTabList.instance;
      const main = list.addChatTab('メイン');
      const system = list.ensureSystemTab();
      main.addMessage({ from: 'alice', text: '会話の行', timestamp: 1, tag: '', name: 'アリス', imageIdentifier: '' });
      system.addMessage({
        from: 'System',
        text: '退室の知らせ',
        timestamp: 2,
        tag: 'system-message',
        name: 'システム',
        imageIdentifier: '',
      });

      const html = ChatLogExporter.exportAllTabsHtml(list.chatTabs, 0);
      expect(html).toContain('会話の行');
      expect(html).not.toContain('退室の知らせ');
    });
  });
});
