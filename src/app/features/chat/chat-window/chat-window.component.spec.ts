import { ChangeDetectorRef, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActiveChatTabService } from '@axe/application/chat/active-chat-tab.service';
import { ChatDraftService } from '@axe/application/chat/chat-draft.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { ChatPaletteRegistryService } from '@axe/application/chat/chat-palette-registry.service';
import { ChatPreferencesService } from '@axe/application/chat/chat-preferences.service';
import { ChatSpeakerService } from '@axe/application/chat/chat-speaker.service';
import { DisclosureService } from '@axe/application/permission/disclosure.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { type PanelFrame, PanelService } from '@axe/application/ui/panel.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { childrenChanged$, objectChanged$ } from '@axe/core/sync/object-event-extension';
import { ObjectStore } from '@axe/core/sync/object-store';
import { withdraw } from '@axe/core/sync/object-synchronizer';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { DataElement, DataElementFieldType } from '@axe/domain/data/data-element';
import { DiceBot } from '@axe/domain/dice/dice-bot';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { ScenarioText } from '@axe/domain/scenario-text/scenario-text';
import { type DockSide } from '@axe/domain/ui/panel-dock';
import { ChatInputComponent } from '@axe/features/chat/chat-input/chat-input.component';
import { ChatStreamPanelService } from '@axe/features/chat/chat-stream/chat-stream-panel.service';
import { ChatTabComponent } from '@axe/features/chat/chat-tab/chat-tab.component';
import { ChatTickerSelectionService } from '@axe/features/chat/chat-ticker-selection.service';
import { ChatWindowComponent } from '@axe/features/chat/chat-window/chat-window.component';
import { ObjectPanelService } from '@axe/features/panels/object-panel.service';
import { expectPanelDragRecovery, PanelDragTestHostComponent } from '@axe/testing/panel-drag-recovery';
import { beMyself } from '@axe/testing/peer-context-stub';
import { keepPlayersToOwnPieces, pieceHeldBy, sitAsPlayerInRoom } from '@axe/testing/play-limits-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { PanelBody } from '@axe/ui/components/ui-panel/panel-body';
import { TranslocoService } from '@jsverse/transloco';

