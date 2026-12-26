import { readFileSync } from 'node:fs';

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { ChatPreferencesService } from '@axe/application/chat/chat-preferences.service';
import { ChatTranslationService } from '@axe/application/chat/chat-translation.service';
import { SaveDataService } from '@axe/application/file/save-data.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import {
  CHAT_LOG_PREVIEW_LIMIT,
  ChatLogPreviewComponent,
} from '@axe/features/chat/chat-log-preview/chat-log-preview.component';
import { beMyself } from '@axe/testing/peer-context-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { TranslocoService } from '@jsverse/transloco';

describe('ChatLogPreviewComponent', () => {
  let fixture: ComponentFixture<ChatLogPreviewComponent>;
  let component: ChatLogPreviewComponent;
  let saveData: SaveDataService;
  const tabs: ChatTab[] = [];

  function addTab(name: string, lines: number): ChatTab {
    const tab = ChatTabList.instance.addChatTab(name);
    for (let i = 0; i < lines; i++) {
      tab.addMessage({
        from: 'someone',
        name: '誰か',
        text: `line-${String(i).padStart(3, '0')}`,
        timestamp: 1000 + i,
      });
    }
    tabs.push(tab);
    return tab;
  }

  async function shown(): Promise<string> {
    fixture.detectChanges();
    await vi.waitFor(() => expect(component.html()).not.toBe(''));
    return component.html();
  }

  beforeEach(() => {
    localStorage.removeItem(STORAGE_KEYS.chatLogStyle);
    localStorage.removeItem(STORAGE_KEYS.chatLogOmitDeleted);
    localStorage.removeItem(STORAGE_KEYS.chatPreferences);
    TestBed.configureTestingModule({ imports: [ChatLogPreviewComponent], providers: [...TEST_PROVIDERS] });
    saveData = TestBed.inject(SaveDataService);
    vi.spyOn(saveData, 'prepareChatLogImages').mockResolvedValue({ resolver: () => '', registryScript: '' });
    fixture = TestBed.createComponent(ChatLogPreviewComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    for (const tab of tabs.splice(0)) tab.destroy();
    localStorage.removeItem(STORAGE_KEYS.chatLogStyle);
    localStorage.removeItem(STORAGE_KEYS.chatLogOmitDeleted);
    vi.restoreAllMocks();
  });

  it('shows the tab in the style picked, and keeps the choice', async () => {
    component.tab.set(addTab('メイン', 3));
    component.choose('neon');

    const html = await shown();

    expect(html).toContain('data-style="neon"');
    expect(html).toContain('line-002');
    expect(component.style()).toBe('neon');
    expect(localStorage.getItem(STORAGE_KEYS.chatLogStyle)).toBe('neon');
  });

  describe('the translations of its lines', () => {
    const tick = () =>
      (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(
        '[data-testid="chat-log-preview-translate"]'
      );

    it('are offered only to a reader who is shown them in the chat', async () => {
      component.tab.set(addTab('メイン', 1));
      await shown();
      expect(tick()).toBeNull();
    });

    it('are written under each line once asked for, in the preview and in the log saved', async () => {
      beMyself('me');
      TestBed.inject(ChatPreferencesService).setTranslate(true);
      vi.spyOn(TestBed.inject(ChatTranslationService), 'translate').mockImplementation(({ text }) =>
        Promise.resolve(`${text} を訳した文`)
      );
      const save = vi.spyOn(saveData, 'saveChatLog').mockResolvedValue(undefined);
      const tab = addTab('メイン', 2);
      component.tab.set(tab);
      expect(await shown()).not.toContain('を訳した文');

      tick()!.click();
      fixture.detectChanges();
      await vi.waitFor(() => expect(component.html()).toContain('line-001 を訳した文'));

      await component.save();
      const { translationOf } = save.mock.calls[0][4]!;
      expect(translationOf!(tab.chatMessages[0].identifier)).toBe('line-000 を訳した文');
    });
  });

  it('follows another pick without loading the tab again', async () => {
    component.tab.set(addTab('メイン', 1));
    await shown();

    component.choose('washi');

    expect(component.html()).toContain('data-style="washi"');
    expect(saveData.prepareChatLogImages).toHaveBeenCalledOnce();
  });

  it('keeps to the latest lines of a long tab and says so', async () => {
    component.tab.set(addTab('メイン', CHAT_LOG_PREVIEW_LIMIT + 10));
    component.choose('messenger');

    const html = await shown();

    expect(html).not.toContain('line-009');
    expect(html).toContain('line-010');
    expect(html).toContain(`line-0${CHAT_LOG_PREVIEW_LIMIT + 9}`);
    expect(component.note()).not.toBe('');
  });

  it('shows a sample conversation for a tab that holds nothing', async () => {
    component.tab.set(addTab('空', 0));
    component.choose('parchment');

    const html = await shown();

    expect(html).toContain('<article');
    expect(html).toContain('class="msg roll crit"');
    expect(component.note()).not.toBe('');
  });

  it('shows every tab together when asked to', async () => {
    addTab('一つ目', 1);
    component.tab.set(addTab('二つ目', 1));
    component.choose('neon');
    component.chooseScope('all');

    const html = await shown();

    expect(html).toContain('class="tabs"');
    expect(html).toContain('<span class="tg">一つ目</span>');
  });

  it('shows plain text as the words it is saved as, not as a page', async () => {
    component.tab.set(addTab('メイン', 2));
    component.choose('text');

    const text = await shown();
    fixture.detectChanges();

    expect(text).toContain('誰か：line-001');
    expect(text).not.toContain('<html');
    const shownText = fixture.nativeElement.querySelector('[data-testid="chat-log-preview-text"]') as HTMLElement;
    expect(shownText.textContent).toBe(text);
    expect(fixture.nativeElement.querySelector('[data-testid="chat-log-preview-frame"]')).toBeNull();
  });

  it('saves the whole tab in the style on show', async () => {
    const tab = addTab('メイン', CHAT_LOG_PREVIEW_LIMIT + 10);
    component.tab.set(tab);
    component.choose('eerie');
    const spy = vi.spyOn(saveData, 'saveChatLog').mockResolvedValue(undefined);

    await component.save();

    expect(spy).toHaveBeenCalledWith('eerie', 'tab', [tab], 'メイン', { omitDeleted: false });
  });

  describe('a deleted line', () => {
    beforeEach(() => beMyself('me'));

    function tabWithDeletedLine(): ChatTab {
      const tab = addTab('メイン', 0);
      tab.addMessage({ from: 'me', name: '自分', text: '残す発言', timestamp: 1000 });
      tab.addMessage({ from: 'someone', name: '誰か', text: '消した発言', timestamp: 2000 }).pseudoDelete(3000);
      return tab;
    }

    it('is in the log until the reader asks for it to be left out', async () => {
      component.tab.set(tabWithDeletedLine());

      const html = await shown();

      expect(html).toContain('消した発言');
      expect(html).toContain('(削除済)');
    });

    it('is left out of the preview and the save once the reader asks', async () => {
      const tab = tabWithDeletedLine();
      component.tab.set(tab);
      component.setOmitDeleted(true);

      const html = await shown();
      expect(html).toContain('残す発言');
      expect(html).not.toContain('消した発言');

      const spy = vi.spyOn(saveData, 'saveChatLog').mockResolvedValue(undefined);
      await component.save();
      expect(spy.mock.calls[0][4]).toEqual({ omitDeleted: true });
    });
  });

  it('saves every tab when they are all on show', async () => {
    component.tab.set(addTab('メイン', 1));
    component.chooseScope('all');
    const spy = vi.spyOn(saveData, 'saveChatLog').mockResolvedValue(undefined);

    await component.save();

    expect(spy.mock.calls[0][1]).toBe('all');
    expect(spy.mock.calls[0][2]).toEqual(TestBed.inject(ChatMessageService).chatTabs);
  });

  it('keeps to the one tab while the system tab is on show', () => {
    const systemTab = ChatTabList.instance.ensureSystemTab();
    tabs.push(systemTab);
    component.tab.set(systemTab);
    component.chooseScope('all');

    expect(component.effectiveScope()).toBe('tab');
  });

  it('names the system tab in the reader language, on show and in the name of the file saved', async () => {
    const systemTab = ChatTabList.instance.ensureSystemTab();
    tabs.push(systemTab);
    systemTab.addMessage({ from: 'System', name: '案内', text: 'ノアが入室しました', timestamp: 1000 });
    TestBed.inject(TranslocoService).setActiveLang('en');
    component.tab.set(systemTab);

    expect(await shown()).not.toContain('システム');

    const spy = vi.spyOn(saveData, 'saveChatLog').mockResolvedValue(undefined);
    await component.save();
    expect(spy.mock.calls[0][3]).toBe('System');
  });

  describe('for a player', () => {
    const original = PeerCursor.myCursor;

    beforeEach(() => {
      PeerCursor.createMyCursor();
      PeerCursor.myCursor.role = PeerRole.Player;
    });

    afterEach(() => {
      PeerCursor.myCursor = original;
    });

    it('shows and saves no tab kept from them, alone or among every tab', async () => {
      const open = addTab('雑談', 1);
      const closed = addTab('GM用', 1);
      closed.plCanView = false;
      const spy = vi.spyOn(saveData, 'saveChatLog').mockResolvedValue(undefined);

      component.tab.set(open);
      component.chooseScope('all');
      await component.save();
      component.tab.set(closed);
      component.chooseScope('tab');
      await component.save();

      expect(spy).toHaveBeenCalledOnce();
      expect(spy.mock.calls[0][2]).toContain(open);
      expect(spy.mock.calls[0][2]).not.toContain(closed);
    });
  });

  it('begins its frame with no page, as one begun empty and then given the log may stay undrawn', () => {
    const template = readFileSync('src/app/features/chat/chat-log-preview/chat-log-preview.component.html', 'utf8');
    const frame = /<iframe\b[^>]*>/.exec(template)![0];

    expect(frame).toContain('[srcdoc]=');
    expect(frame).not.toMatch(/\ssrcdoc=/);
  });
});