describe('ChatWindowComponent', () => {
  let component: ChatWindowComponent;
  let fixture: ComponentFixture<ChatWindowComponent>;
  let objectChange: ObjectChangeService;

  beforeEach(async () => {
    PeerCursor.createMyCursor();
    await TestBed.configureTestingModule({
      imports: [ChatWindowComponent, PanelDragTestHostComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(ChatWindowComponent);
    component = fixture.componentInstance;
    objectChange = TestBed.inject(ObjectChangeService);
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('leaves the speaker alone when a second window opens', () => {
    const speaker = TestBed.inject(ChatSpeakerService);
    const character = GameCharacter.create('術者', 1, '');
    component.sendFrom = character.identifier;
    expect(speaker.current()).toBe(character);

    TestBed.createComponent(ChatWindowComponent);

    expect(speaker.current()).toBe(character);
    character.destroy();
  });

  it('tells the room who it speaks as once the reader chooses', () => {
    const speaker = TestBed.inject(ChatSpeakerService);
    const character = GameCharacter.create('術者', 1, '');

    component.sendFrom = character.identifier;

    expect(speaker.identifier()).toBe(character.identifier);
    character.destroy();
  });

  it('offers a guest no vote or alarm, among peers too', () => {
    const buttons = () =>
      [...fixture.nativeElement.querySelectorAll('button[title]')].map((button) => button.getAttribute('title'));
    fixture.detectChanges();
    expect(buttons()).toEqual(expect.arrayContaining(['点呼・投票', 'アラーム']));

    PeerCursor.myCursor.role = PeerRole.Guest;
    objectChange.notifyChanged(PeerCursor.myCursor.identifier);
    fixture.detectChanges();
    try {
      expect(buttons()).not.toContain('点呼・投票');
      expect(buttons()).not.toContain('アラーム');
    } finally {
      PeerCursor.myCursor.role = PeerRole.Player;
      vi.restoreAllMocks();
    }
  });

  it('injects a change detector', () => {
    const cdr = fixture.debugElement.injector.get(ChangeDetectorRef);
    expect(cdr).toBeTruthy();
  });

  it('lets the panel take the pointer again once the drag ends', async () => {
    await expectPanelDragRecovery(ChatWindowComponent);
  });

  it('sends a line round the screen when it was marked for the ticker', () => {
    const tab = ChatTabList.instance.addChatTab('卓上');
    try {
      component.chatTabidentifier = tab.identifier;
      fixture.detectChanges();
      const shown = vi.spyOn(TestBed.inject(ChatTickerSelectionService), 'showMessage');

      component.sendChat({
        text: '第一ラウンド',
        gameSystem: null as never,
        sendFrom: PeerCursor.myCursor.identifier,
        sendTo: '',
        portraitIndex: 0,
        messColor: '#000000',
        replyTo: '',
        quoteOf: '',
        toTicker: true,
      });

      expect(shown).toHaveBeenCalledTimes(1);
    } finally {
      tab.destroy();
    }
  });

  it('sends a stamp with nothing said as a line of its own, past everything a line of words goes through', () => {
    const tab = ChatTabList.instance.addChatTab('卓上');
    try {
      component.chatTabidentifier = tab.identifier;
      fixture.detectChanges();
      const service = TestBed.inject(ChatMessageService);
      const words = vi.spyOn(service, 'sendMessage');
      const stamp = vi.spyOn(service, 'sendStamp');

      component.sendChat({
        text: '',
        gameSystem: null,
        sendFrom: PeerCursor.myCursor.identifier,
        sendTo: '',
        portraitIndex: 0,
        messColor: '#000000',
        replyTo: '',
        quoteOf: '',
        toTicker: false,
        stamp: { id: 'sfx:creepy', words: '［ゾワッ］' },
        vnEmote: 'mark:heart',
      });

      expect(words).not.toHaveBeenCalled();
      expect(stamp).toHaveBeenCalledWith(
        tab,
        'sfx:creepy',
        '［ゾワッ］',
        PeerCursor.myCursor.identifier,
        '',
        0,
        '#000000',
        { light: '', dark: '' },
        'mark:heart'
      );
      expect(tab.chatMessages.map((message) => message.sentStamp)).toEqual(['sfx:creepy']);
    } finally {
      tab.destroy();
    }
  });

  it('sends a stamp with words under them, through everything a line of words goes through', () => {
    const tab = ChatTabList.instance.addChatTab('卓上');
    try {
      component.chatTabidentifier = tab.identifier;
      fixture.detectChanges();
      const service = TestBed.inject(ChatMessageService);
      const words = vi.spyOn(service, 'sendMessage');
      const stamp = vi.spyOn(service, 'sendStamp');
      const crit = { id: 'roll:critical', words: '［クリティカル!］' };

      component.sendChat({
        text: 'いくぞ！',
        gameSystem: null,
        sendFrom: PeerCursor.myCursor.identifier,
        sendTo: '',
        portraitIndex: 0,
        messColor: '#000000',
        replyTo: '',
        quoteOf: '',
        toTicker: false,
        stamp: crit,
      });

      expect(stamp).not.toHaveBeenCalled();
      expect(words.mock.calls[0][1]).toBe('いくぞ！');
      expect(words.mock.calls[0][13]).toEqual(crit);
      expect(tab.chatMessages.map((message) => [message.saidWithStamp, message.sentStamp])).toEqual([
        ['いくぞ！', 'roll:critical'],
      ]);
    } finally {
      tab.destroy();
    }
  });

  it('leaves an ordinary line off the ticker', () => {
    const tab = ChatTabList.instance.addChatTab('普通');
    try {
      component.chatTabidentifier = tab.identifier;
      fixture.detectChanges();
      const shown = vi.spyOn(TestBed.inject(ChatTickerSelectionService), 'showMessage');

      component.sendChat({
        text: 'こんばんは',
        gameSystem: null as never,
        sendFrom: PeerCursor.myCursor.identifier,
        sendTo: '',
        portraitIndex: 0,
        messColor: '#000000',
        replyTo: '',
        quoteOf: '',
        toTicker: false,
      });

      expect(shown).not.toHaveBeenCalled();
    } finally {
      tab.destroy();
    }
  });

  describe('docked', () => {
    const root = () => fixture.nativeElement as HTMLElement;
    const panelService = () => TestBed.inject(PanelService);
    const standIn = (side: DockSide | null, folded = false) => {
      const frame = { docking: () => (side ? { spot: { side } } : null), isFolded: () => folded };
      panelService()['heldIn'].set(side ? (frame as unknown as PanelFrame) : null);
      fixture.detectChanges();
    };

    it('floating, keeps its tabs and buttons in its own rows and gives the head nothing of its own', () => {
      standIn(null);

      expect(root().querySelector('[data-testid="chat-dock-tabs"]')).toBeNull();
      expect(panelService().headerControls()).toEqual([]);
      expect(panelService().headContent()).toBeNull();
    });

    it('in a column, lays its tabs in a row under the head and its buttons in the head, running to the edges', () => {
      standIn('right');

      expect(root().querySelector('[data-testid="chat-dock-tabs"]')).not.toBeNull();
      expect(
        panelService()
          .headerControls()
          .map((control) => control.icon)
      ).toEqual(expect.arrayContaining(['search', 'bookmarks', 'settings']));
      expect(panelService().headContent()).toBeNull();
      expect(panelService().flushWhenDocked()).toBe(true);
    });

    it('in a band, hands its tabs to the head as well, leaving no row of them under it', () => {
      standIn('top');

      expect(root().querySelector('[data-testid="chat-dock-tabs"]')).toBeNull();
      expect(panelService().headContent()).not.toBeNull();

      standIn(null);

      expect(panelService().headContent()).toBeNull();
      expect(panelService().headerControls()).toEqual([]);
    });
  });

  describe('offering the scenario texts as the game master types', () => {
    type Offering = {
      typed: { set(value: string): void };
      textSuggestions(): { identifier: string; words: string }[];
      takeSuggestion(index: number): void;
    };

    function textOf(title: string, words: string): ScenarioText {
      const text = new ScenarioText();
      text.title = title;
      text.text = words;
      text.initialize();
      return text;
    }

    it('offers the texts what is typed matches, and puts the words of the one taken in the input', () => {
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      textOf('導入', '**雨**が降っている');
      textOf('真相', '犯人は執事');
      fixture.detectChanges();
      const offering = component as unknown as Offering;

      offering.typed.set('雨が');
      expect(offering.textSuggestions().map((suggestion) => suggestion.words)).toEqual(['**雨**が降っている']);

      offering.takeSuggestion(0);
      fixture.detectChanges();
      const input = fixture.debugElement.query(By.directive(ChatInputComponent))
        .componentInstance as ChatInputComponent;
      expect(input.text).toBe('**雨**が降っている');
    });

    it('offers a player nothing', () => {
      PeerCursor.myCursor.role = PeerRole.Player;
      textOf('真相', '犯人は執事');
      const offering = component as unknown as Offering;

      offering.typed.set('犯人');

      expect(offering.textSuggestions()).toEqual([]);
    });
  });

  describe('closing with a line half written', () => {
    const inputOf = (shown: ComponentFixture<ChatWindowComponent>) =>
      shown.debugElement.query(By.directive(ChatInputComponent)).componentInstance as ChatInputComponent;

    async function opened(): Promise<ComponentFixture<ChatWindowComponent>> {
      const shown = TestBed.createComponent(ChatWindowComponent);
      shown.detectChanges();
      await shown.whenStable();
      return shown;
    }

    it('gives the line back to the next window opened on the tab, and only once', async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      inputOf(fixture).text = 'まだ途中';
      fixture.destroy();

      const reopened = await opened();
      expect(inputOf(reopened).text).toBe('まだ途中');
      inputOf(reopened).text = '';
      reopened.destroy();

      expect(inputOf(await opened()).text).toBe('');
    });
  });

  describe('who is typing', () => {
    function log(): HTMLElement {
      return fixture.nativeElement.querySelector('[data-testid="chat-log-scroll"]') as HTMLElement;
    }

    let tab: ChatTab;

    beforeEach(() => {
      tab = ChatTabList.instance.addChatTab('話している卓');
      component.chatTabidentifier = tab.identifier;
      fixture.detectChanges();
    });

    // A tab left standing here is a tab the tests after it are answered for, and the one that
    // walks the strip counts what it finds.
    afterEach(() => {
      tab.destroy();
    });

    function typing(names: string[]): void {
      const speakers = names.map((name, at) => ({
        peerId: `peer-${at}`,
        name,
        imageFile: GameCharacter.create(name, 1, '').imageFile,
      }));
      component.chatTabRef()?.writingSpeakers.set(speakers);
      fixture.detectChanges();
    }

    it('holds the strip open whether or not anybody is typing', () => {
      typing([]);
      const quiet = log().style.paddingBottom;

      typing(['somebody']);

      expect(log().style.paddingBottom).toBe(quiet);
      expect(quiet).toBe(`${component.writingStripPx}px`);
    });

    it('hangs it over the log rather than under it, so no line the reader is on moves', () => {
      typing(['somebody']);
      const strip = fixture.nativeElement.querySelector('[data-testid="writing-strip"]') as HTMLElement;

      expect(strip).not.toBeNull();
      expect(strip.className).toContain('absolute');
      expect(strip.style.height).toBe(`${component.writingStripPx}px`);
    });

    it('shows nothing at all while nobody is typing', () => {
      typing([]);

      expect(fixture.nativeElement.querySelector('[data-testid="writing-strip"]')).toBeNull();
    });

    it('names the first two and counts the rest', () => {
      typing(['one', 'two', 'three', 'four']);
      const words = (fixture.nativeElement as HTMLElement).textContent ?? '';

      expect(words).toContain('one');
      expect(words).toContain('two');
      expect(words).not.toContain('three');
    });
  });

  describe('saying how many lines the tab holds', () => {
    const made: ChatTab[] = [];

    // Cleared here rather than at the end of each test: a test that fails leaves its tabs
    // behind otherwise, and the tests after it are answered for a room they never made.
    afterEach(() => {
      for (const tab of made.splice(0)) tab.destroy();
      TestBed.inject(ChatPreferencesService).setShowMessageCount(false);
    });

    /** A tab with a few lines in it, as the window would find on opening. */
    function tabWith(lines: number): ChatTab {
      const tab = ChatTabList.instance.addChatTab('雑談');
      for (let line = 0; line < lines; line++) {
        tab.addMessage({ from: 'p1', text: `${line}` });
      }
      made.push(tab);
      return tab;
    }

    function titleOf(): string {
      return TestBed.inject(PanelService).title;
    }

    it('says nothing about the count until the reader asks', () => {
      const tab = tabWith(3);
      fixture.detectChanges();
      component.chatTabidentifier = tab.identifier;

      expect(titleOf()).not.toContain('3');
    });

    it('carries the count beside the title once asked', () => {
      const tab = tabWith(3);
      TestBed.inject(ChatPreferencesService).setShowMessageCount(true);
      fixture.detectChanges();
      component.chatTabidentifier = tab.identifier;
      TestBed.tick();

      expect(titleOf()).toContain('3');
    });

    it('counts again as a line arrives', () => {
      const tab = tabWith(1);
      TestBed.inject(ChatPreferencesService).setShowMessageCount(true);
      fixture.detectChanges();
      component.chatTabidentifier = tab.identifier;
      TestBed.tick();

      tab.addMessage({ from: 'p1', text: 'もう一言' });
      TestBed.tick();

      expect(titleOf()).toContain('2');
    });

    it('counts the tab it is showing rather than every tab in the room', () => {
      const shown = tabWith(2);
      tabWith(5);
      TestBed.inject(ChatPreferencesService).setShowMessageCount(true);
      fixture.detectChanges();
      component.chatTabidentifier = shown.identifier;
      TestBed.tick();

      expect(titleOf()).toContain('2');
      expect(titleOf()).not.toContain('5');
    });
  });

  describe('naming the tab in its title', () => {
    it('names the system tab in the reader language, and again once the language is switched', () => {
      const system = ChatTabList.instance.ensureSystemTab();
      const title = () => TestBed.inject(PanelService).title;
      try {
        fixture.detectChanges();
        component.chatTabidentifier = system.identifier;
        TestBed.tick();
        expect(title()).toContain('システム');

        TestBed.inject(TranslocoService).setActiveLang('en');
        TestBed.tick();

        expect(title()).toContain('System');
        expect(title()).not.toContain('システム');
      } finally {
        system.destroy();
      }
    });
  });

  describe('noticing a change of chat tab', () => {
    it('moves off a tab the reader may no longer read when its settings change', () => {
      const tab = ChatTabList.instance.addChatTab('閉じるタブ', 'closing-tab');
      ChatTabList.instance.addChatTab('別のタブ', 'open-tab');
      component.chatTabidentifier = 'closing-tab';
      fixture.detectChanges();
      const role = PeerCursor.myCursor.role;
      PeerCursor.myCursor.role = PeerRole.Player;
      objectChange.notifyChanged(PeerCursor.myCursor.identifier);

      tab.plCanView = false;
      objectChanged$.emit({ identifier: tab.identifier, aliasName: tab.aliasName, isSendFromSelf: false });

      expect(component.chatTabidentifier).not.toBe('closing-tab');
      PeerCursor.myCursor.role = role;
      for (const identifier of ['closing-tab', 'open-tab']) ObjectStore.instance.get(identifier)?.destroy();
    });

    it('moves off the open tab once it is deleted', () => {
      ChatTabList.instance.addChatTab('消えるタブ', 'deleted-tab');
      ChatTabList.instance.addChatTab('別のタブ', 'left-tab');
      component.chatTabidentifier = 'deleted-tab';
      fixture.detectChanges();

      ObjectStore.instance.get('deleted-tab')!.destroy();
      fixture.detectChanges();

      expect(component.chatTabidentifier).not.toBe('deleted-tab');
      expect(TestBed.inject(ActiveChatTabService).current()?.identifier).toBe(component.chatTabidentifier);
      ObjectStore.instance.get('left-tab')?.destroy();
    });

    it('goes back to the tab it showed once that comes back after going away, as a tab a join set aside does', () => {
      const list = ChatTabList.instance;
      list.addChatTab('戻るタブ', 'coming-back-tab');
      list.addChatTab('別のタブ', 'other-tab');
      component.chatTabidentifier = 'coming-back-tab';
      fixture.detectChanges();

      withdraw(ObjectStore.instance.get('coming-back-tab')!);
      fixture.detectChanges();
      expect(component.chatTabidentifier).toBe('other-tab');

      list.addChatTab('戻るタブ', 'coming-back-tab');
      fixture.detectChanges();
      expect(component.chatTabidentifier).toBe('coming-back-tab');
      for (const identifier of ['coming-back-tab', 'other-tab']) ObjectStore.instance.get(identifier)?.destroy();
    });

    it('moves on from the system tab it opened on to the room’s tab once that comes, as on a join', () => {
      const system = ChatTabList.instance.ensureSystemTab();
      try {
        fixture.detectChanges();
        expect(component.chatTabidentifier).toBe(system.identifier);

        ChatTabList.instance.addChatTab('メインタブ', 'joined-main-tab');
        fixture.detectChanges();

        expect(component.chatTabidentifier).toBe('joined-main-tab');
      } finally {
        ObjectStore.instance.get('joined-main-tab')?.destroy();
        system.destroy();
      }
    });

    it('stays on a tab the reader picked meanwhile when the one it lost comes back', () => {
      const list = ChatTabList.instance;
      list.addChatTab('戻るタブ', 'coming-back-tab');
      const other = list.addChatTab('別のタブ', 'picked-tab');
      component.chatTabidentifier = 'coming-back-tab';
      fixture.detectChanges();

      withdraw(ObjectStore.instance.get('coming-back-tab')!);
      fixture.detectChanges();
      component.chatTabidentifier = other.identifier;
      list.addChatTab('戻るタブ', 'coming-back-tab');
      fixture.detectChanges();

      expect(component.chatTabidentifier).toBe('picked-tab');
      for (const identifier of ['coming-back-tab', 'picked-tab']) ObjectStore.instance.get(identifier)?.destroy();
    });

    it('scrolls to the bottom after moving off a tab that went away', () => {
      ChatTabList.instance.addChatTab('消えるタブ', 'scrolled-off-tab');
      ChatTabList.instance.addChatTab('別のタブ', 'scrolled-to-tab');
      component.chatTabidentifier = 'scrolled-off-tab';
      fixture.detectChanges();
      const spy = vi.spyOn(component, 'scrollToBottom');

      ObjectStore.instance.get('scrolled-off-tab')!.destroy();
      fixture.detectChanges();

      expect(spy).toHaveBeenCalledWith(true);
      ObjectStore.instance.get('scrolled-to-tab')?.destroy();
    });
  });

  describe('visibleChatTabs signal', () => {
    it('exposes the tab version as a computed signal', () => {
      expect(typeof component.visibleChatTabs).toBe('function');
    });

    it('returns the tabs from it', () => {
      fixture.detectChanges();
      const tabs = component.visibleChatTabs();
      expect(Array.isArray(tabs)).toBe(true);
    });

    it('bumps the version it depends on when the children change', () => {
      fixture.detectChanges();
      const objectChange = TestBed.inject(ObjectChangeService);
      const tabs = component.visibleChatTabs();
      if (tabs.length === 0) return; // nothing to check without a tab

      const tabId = tabs[0].identifier;
      const before = objectChange.versionOf(tabId)();

      childrenChanged$.emit({ identifier: tabId });

      const after = objectChange.versionOf(tabId)();
      expect(after).toBe(before + 1);
    });

    it('says it changed after scrolling to the bottom', async () => {
      fixture.detectChanges();
      const objectChange = TestBed.inject(ObjectChangeService);
      const spy = vi.spyOn(objectChange, 'notifyChanged');

      // a scrollable panel is set, so the scroll does not return early
      const panelEl = document.createElement('div');
      TestBed.inject(PanelService).scrollablePanel = panelEl;

      vi.useFakeTimers();
      try {
        component.scrollToBottom(true);
        vi.runOnlyPendingTimers();
      } finally {
        vi.useRealTimers();
      }

      expect(spy).toHaveBeenCalled();
    });
  });

  describe('being looked at again after standing behind another panel', () => {
    it('takes the log back to the bottom when that is where it was', () => {
      fixture.detectChanges();
      const panelService = TestBed.inject(PanelService);
      panelService.scrollablePanel = document.createElement('div');
      const scrolled = vi.spyOn(component, 'scrollToBottom');

      panelService.activated$.emit();

      expect(scrolled).toHaveBeenCalledWith(true);
    });

    it('measures how far from the bottom it is when it was reading further up', () => {
      fixture.detectChanges();
      const panelService = TestBed.inject(PanelService);
      panelService.scrollablePanel = document.createElement('div');
      component.isNearBottom.set(false);
      const scrolled = vi.spyOn(component, 'scrollToBottom');

      panelService.activated$.emit();

      expect(scrolled).not.toHaveBeenCalled();
      expect(component.isNearBottom()).toBe(true);
    });
  });

  describe('scrolling while it is not following', () => {
    /**
     * It does not fire the scroll while it is not following and is not forced.
     * Firing it resets the messages and puts the bottom index at the end while the scroll
     * itself does not move, so the container slides down against its end alignment and is
     * pushed off the screen, leaving a blank.
     */
    it('does not scroll while it is not following and is not forced', async () => {
      const { ChatPreferencesService } = await import('@axe/application/chat/chat-preferences.service');
      const prefs = TestBed.inject(ChatPreferencesService);
      prefs.setAutoFollowScroll(false);
      try {
        fixture.detectChanges();
        const panelEl = document.createElement('div');
        Object.defineProperty(panelEl, 'scrollHeight', { value: 1000, configurable: true });
        Object.defineProperty(panelEl, 'clientHeight', { value: 1000, configurable: true });
        const panelService = TestBed.inject(PanelService);
        panelService.scrollablePanel = panelEl;
        // at the very bottom, which is where the log follows from
        component.checkAutoScroll();
        const emitSpy = vi.spyOn(panelService.scrollToBottom$, 'emit');

        component.scrollToBottom(false);

        expect(emitSpy).not.toHaveBeenCalled();
      } finally {
        prefs.setAutoFollowScroll(true);
      }
    });

    it('scrolls while it is following', async () => {
      const { ChatPreferencesService } = await import('@axe/application/chat/chat-preferences.service');
      const prefs = TestBed.inject(ChatPreferencesService);
      prefs.setAutoFollowScroll(true);

      fixture.detectChanges();
      const panelEl = document.createElement('div');
      Object.defineProperty(panelEl, 'scrollHeight', { value: 1000, configurable: true });
      Object.defineProperty(panelEl, 'clientHeight', { value: 1000, configurable: true });
      const panelService = TestBed.inject(PanelService);
      panelService.scrollablePanel = panelEl;
      component.checkAutoScroll();
      const emitSpy = vi.spyOn(panelService.scrollToBottom$, 'emit');

      component.scrollToBottom(false);

      expect(emitSpy).toHaveBeenCalled();
    });

    it('scrolls when it is forced, however it is following', async () => {
      const { ChatPreferencesService } = await import('@axe/application/chat/chat-preferences.service');
      const prefs = TestBed.inject(ChatPreferencesService);
      prefs.setAutoFollowScroll(false);
      try {
        fixture.detectChanges();
        const panelEl = document.createElement('div');
        Object.defineProperty(panelEl, 'scrollHeight', { value: 1000, configurable: true });
        const panelService = TestBed.inject(PanelService);
        panelService.scrollablePanel = panelEl;
        const emitSpy = vi.spyOn(panelService.scrollToBottom$, 'emit');

        component.scrollToBottom(true); // as the "back to the bottom" button does

        expect(emitSpy).toHaveBeenCalled();
      } finally {
        prefs.setAutoFollowScroll(true);
      }
    });

    it('counts itself away from the bottom once the messages pile up beneath it', async () => {
      const { ChatPreferencesService } = await import('@axe/application/chat/chat-preferences.service');
      const prefs = TestBed.inject(ChatPreferencesService);
      prefs.setAutoFollowScroll(false);
      try {
        fixture.detectChanges();
        const panelEl = document.createElement('div');
        Object.defineProperty(panelEl, 'scrollHeight', { value: 1000, configurable: true });
        Object.defineProperty(panelEl, 'clientHeight', { value: 500, configurable: true });
        panelEl.scrollTop = 100;
        TestBed.inject(PanelService).scrollablePanel = panelEl;
        component.isNearBottom.set(true);

        component.onAddMessage();

        expect(component.isNearBottom()).toBe(false);
      } finally {
        prefs.setAutoFollowScroll(true);
      }
    });

    it('counts itself near the bottom while it is', async () => {
      const { ChatPreferencesService } = await import('@axe/application/chat/chat-preferences.service');
      const prefs = TestBed.inject(ChatPreferencesService);
      prefs.setAutoFollowScroll(false);
      try {
        fixture.detectChanges();
        const panelEl = document.createElement('div');
        Object.defineProperty(panelEl, 'scrollHeight', { value: 1000, configurable: true });
        Object.defineProperty(panelEl, 'clientHeight', { value: 500, configurable: true });
        panelEl.scrollTop = 499;
        TestBed.inject(PanelService).scrollablePanel = panelEl;
        component.isNearBottom.set(false);

        component.onAddMessage();

        expect(component.isNearBottom()).toBe(true);
      } finally {
        prefs.setAutoFollowScroll(true);
      }
    });
  });

  describe('following only from the very bottom', () => {
    /** Stands the log's own scroller at `scrollTop` of a log 1000 high in a panel 500 high. */
    function standAt(scrollTop: number): HTMLDivElement {
      const panelEl = TestBed.inject(PanelService).scrollablePanel!;
      Object.defineProperty(panelEl, 'scrollHeight', { value: 1000, configurable: true });
      Object.defineProperty(panelEl, 'clientHeight', { value: 500, configurable: true });
      Object.defineProperty(panelEl, 'scrollTop', { value: scrollTop, configurable: true, writable: true });
      return panelEl;
    }

    /** Whether a message arriving now takes the log down with it. */
    function follows(): boolean {
      const emit = vi.spyOn(TestBed.inject(PanelService).scrollToBottom$, 'emit');
      component.scrollToBottom();
      const followed = emit.mock.calls.length > 0;
      emit.mockRestore();
      return followed;
    }

    it('starts following from the bottom', () => {
      fixture.detectChanges();
      standAt(470);
      component.checkAutoScroll();
      expect(follows()).toBe(false);

      standAt(500);
      component.checkAutoScroll();

      expect(follows()).toBe(true);
    });

    it('does not follow from even a line above it', () => {
      fixture.detectChanges();
      standAt(500);
      component.checkAutoScroll();

      standAt(470);
      component.checkAutoScroll();

      expect(follows()).toBe(false);
    });

    describe('as the log is given another size', () => {
      let resize: (width: number, height: number) => void;

      beforeEach(() => {
        const told = new Map<Element, (entries: unknown[]) => void>();
        vi.stubGlobal(
          'ResizeObserver',
          class {
            constructor(private readonly tell: (entries: unknown[]) => void) {}
            observe(element: Element): void {
              told.set(element, this.tell);
            }
            unobserve(): void {}
            disconnect(): void {}
          }
        );
        fixture.destroy();
        fixture = TestBed.createComponent(ChatWindowComponent);
        component = fixture.componentInstance;
        fixture.detectChanges();
        const log = TestBed.inject(PanelService).scrollablePanel!;
        resize = (width, height) => told.get(log)!([{ contentRect: { width, height } }]);
        resize(600, 500);
      });

      afterEach(() => vi.unstubAllGlobals());

      it('stays at the foot, drawn anew where its lines are broken anew by another width', () => {
        const log = standAt(500);
        log.dispatchEvent(new Event('scroll'));
        const drawn = vi.spyOn(TestBed.inject(PanelService).scrollToBottom$, 'emit');

        resize(600, 90);
        expect(log.scrollTop).toBe(log.scrollHeight);
        expect(drawn).not.toHaveBeenCalled();

        resize(400, 90);
        expect(drawn).toHaveBeenCalledTimes(1);
      });

      it('stays where the reader has scrolled up to', () => {
        const log = standAt(120);
        log.dispatchEvent(new Event('scroll'));
        const drawn = vi.spyOn(TestBed.inject(PanelService).scrollToBottom$, 'emit');

        resize(600, 90);
        resize(400, 90);

        expect(log.scrollTop).toBe(120);
        expect(drawn).not.toHaveBeenCalled();
      });
    });

    describe('as lines come one after another', () => {
      let tab: ChatTab;

      beforeEach(() => {
        beMyself('me');
        tab = ChatTabList.instance.addChatTab('雑談');
        fixture.detectChanges();
        component.chatTabidentifier = tab.identifier;
        TestBed.tick();
      });

      afterEach(() => tab.destroy());

      /** Lets the follow waiting a tick be made. */
      const settled = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

      it('keeps following a line that comes as the one before it pushes the bottom down unfollowed', () => {
        standAt(500);
        tab.addMessage({ from: 'p1', text: '一言目' });
        standAt(440);

        tab.addMessage({ from: 'p1', text: '二言目' });

        expect(follows()).toBe(true);
      });

      it('follows in turn a line that comes after the follow before it was asked for', async () => {
        standAt(500);
        tab.addMessage({ from: 'p1', text: '一言目' });
        component.scrollToBottom();
        standAt(440);
        tab.addMessage({ from: 'p1', text: '二言目' });

        await settled();

        expect(follows()).toBe(true);
      });

      it('stops following once every line come has been followed, for a reader who scrolls up', async () => {
        standAt(500);
        tab.addMessage({ from: 'p1', text: '一言目' });
        component.scrollToBottom();
        await settled();
        standAt(440);

        tab.addMessage({ from: 'p1', text: '二言目' });

        expect(follows()).toBe(false);
      });
    });

    it('clears the unread badge on returning to the bottom', () => {
      fixture.detectChanges();
      const panelEl = standAt(500);
      component.newMessageCount.set(3);
      component.hasNewMessage.set(true);

      panelEl.dispatchEvent(new Event('scroll'));

      expect(component.newMessageCount()).toBe(0);
      expect(component.hasNewMessage()).toBe(false);
    });

    it('keeps the badge while it is reading above it', () => {
      fixture.detectChanges();
      const panelEl = standAt(470);
      component.newMessageCount.set(3);
      component.hasNewMessage.set(true);

      panelEl.dispatchEvent(new Event('scroll'));

      expect(component.newMessageCount()).toBe(3);
      expect(component.hasNewMessage()).toBe(true);
      expect(component.isNearBottom()).toBe(true);
    });
  });

  describe('finding words in the tab', () => {
    const searchBox = () =>
      (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('[data-testid="chat-search-input"]');

    function controlF(target: EventTarget): KeyboardEvent {
      const event = new KeyboardEvent('keydown', {
        key: 'f',
        code: 'KeyF',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      });
      target.dispatchEvent(event);
      return event;
    }

    beforeEach(() => {
      document.body.appendChild(fixture.nativeElement);
      fixture.detectChanges();
    });

    afterEach(() => {
      fixture.nativeElement.dispatchEvent(new Event('pointerleave'));
      (fixture.nativeElement as HTMLElement).remove();
    });

    it('opens on Ctrl+F inside the window, in place of the browser’s find, with the caret in it', async () => {
      const event = controlF(fixture.nativeElement);
      await fixture.whenStable();

      expect(event.defaultPrevented).toBe(true);
      expect(searchBox()).not.toBeNull();
      expect(document.activeElement).toBe(searchBox());
    });

    it('puts the caret back in the box on Ctrl+F while it is open', async () => {
      component.openSearch();
      await fixture.whenStable();
      (fixture.nativeElement as HTMLElement).focus();

      controlF(fixture.nativeElement);
      await fixture.whenStable();

      expect(document.activeElement).toBe(searchBox());
    });

    it('closes on Escape and hands the keyboard back to the window', async () => {
      component.openSearch();
      await fixture.whenStable();

      searchBox()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      await fixture.whenStable();

      expect(component.searchOpen()).toBe(false);
      expect(searchBox()).toBeNull();
      expect((fixture.nativeElement as HTMLElement).contains(document.activeElement)).toBe(true);
    });

    it('opens on Ctrl+F from elsewhere while the pointer is over the window, and not once it has left', async () => {
      fixture.nativeElement.dispatchEvent(new Event('pointerenter'));
      const over = controlF(document.body);
      await fixture.whenStable();
      expect(over.defaultPrevented).toBe(true);
      expect(component.searchOpen()).toBe(true);

      component.closeSearch();
      fixture.nativeElement.dispatchEvent(new Event('pointerleave'));
      const away = controlF(document.body);
      await fixture.whenStable();
      expect(away.defaultPrevented).toBe(false);
      expect(component.searchOpen()).toBe(false);
    });

    it('opens and closes from its button', async () => {
      const button = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
        '[data-testid="chat-search-toggle"]'
      )!;

      button.click();
      await fixture.whenStable();
      expect(searchBox()).not.toBeNull();
      expect(button.getAttribute('aria-pressed')).toBe('true');

      button.click();
      await fixture.whenStable();
      expect(searchBox()).toBeNull();
    });
  });

  describe('the stream chat widget', () => {
    it('opens on the tab shown from a button after the ones the title bar is given', async () => {
      const tab = ChatTabList.instance.addChatTab('流す卓');
      const toggle = vi.spyOn(TestBed.inject(ChatStreamPanelService), 'toggle').mockImplementation(() => {});
      try {
        component.chatTabidentifier = tab.identifier;
        const panel = fixture.debugElement.injector.get(PanelService);
        panel.panelControls.set([{ icon: 'open_in_new', label: '別ウィンドウで開く', press: () => {} }]);
        fixture.detectChanges();
        await fixture.whenStable();

        expect(panel.panelControls().map((control) => control.icon)).toEqual(['open_in_new', 'forum']);
        panel.panelControls()[1].press(panel);

        expect(toggle).toHaveBeenCalledWith(tab);
      } finally {
        toggle.mockRestore();
        tab.destroy();
      }
    });
  });

  describe('going back to a marked line', () => {
    const tabs: ChatTab[] = [];
    const byTestId = (id: string) =>
      (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(`[data-testid="${id}"]`);

    function addTab(name: string): ChatTab {
      const tab = ChatTabList.instance.addChatTab(name);
      tabs.push(tab);
      return tab;
    }

    beforeEach(() => {
      document.body.appendChild(fixture.nativeElement);
      fixture.detectChanges();
    });

    afterEach(() => {
      for (const tab of tabs.splice(0)) tab.destroy();
      (fixture.nativeElement as HTMLElement).remove();
      vi.restoreAllMocks();
    });

    it('opens the list from its button in place of the search, and closes it again', async () => {
      component.openSearch();
      await fixture.whenStable();

      byTestId('chat-bookmarks-toggle')!.click();
      await fixture.whenStable();
      expect(component.searchOpen()).toBe(false);
      expect(byTestId('chat-bookmarks')).not.toBeNull();
      expect(byTestId('chat-bookmarks-empty')).not.toBeNull();

      byTestId('chat-bookmarks-close')!.click();
      await fixture.whenStable();
      expect(byTestId('chat-bookmarks')).toBeNull();
    });

    it('closes the list when the search is opened', async () => {
      component.toggleBookmarks();
      await fixture.whenStable();

      component.openSearch();
      await fixture.whenStable();

      expect(component.bookmarksOpen()).toBe(false);
    });

    it('counts the marks on its button', async () => {
      const tab = addTab('メイン');
      tab.addMessage({ from: 'someone', name: 'ノア', text: '証言A', timestamp: 1000 }).bookmark(1000);
      await fixture.whenStable();

      expect(byTestId('chat-bookmarks-toggle-count')?.textContent?.trim()).toBe('1');
    });

    it('turns to the tab of the line, draws the log around it and lights it up', async () => {
      const here = addTab('メイン');
      const there = addTab('雑談');
      const line = there.addMessage({ from: 'someone', name: 'ノア', text: '証言A', timestamp: 1000 });
      line.bookmark(1000);
      component.chatTabidentifier = here.identifier;
      fixture.detectChanges();
      const drawn = document.createElement('chat-message');
      const reveal = vi.spyOn(ChatTabComponent.prototype, 'reveal').mockResolvedValue(drawn);
      const flash = vi.spyOn(ChatTabComponent.prototype, 'flash');
      component.toggleBookmarks();
      await fixture.whenStable();

      byTestId('chat-bookmark-open')!.click();
      await vi.waitFor(() => expect(reveal).toHaveBeenCalledWith(line));

      expect(component.chatTabidentifier).toBe(there.identifier);
      expect(component.bookmarksOpen()).toBe(false);
      await vi.waitFor(() => expect(flash).toHaveBeenCalledWith(line));
    });
  });

  it('lets go of the foot of the log as it goes to a line, though a move there was still to come', async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    const panelEl = TestBed.inject(PanelService).scrollablePanel!;
    Object.defineProperty(panelEl, 'scrollHeight', { value: 1000, configurable: true });
    panelEl.scrollTop = 120;

    component.scrollToBottom(true);
    await component.revealLine(new ChatMessage());
    component.scrollToBottom();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));

    expect(panelEl.scrollTop).toBe(120);
  });

  describe('moving between tabs by keyboard', () => {
    function pressControlArrow(direction: number): void {
      const event = new KeyboardEvent('keydown', {
        key: direction < 0 ? 'ArrowLeft' : 'ArrowRight',
        ctrlKey: true,
        bubbles: true,
      });
      fixture.nativeElement.dispatchEvent(event);
      fixture.detectChanges();
    }

    let tabs: ChatTab[];

    beforeEach(() => {
      tabs = [ChatTabList.instance.addChatTab('一枚目'), ChatTabList.instance.addChatTab('二枚目')];
      component.chatTabidentifier = tabs[0].identifier;
      fixture.detectChanges();
    });

    afterEach(() => {
      tabs.forEach((tab) => tab.destroy());
    });

    it('listens on the window, so the shortcut does not depend on the input being there', () => {
      pressControlArrow(1);

      expect(component.chatTabidentifier).toBe(tabs[1].identifier);
    });

    it('keeps hold of the keyboard on a tab that shows no input', () => {
      Object.defineProperty(component, 'canSpeakCurrentTab', { value: () => false });

      component.switchTabByKey(new KeyboardEvent('keydown'), 1);

      expect(component.chatTabidentifier).toBe(tabs[1].identifier);
      expect(document.activeElement).toBe(fixture.nativeElement);
    });

    it('walks only the tabs the strip shows', () => {
      PeerCursor.myCursor.role = PeerRole.Player;
      tabs[1].plCanView = false;
      objectChange.notifyChanged(tabs[1].identifier);
      fixture.detectChanges();

      component.chatTabSwitchRelative(1);

      expect(component.chatTabidentifier).toBe(tabs[0].identifier);
    });
  });

  describe('filling in the references of a line', () => {
    let tab: ChatTab;
    let character: GameCharacter;
    let sent: { text: string; attachments: string[] | undefined }[];
    let mark: GameCharacter | null;

    function speak(text: string, sendFrom: string): void {
      component.sendChat({
        text,
        gameSystem: null as never,
        sendFrom,
        sendTo: '',
        portraitIndex: 0,
        messColor: '#000000',
        replyTo: '',
        quoteOf: '',
        toTicker: false,
      });
    }

    beforeEach(() => {
      tab = ChatTabList.instance.addChatTab('参照');
      component.chatTabidentifier = tab.identifier;
      fixture.detectChanges();

      character = new GameCharacter();
      character.initialize();
      character.createDataElements();
      const detail = DataElement.create('detail', '');
      const status = DataElement.create('ステータス', '');
      status.appendChild(DataElement.create('HP', '13'));
      detail.appendChild(status);
      character.rootDataElement?.appendChild(detail);

      sent = [];
      mark = null;
      vi.spyOn(TestBed.inject(ChatMessageService), 'sendMessage').mockImplementation(((...args: unknown[]) => {
        sent.push({ text: args[1] as string, attachments: args[8] as string[] | undefined });
        return null as never;
      }) as never);
    });

    afterEach(() => {
      vi.restoreAllMocks();
      mark?.destroy();
      character.destroy();
      tab.destroy();
    });

    it('reads the sheet of the piece the line is spoken as', () => {
      speak('2d6+{HP}', character.identifier);

      expect(sent[0].text).toBe('2d6+13');
    });

    it('leaves the line alone when it is spoken as yourself', () => {
      speak('2d6+{HP}', PeerCursor.myCursor.identifier);

      expect(sent[0].text).toBe('2d6+{HP}');
    });

    it('reads the sheet of the piece the line is aimed at, spoken as yourself', () => {
      mark = GameCharacter.create('対象', 1, '');
      mark.status.setValue('HP', 'now', 7);
      mark.setLocation('table');
      mark.targeted = true;

      speak('t:HP-t{HP}', PeerCursor.myCursor.identifier);

      expect(sent[0].text).toBe('t:HP-7 [対象]');
    });

    it('aims a line at the target when a field of the speaker it names reads the target through t{}', () => {
      character.rootDataElement?.getFirstElementByName('detail')?.appendChild(DataElement.create('攻撃', '{HP}+t{HP}'));
      mark = GameCharacter.create('対象', 1, '');
      mark.status.setValue('HP', 'now', 7);
      mark.setLocation('table');
      mark.targeted = true;

      speak('{攻撃}', character.identifier);

      expect(sent[0].text).toBe('13+7 [対象]');
    });

    it('sends on the picture a reference of the speaker stands for, in a line aimed at a target', () => {
      character.rootDataElement
        ?.getFirstElementByName('detail')
        ?.appendChild(DataElement.create('立ち絵', 'portrait-id', { fieldType: DataElementFieldType.IMAGE }));
      mark = GameCharacter.create('対象', 1, '');
      mark.setLocation('table');
      mark.targeted = true;

      speak('{立ち絵}t:HP-1', character.identifier);

      expect(sent[0]).toEqual({ text: 't:HP-1 [対象]', attachments: ['portrait-id'] });
    });

    it('sends on the picture a reference stands for', () => {
      const detail = character.rootDataElement?.getFirstElementByName('detail');
      detail?.appendChild(DataElement.create('立ち絵', 'portrait-id', { fieldType: DataElementFieldType.IMAGE }));

      speak('{立ち絵}', character.identifier);

      expect(sent[0].attachments).toEqual(['portrait-id']);
    });
  });

  describe('the palettes in it', () => {
    let tab: ChatTab;
    const pieces: GameCharacter[] = [];

    const root = () => fixture.nativeElement as HTMLElement;
    const pane = () => root().querySelector<HTMLElement>('[data-testid="chat-palette-pane"]');
    const toggle = () => root().querySelector<HTMLButtonElement>('[data-testid="chat-palette-toggle"]');
    const lines = () => [...(pane()?.querySelectorAll<HTMLElement>('[data-line]') ?? [])].map((row) => row.textContent);
    const line = (text: string) =>
      [...(pane()?.querySelectorAll<HTMLElement>('[data-line]') ?? [])].find((row) => row.textContent === text)!;
    const input = () =>
      fixture.debugElement.query(By.directive(ChatInputComponent)).componentInstance as ChatInputComponent;
    const windows = () => TestBed.inject(ChatPaletteRegistryService);

    function pieceWith(name: string, palette = ''): GameCharacter {
      const piece = GameCharacter.create(name, 1, '');
      piece.chatPalette!.setPalette(palette);
      pieces.push(piece);
      return piece;
    }

    /** Gets the palette of a piece out in the window, as a menu or a bar does. */
    function getOut(piece: GameCharacter): boolean {
      const may = windows().chat()!.openPalette(piece.identifier);
      fixture.detectChanges();
      return may;
    }

    beforeEach(() => {
      tab = ChatTabList.instance.addChatTab('パレット');
      component.chatTabidentifier = tab.identifier;
      fixture.detectChanges();
    });

    afterEach(() => {
      vi.restoreAllMocks();
      keepPlayersToOwnPieces(false);
      for (const piece of pieces.splice(0)) piece.destroy();
      tab.destroy();
      localStorage.removeItem(STORAGE_KEYS.chatPreferences);
    });

    it('stand beside the log once the reader asks for them, and go from the same button', () => {
      expect(pane()).toBeNull();

      toggle()!.click();
      fixture.detectChanges();
      expect(pane()).not.toBeNull();
      expect(toggle()!.getAttribute('aria-pressed')).toBe('true');
      expect(TestBed.inject(ChatPreferencesService).paletteShown()).toBe(true);

      toggle()!.click();
      fixture.detectChanges();
      expect(pane()).toBeNull();
      expect(TestBed.inject(ChatPreferencesService).paletteShown()).toBe(false);
    });

    it('come out in the window asked alone where two stand, and in both from the settings', () => {
      const other = TestBed.createComponent(ChatWindowComponent);
      other.componentInstance.chatTabidentifier = tab.identifier;
      other.detectChanges();
      const inOther = () =>
        (other.nativeElement as HTMLElement).querySelector<HTMLElement>('[data-testid="chat-palette-pane"]');

      toggle()!.click();
      fixture.detectChanges();
      other.detectChanges();
      expect([pane() !== null, inOther() !== null]).toEqual([true, false]);

      TestBed.inject(ChatPreferencesService).setPaletteShown(true);
      other.detectChanges();
      expect(inOther()).not.toBeNull();

      TestBed.inject(ChatPreferencesService).setPaletteShown(false);
      fixture.detectChanges();
      other.detectChanges();
      expect([pane(), inOther()]).toEqual([null, null]);
      other.destroy();
    });

    it('leave the log in view as they come out again after they were put away half written, the words kept', () => {
      const goblin = pieceWith('ゴブリン', '2d6+3 棍棒');
      getOut(goblin);
      const log = () => root().querySelector('[data-testid="chat-log-scroll"]')!.closest('.hidden');
      pane()!.querySelector<HTMLButtonElement>('[data-action="edit-palette"]')!.click();
      fixture.detectChanges();
      expect(log()).not.toBeNull();
      const area = pane()!.querySelector('textarea')!;
      area.value = '2d6+4 棍棒';
      area.dispatchEvent(new Event('input'));

      toggle()!.click();
      fixture.detectChanges();
      toggle()!.click();
      fixture.detectChanges();

      expect(pane()).not.toBeNull();
      expect(log()).toBeNull();
      expect(goblin.chatPalette!.getPalette()).toEqual(['2d6+4 棍棒']);
    });

    it('go on being written beside the log once something is shown in it', () => {
      getOut(pieceWith('ゴブリン', '2d6+3 棍棒'));
      const log = () => root().querySelector('[data-testid="chat-log-scroll"]')!.closest('.hidden');
      pane()!.querySelector<HTMLButtonElement>('[data-action="edit-palette"]')!.click();
      fixture.detectChanges();

      component.openSearch();
      fixture.detectChanges();

      expect(log()).toBeNull();
      expect(pane()!.querySelector('textarea')).not.toBeNull();
    });

    it('are drawn as the window opens where the reader left them in it, without a word against it', () => {
      const failed = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      TestBed.inject(ChatPreferencesService).setPaletteShown(true);
      fixture.destroy();
      fixture = TestBed.createComponent(ChatWindowComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();

      expect(pane()).not.toBeNull();
      expect(failed).not.toHaveBeenCalled();
    });

    it('come out with the piece the window speaks as, else the one the player’s tools act for, else the reader’s own', () => {
      const speaking = pieceWith('話者', '2d6 話者');
      component.sendFrom = speaking.identifier;
      toggle()!.click();
      fixture.detectChanges();
      expect(lines()).toEqual(['2d6 話者']);
    });

    it('leave who the window speaks as alone as one is got out, and follow a piece chosen to speak', () => {
      const goblin = pieceWith('ゴブリン', '2d6+3 棍棒');
      const golem = pieceWith('ゴーレム', '2d6+6 岩の拳');
      const me = component.sendFrom;

      expect(getOut(goblin)).toBe(true);
      expect([component.sendFrom, lines()]).toEqual([me, ['2d6+3 棍棒']]);

      component.sendFrom = golem.identifier;
      fixture.detectChanges();
      expect(lines()).toEqual(['2d6+6 岩の拳']);
      component.sendFrom = me;
      fixture.detectChanges();
      expect(lines()).toEqual(['2d6+6 岩の拳']);
    });

    it('have a line said by its own piece pressed twice, the writer and what they were writing left as they were', async () => {
      vi.spyOn(DiceBot, 'gameSystemForLineAsync').mockResolvedValue(null as never);
      const goblin = pieceWith('ゴブリン', '//修正=2\n2d6+{修正} 攻撃');
      const me = component.sendFrom;
      const spoken = vi.spyOn(TestBed.inject(ChatSpeakerService), 'set');
      getOut(goblin);
      input().text = '巨体がゆっくりと立ち上がり';

      line('2d6+{修正} 攻撃').click();
      fixture.detectChanges();
      expect(input().text).toBe('2d6+{修正} 攻撃');
      expect(tab.chatMessages).toHaveLength(0);
      line('2d6+{修正} 攻撃').click();
      await vi.waitFor(() => expect(tab.chatMessages).toHaveLength(1));

      expect(tab.chatMessages[0].text).toBe('2d6+2 攻撃');
      expect(tab.chatMessages[0].sendFrom).toBe(goblin.identifier);
      expect([component.sendFrom, input().text]).toEqual([me, '巨体がゆっくりと立ち上がり']);
      expect(spoken).not.toHaveBeenCalled();
    });

    it('have the line put away by Escape wherever the keys are in the window', () => {
      getOut(pieceWith('ゴブリン', '2d6+3 棍棒'));
      input().text = '書きかけ';
      line('2d6+3 棍棒').click();

      line('2d6+3 棍棒').dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      );

      expect(input().text).toBe('書きかけ');
    });

    it('keep what was being written as the window goes with a line of a palette in its box', () => {
      getOut(pieceWith('ゴブリン', '2d6+3 棍棒'));
      input().text = '扉の向こうで';
      line('2d6+3 棍棒').click();
      const keep = vi.spyOn(TestBed.inject(ChatDraftService), 'keep');

      fixture.destroy();

      expect(keep).toHaveBeenCalledWith(tab.identifier, '扉の向こうで');
    });

    it('send a line through the check on whom the reader may say lines as', async () => {
      vi.spyOn(DiceBot, 'gameSystemForLineAsync').mockResolvedValue(null as never);
      const asked = vi.spyOn(TestBed.inject(ChatMessageService), 'maySendAs');
      const goblin = pieceWith('ゴブリン', '2d6+3 棍棒');
      getOut(goblin);

      line('2d6+3 棍棒').click();
      line('2d6+3 棍棒').click();
      await vi.waitFor(() => expect(tab.chatMessages).toHaveLength(1));

      expect(asked).toHaveBeenCalledWith(goblin.identifier);
    });

    it('hold none of a piece the room keeps the reader from speaking as, or whose contents they may not see', () => {
      sitAsPlayerInRoom('me');
      const theirs = pieceHeldBy('someone');
      theirs.chatPalette!.setPalette('2d6+3 よその攻撃');
      pieces.push(theirs);
      keepPlayersToOwnPieces(true);
      expect(getOut(theirs)).toBe(false);
      keepPlayersToOwnPieces(false);

      const kept = pieceWith('秘密の魔物', '2d6+3 秘密の攻撃');
      vi.spyOn(TestBed.inject(DisclosureService), 'canView').mockImplementation((piece) => piece !== kept);
      expect(getOut(kept)).toBe(false);

      expect(pane()).toBeNull();
    });

    it('stand in no tab the reader may not speak in, where there is no box to press lines into', () => {
      getOut(pieceWith('ゴブリン', '2d6+3 棍棒'));
      expect(pane()).not.toBeNull();

      PeerCursor.myCursor.role = PeerRole.Player;
      tab.plCanSpeak = false;
      objectChange.notifyChanged(tab.identifier);
      fixture.detectChanges();

      expect(pane()).toBeNull();
      expect(toggle()).toBeNull();
    });

    it('offer the faces of their pieces to speak as in the box, the reader’s own first', () => {
      const goblin = pieceWith('ゴブリン');
      getOut(goblin);
      const faces = () => [...root().querySelectorAll<HTMLButtonElement>('[data-testid="chat-input-face"]')];
      expect(faces().map((face) => face.getAttribute('aria-pressed'))).toEqual(['true', 'false']);

      faces()[1].click();
      fixture.detectChanges();

      expect(component.sendFrom).toBe(goblin.identifier);
      expect(faces().map((face) => face.getAttribute('aria-pressed'))).toEqual(['false', 'true']);
    });

    it('are let out into a window of their own, which goes on with them, and taken back in from it', () => {
      const goblin = pieceWith('ゴブリン');
      getOut(goblin);
      const open = vi.spyOn(TestBed.inject(ObjectPanelService), 'openChatPalette').mockImplementation(() => undefined);

      root().querySelector<HTMLButtonElement>('[data-testid="chat-palette-let-out"]')!.click();
      fixture.detectChanges();

      expect(open.mock.calls[0][0]).toBe(goblin);
      expect(open.mock.calls[0][3]).toMatchObject({ pieces: [goblin.identifier] });
      expect(pane()).toBeNull();
      expect(TestBed.inject(ChatPreferencesService).palettesApart()).toBe(true);

      windows().chat()!.takeOver!(open.mock.calls[0][3]!);
      fixture.detectChanges();
      expect(pane()).not.toBeNull();
      expect(TestBed.inject(ChatPreferencesService).palettesApart()).toBe(false);
    });

    describe('where there is room for them or the log', () => {
      let measure: (width: number, height?: number) => void;

      beforeEach(() => {
        const told = new Map<Element, (entries: unknown[]) => void>();
        vi.stubGlobal(
          'ResizeObserver',
          class {
            constructor(private readonly tell: (entries: unknown[]) => void) {}
            observe(element: Element): void {
              told.set(element, this.tell);
            }
            unobserve(): void {}
            disconnect(): void {}
          }
        );
        fixture.destroy();
        fixture = TestBed.createComponent(ChatWindowComponent);
        component = fixture.componentInstance;
        component.chatTabidentifier = tab.identifier;
        fixture.detectChanges();
        measure = (width, height = 400) => {
          told.get(root())!([{ contentRect: { width, height } }]);
          fixture.detectChanges();
        };
      });

      afterEach(() => vi.unstubAllGlobals());

      const log = () => root().querySelector('[data-testid="chat-log-scroll"]')!.closest('.hidden');
      const folded = () => root().querySelector('[data-testid="chat-input-folded"]');

      it('take its place, with the box folded to a row, and give it back from their head', () => {
        measure(382);
        getOut(pieceWith('ゴブリン', '2d6+3 棍棒'));
        expect(pane()).not.toBeNull();
        expect(log()).not.toBeNull();
        expect(folded()).not.toBeNull();

        root().querySelector<HTMLButtonElement>('[data-testid="chat-palette-back-to-log"]')!.click();
        fixture.detectChanges();

        expect(pane()).toBeNull();
        expect(log()).toBeNull();
        expect(folded()).toBeNull();
      });

      it('leave what comes in the log unread while it is out of view, the latest of it told in a row', () => {
        measure(382);
        getOut(pieceWith('ゴブリン', '2d6+3 棍棒'));

        tab.addMessage({ from: 'someone', name: '誰か', text: '足音が近づく', timestamp: Date.now() } as never);
        fixture.detectChanges();

        expect(tab.unreadLength).toBe(1);
        expect(root().querySelector('[data-testid="chat-latest-line"]')!.textContent).toContain('足音が近づく');
        expect(root().querySelector('[data-testid="chat-palette-unseen"]')!.textContent).toBe('1');
      });

      it.each([
        ['the search', () => component.openSearch(), 'chat-search-bar'],
        ['the bookmarks', () => component.toggleBookmarks(), 'chat-bookmark-list'],
      ] as const)('give it back for %s, which opens in it', (_, open, opened) => {
        measure(382);
        getOut(pieceWith('ゴブリン', '2d6+3 棍棒'));
        expect(log()).not.toBeNull();

        open();
        fixture.detectChanges();

        expect(log()).toBeNull();
        expect(root().querySelector(opened)).not.toBeNull();
      });

      it('give it back for a line turned to from elsewhere', () => {
        measure(382);
        getOut(pieceWith('ゴブリン', '2d6+3 棍棒'));
        const line = tab.addMessage({ from: 'someone', name: '誰か', text: '足音', timestamp: Date.now() } as never)!;

        void component.jumpToBookmark(line);
        fixture.detectChanges();

        expect(log()).toBeNull();
      });

      it('tell of the latest line no more than the log would: no whisper to others, none taken back, no secret roll', () => {
        measure(382);
        getOut(pieceWith('ゴブリン', '2d6+3 棍棒'));
        beMyself('me');
        vi.spyOn(TestBed.inject(RolePermissionService), 'canSeeHidden').mockReturnValue(false);
        const say = (text: string, more: object = {}) =>
          tab.addMessage({ from: 'someone', name: '誰か', text, timestamp: Date.now(), ...more } as never)!;
        const row = () => {
          fixture.detectChanges();
          return root().querySelector('[data-testid="chat-latest-line"]')!.textContent!;
        };
        say('足音が近づく');

        say('鍵は渡すな', { to: 'another' });
        expect(row()).toContain('足音が近づく');
        expect(row()).not.toContain('鍵は渡すな');

        say('言いすぎた').pseudoDelete(Date.now());
        expect(row()).toContain('足音が近づく');

        const roll = say('(2D6) → 7', { tag: 'system secret' });
        expect(roll.isSecret).toBe(true);
        expect(row()).toContain('シークレットダイス');
        expect(row()).not.toContain('→ 7');
      });

      it('unfold the box as the row is pressed, for the reader to write in', () => {
        measure(382);
        getOut(pieceWith('ゴブリン', '2d6+3 棍棒'));

        root().querySelector<HTMLButtonElement>('[data-testid="chat-input-unfold"]')!.click();
        fixture.detectChanges();

        expect(folded()).toBeNull();
        expect(pane()).not.toBeNull();
      });

      it('go on in view as a window showing them is made small, and are out of it in one opened small', () => {
        measure(642);
        getOut(pieceWith('ゴブリン', '2d6+3 棍棒'));
        measure(382);
        expect(log()).not.toBeNull();

        fixture.destroy();
        fixture = TestBed.createComponent(ChatWindowComponent);
        component = fixture.componentInstance;
        component.chatTabidentifier = tab.identifier;
        fixture.detectChanges();
        measure(382);

        expect(TestBed.inject(ChatPreferencesService).paletteShown()).toBe(true);
        expect(pane()).toBeNull();
      });
    });
  });
});

describe('ChatWindowComponent in a panel made narrow', () => {
  const fit = signal({ narrow: true, low: false });

  beforeEach(async () => {
    PeerCursor.createMyCursor();
    await TestBed.configureTestingModule({
      imports: [ChatWindowComponent],
      providers: [...TEST_PROVIDERS, { provide: PanelBody, useValue: { fit } }],
    }).compileComponents();
  });

  it('writes in the box laid out for a slim window while the panel is narrow, and beside the portrait once it is not', () => {
    const fixture = TestBed.createComponent(ChatWindowComponent);
    fit.set({ narrow: true, low: false });
    fixture.detectChanges();
    const input = () =>
      fixture.debugElement.query(By.directive(ChatInputComponent)).componentInstance as ChatInputComponent;

    expect(input().narrow()).toBe(true);

    fit.set({ narrow: false, low: false });
    fixture.detectChanges();

    expect(input().narrow()).toBe(false);
  });

  it('writes in the box laid out for a low band while the panel is low', () => {
    const fixture = TestBed.createComponent(ChatWindowComponent);
    fit.set({ narrow: false, low: true });
    fixture.detectChanges();
    const input = () =>
      fixture.debugElement.query(By.directive(ChatInputComponent)).componentInstance as ChatInputComponent;

    expect(input().low()).toBe(true);
    expect(input().narrow()).toBe(false);
  });
});
