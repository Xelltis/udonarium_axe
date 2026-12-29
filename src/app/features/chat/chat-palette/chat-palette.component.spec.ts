import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import {
  type ChatPaletteHandle,
  ChatPaletteRegistryService,
} from '@axe/application/chat/chat-palette-registry.service';
import { PaletteLookService } from '@axe/application/chat/palette-look.service';
import { DisclosureService } from '@axe/application/permission/disclosure.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { localDispatch } from '@axe/core/network/network-messaging';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ChatOutgoing } from '@axe/domain/chat/chat-outgoing';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import type { DockSide } from '@axe/domain/ui/panel-dock';
import { ChatPaletteComponent } from '@axe/features/chat/chat-palette/chat-palette.component';
import { ChatSendService } from '@axe/features/chat/chat-send.service';
import { expectPanelDragRecovery, PanelDragTestHostComponent } from '@axe/testing/panel-drag-recovery';
import { keepPlayersToOwnPieces, sitAsPlayerInRoom } from '@axe/testing/play-limits-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ChatPaletteComponent', () => {
  let component: ChatPaletteComponent;
  let fixture: ComponentFixture<ChatPaletteComponent>;
  let panel: PanelService;
  const made: GameCharacter[] = [];

  const root = () => fixture.nativeElement as HTMLElement;
  const line = (text: string) =>
    [...root().querySelectorAll<HTMLElement>('[data-testid="palette-line-put"]')].find((put) => put.title === text)!;

  beforeEach(async () => {
    PeerCursor.createMyCursor();
    await TestBed.configureTestingModule({
      imports: [ChatPaletteComponent, PanelDragTestHostComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
    fixture = TestBed.createComponent(ChatPaletteComponent);
    component = fixture.componentInstance;
    panel = TestBed.inject(PanelService);
  });

  afterEach(() => {
    keepPlayersToOwnPieces(false);
    vi.restoreAllMocks();
    fixture.destroy();
    for (const piece of made.splice(0)) ObjectStore.instance.remove(piece);
    // The tab list outlives the fixture, so a tab left behind turns up in whatever runs next.
    for (const tab of [...ChatTabList.instance.chatTabs]) tab.destroy();
  });

  function pieceWith(name: string, palette = ''): GameCharacter {
    const piece = GameCharacter.create(name, 1, '');
    piece.chatPalette!.setPalette(palette);
    made.push(piece);
    return piece;
  }

  describe('the pieces it names', () => {
    it('titles itself by the name the reader is shown, anew once that is hidden', async () => {
      vi.spyOn(TestBed.inject(RolePermissionService), 'canSeeHidden').mockReturnValue(false);
      const villain = pieceWith('黒幕');
      component.open(villain);
      TestBed.tick();
      expect(panel.title).toContain('黒幕');

      villain.hideName = true;
      await Promise.resolve();
      TestBed.tick();

      expect(panel.title).toContain('？？？');
      expect(panel.title).not.toContain('黒幕');
    });

    it('tells how many more palettes are out beside the one turned to', () => {
      for (const name of ['ゴブリン', 'ゴーレム', '騎士']) component.open(pieceWith(name));
      TestBed.tick();

      expect(panel.title).toBe('騎士 ほか2体のチャットパレット');
    });

    it('is about the piece while it is the only one out, and about none with more', () => {
      const first = pieceWith('勇者');
      component.open(first);
      TestBed.tick();
      expect(panel.about()).toBe(first);

      component.open(pieceWith('魔法使い'));
      TestBed.tick();

      expect(panel.about()).toBeNull();
    });

    it('closes with the last of them put away by its name', () => {
      const close = vi.spyOn(panel, 'close').mockImplementation(() => undefined);
      for (const name of ['ゴブリン', '騎士']) component.open(pieceWith(name));
      fixture.detectChanges();
      root().querySelector<HTMLElement>('[data-testid="palette-piece-away"]')!.click();
      fixture.detectChanges();
      expect(close).not.toHaveBeenCalled();
      // The title of the window names a piece alone, which has no row of names to be put away from.
      expect(root().querySelector('[data-testid="palette-piece-away"]')).toBeNull();

      component.open(pieceWith('ゴーレム'));
      fixture.detectChanges();
      vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation((_, entries) =>
        entries.find((entry) => entry.name === 'すべて閉じる')!.action!()
      );
      root()
        .querySelector('[data-testid="palette-piece"]')!
        .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
      expect(close).toHaveBeenCalledOnce();
    });

    it('gets out no palette this seat may not see into, or not speak from', () => {
      sitAsPlayerInRoom('me');
      const own = pieceWith('自分の駒');
      own.owner = 'me';
      const theirs = pieceWith('よその駒');
      theirs.owner = 'someone';
      const kept = pieceWith('秘密の駒');
      kept.owner = 'me';
      keepPlayersToOwnPieces(true);
      vi.spyOn(TestBed.inject(DisclosureService), 'canView').mockImplementation((piece) => piece !== kept);

      for (const piece of [own, theirs, kept]) component.open(piece);

      expect(component.desk.pieces()).toEqual([own]);
    });

    it('goes once the last piece it has out is gone from the room, and not before', () => {
      const [goblin, golem] = ['ゴブリン', 'ゴーレム'].map((name) => pieceWith(name));
      for (const piece of [goblin, golem]) component.open(piece);
      const close = vi.spyOn(panel, 'close').mockImplementation(() => undefined);
      const leave = (piece: GameCharacter) => {
        piece.destroy();
        localDispatch('DELETE_GAME_OBJECT', { aliasName: piece.aliasName, identifier: piece.identifier }, 'peer-b');
      };

      leave(golem);
      expect(component.desk.pieces()).toEqual([goblin]);
      expect(close).not.toHaveBeenCalled();
      leave(goblin);

      expect(close).toHaveBeenCalled();
    });
  });

  it('lets the panel take the pointer again once the drag ends', async () => {
    await expectPanelDragRecovery(ChatPaletteComponent, {
      beforeOpen: () => {
        if (ChatTabList.instance.chatTabs.length < 1) ChatTabList.instance.addChatTab('テストタブ');
      },
      initialize: (opened) => opened.open(pieceWith('テスト')),
    });
  });

  describe('who writes in its box', () => {
    it('is the piece turned to, until the reader chooses another, who then stays', () => {
      const goblin = pieceWith('ゴブリン');
      const golem = pieceWith('ゴーレム');
      component.open(goblin);
      expect(component.sendFrom()).toBe(goblin.identifier);
      component.open(golem);
      expect(component.sendFrom()).toBe(golem.identifier);

      fixture.detectChanges();
      component.chatInputComponent()!.sendFrom = PeerCursor.myCursor.identifier;
      component.open(goblin);

      expect(component.sendFrom()).toBe(PeerCursor.myCursor.identifier);
    });

    it('is told by the field over it, for a game master too, with no button for it besides', () => {
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      component.open(pieceWith('ゴブリン'));
      component.open(pieceWith('ゴーレム'));
      fixture.detectChanges();

      expect(root().querySelector('[data-testid="chat-input-speaker-name"]')!.textContent).toBe('ゴーレム');
      expect(root().querySelector('[data-testid="palette-speak-as"]')).toBeNull();
    });

    it('offers a piece set to say nothing in the chat, which is spoken from here', () => {
      const silent = pieceWith('無口');
      silent.nonTalkFlag = true;
      component.open(silent);
      fixture.detectChanges();

      expect(component.chatInputComponent()!.gameCharacters()).toContain(silent);
      expect(component.sendFrom()).toBe(silent.identifier);
    });
  });

  describe('a line of a palette', () => {
    let tab: ChatTab;
    let goblin: GameCharacter;

    beforeEach(() => {
      tab = ChatTabList.instance.addChatTab('テストタブ');
      goblin = pieceWith('ゴブリン', '2d6+3 棍棒\n◆防御\n2d6+4 回避');
      component.open(goblin);
      component.chatTabidentifier.set(tab.identifier);
      fixture.detectChanges();
    });

    it('goes into the box pressed, and is sent from there pressed again', () => {
      const send = vi.spyOn(component.chatInputComponent()!, 'sendChat').mockImplementation(() => undefined);

      line('2d6+3 棍棒').click();
      expect(component.chatInputComponent()!.text).toBe('2d6+3 棍棒');
      expect(send).not.toHaveBeenCalled();
      line('2d6+3 棍棒').click();

      expect(send).toHaveBeenCalledTimes(1);
    });

    it('goes in from a search pressed or taken with Enter, which sends nothing', () => {
      const send = vi.spyOn(component.chatInputComponent()!, 'sendChat').mockImplementation(() => undefined);
      const search = root().querySelector<HTMLInputElement>('[data-testid="palette-search"]')!;
      search.value = '回避';
      search.dispatchEvent(new Event('input'));
      fixture.detectChanges();

      search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      expect(component.chatInputComponent()!.text).toBe('2d6+4 回避');
      expect(send).not.toHaveBeenCalled();

      const result = root().querySelector<HTMLElement>('[data-result-line]')!;
      result.click();
      result.click();
      expect(send).toHaveBeenCalledTimes(1);
    });

    it('is put away by Escape wherever the keys are in the window', () => {
      component.chatInputComponent()!.text = '書きかけ';
      line('2d6+3 棍棒').click();

      line('2d6+3 棍棒').dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      );

      expect(component.chatInputComponent()!.text).toBe('書きかけ');
    });

    it('is sent as every chat box sends one, with all that was picked for it', () => {
      const send = vi.spyOn(TestBed.inject(ChatSendService), 'send').mockImplementation(() => undefined);
      const outgoing: ChatOutgoing = {
        text: 'こんにちは',
        gameSystem: null,
        sendFrom: goblin.identifier,
        sendTo: '',
        portraitIndex: 0,
        messColor: '#112233',
        messBubbleLight: '#ffeeee',
        messBubbleDark: '#332211',
        replyTo: '',
        quoteOf: '',
        toTicker: true,
        stamp: { id: 'roll:critical', words: '［クリティカル!］' },
        targetNumber: 15,
        vnEmote: 'shake',
      };

      component.sendChat(outgoing);

      expect(send).toHaveBeenCalledExactlyOnceWith(tab, outgoing);
    });

    it('goes out with the staging picked for it, and a reference nothing answers kept as it is written', () => {
      const said = vi.spyOn(TestBed.inject(ChatMessageService), 'sendMessage').mockReturnValue(null);

      component.sendChat({
        text: '2d6+{無い項目} 判定',
        gameSystem: null,
        sendFrom: goblin.identifier,
        sendTo: '',
        portraitIndex: 0,
        messColor: '#112233',
        replyTo: '',
        quoteOf: '',
        toTicker: false,
        vnEmote: 'shake',
      });

      expect(said.mock.calls[0][1]).toBe('2d6+{無い項目} 判定');
      expect(said.mock.calls[0][12]).toBe('shake');
    });
  });

  describe('beside a chat window', () => {
    function chatWindow() {
      return {
        kind: 'chat' as const,
        openPalette: () => true,
        showsPalette: () => false,
        goesAlong: () => false,
        putPaletteAway: vi.fn(),
        bringForward: vi.fn(),
        takeOver: vi.fn(),
        lines: {
          press: vi.fn(),
          say: vi.fn(),
          take: vi.fn(),
          tab: vi.fn(() => 'its tab'),
          speaker: vi.fn(() => ''),
          speakAs: vi.fn(),
          speakAlong: vi.fn(),
          mayTake: vi.fn(() => true),
          putLineAwayByKey: vi.fn(),
          switchTabByKey: vi.fn(),
        },
      } satisfies ChatPaletteHandle;
    }

    it('has no box of its own, and hands the lines pressed in it to that of the chat window', () => {
      const goblin = pieceWith('ゴブリン', '2d6 棍棒');
      component.open(goblin);
      const { lines, ...chat } = chatWindow();
      TestBed.inject(ChatPaletteRegistryService).register({ ...chat, lines });
      fixture.detectChanges();
      expect(root().querySelector('chat-input')).toBeNull();

      line('2d6 棍棒').click();
      root().querySelector<HTMLElement>('[data-testid="palette-line-send"]')!.click();
      line('2d6 棍棒').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

      const handed = expect.objectContaining({ sayers: [goblin.identifier] });
      expect(lines.press).toHaveBeenCalledExactlyOnceWith(handed);
      expect(lines.say).toHaveBeenCalledExactlyOnceWith(handed);
      expect(lines.putLineAwayByKey).toHaveBeenCalledOnce();

      const arrow = new KeyboardEvent('keydown', { key: 'ArrowLeft', ctrlKey: true, bubbles: true });
      line('2d6 棍棒').dispatchEvent(arrow);
      expect(lines.switchTabByKey).toHaveBeenCalledExactlyOnceWith(arrow, -1);
    });

    it('has one while the chat window is open on a tab this seat may not speak in', () => {
      component.open(pieceWith('ゴブリン', '2d6 棍棒'));
      const chat = chatWindow();
      chat.lines.mayTake.mockReturnValue(false);
      TestBed.inject(ChatPaletteRegistryService).register(chat);
      fixture.detectChanges();

      expect(root().querySelector('chat-input')).not.toBeNull();
      line('2d6 棍棒').click();
      expect(chat.lines.press).not.toHaveBeenCalled();
    });

    /** What the menu of the window offers, by name; pressing one of them where it is named. */
    function menu(press?: string): string[] {
      const open = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => undefined);
      root().querySelector<HTMLElement>('[data-testid="palette-more"]')!.click();
      const entries = open.mock.calls.at(-1)![1] as { name: string; action: () => void }[];
      open.mockRestore();
      entries.find(({ name }) => name === press)?.action();
      fixture.detectChanges();
      return entries.map(({ name }) => name);
    }

    it('has a box of its own once the reader gives it one, on the tab the chat shows, and says its lines from there', () => {
      const tabs = [ChatTabList.instance.addChatTab('一枚目'), ChatTabList.instance.addChatTab('二枚目')];
      component.open(pieceWith('ゴブリン', '2d6 棍棒'));
      const chat = chatWindow();
      chat.lines.tab.mockReturnValue(tabs[1].identifier);
      TestBed.inject(ChatPaletteRegistryService).register(chat);
      fixture.detectChanges();

      root().querySelector<HTMLElement>('[data-testid="palette-show-box"]')!.click();
      fixture.detectChanges();
      line('2d6 棍棒').click();

      expect(component.chatTabidentifier()).toBe(tabs[1].identifier);
      expect(component.chatInputComponent()!.text).toBe('2d6 棍棒');
      expect(chat.lines.press).not.toHaveBeenCalled();

      expect(menu('入力欄をしまう')).toEqual(['入力欄をしまう', 'チャットに戻す', 'パレットの表示を変える']);
      expect(root().querySelector('chat-input')).toBeNull();
      expect(menu()[0]).toBe('入力欄を付ける');
    });

    it('opens as the one before it was left, with a box or without', () => {
      TestBed.inject(ChatPaletteRegistryService).register(chatWindow());
      const boxed = () => {
        fixture.destroy();
        fixture = TestBed.createComponent(ChatPaletteComponent);
        component = fixture.componentInstance;
        component.open(pieceWith('ゴブリン', '2d6 棍棒'));
        fixture.detectChanges();
        return root().querySelector('chat-input') !== null;
      };
      expect(boxed()).toBe(false);

      root().querySelector<HTMLElement>('[data-testid="palette-show-box"]')!.click();
      expect(boxed()).toBe(true);
    });

    it('grows by what the box takes as it comes, and gives the size back as it goes', () => {
      component.open(pieceWith('ゴブリン', '2d6 棍棒'));
      TestBed.inject(ChatPaletteRegistryService).register(chatWindow());
      vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
        return this.querySelector('chat-input') ? 130 : 40;
      });
      const asked: unknown[] = [];
      panel.resizeRequest$.subscribe((size) => asked.push(size));
      [panel.width, panel.height] = [400, 500];
      fixture.detectChanges();
      expect(asked).toEqual([]);

      root().querySelector<HTMLElement>('[data-testid="palette-show-box"]')!.click();
      fixture.detectChanges();
      menu('入力欄をしまう');

      expect(asked).toEqual([{ width: 400, height: 590 }, null]);
    });

    it('goes over to another window of palettes, offered to while one stands', () => {
      const [goblin, golem] = ['ゴブリン', 'ゴーレム'].map((name) => pieceWith(name));
      for (const one of [goblin, golem]) component.open(one);
      fixture.detectChanges();
      expect(menu()).not.toContain('ほかのパレットの窓とまとめる');
      const openPalette = vi.fn(() => true);
      const other = { ...chatWindow(), kind: 'palette' as const, openPalette };
      TestBed.inject(ChatPaletteRegistryService).register(other);
      fixture.detectChanges();
      const close = vi.spyOn(panel, 'close').mockImplementation(() => undefined);

      menu('ほかのパレットの窓とまとめる');

      expect(openPalette.mock.calls.flat()).toEqual([goblin.identifier, golem.identifier, golem.identifier]);
      expect(close).toHaveBeenCalledOnce();
    });

    it('has its lines run on beside the box in a band, where there is no height for the one over the other', () => {
      component.open(pieceWith('ゴブリン', '2d6 棍棒'));
      TestBed.inject(ChatPaletteRegistryService).register(chatWindow());
      const asked = vi.fn();
      panel.resizeRequest$.subscribe(asked);
      const side = signal<DockSide>('bottom');
      Object.defineProperty(panel, 'dockedAt', { value: side });
      fixture.detectChanges();
      const flows = () => root().querySelector('chat-palette-list > div')!.className.includes('column-fill');
      const at = (id: string) => root().querySelectorAll<HTMLElement>(`[data-testid="${id}"]`);
      expect([flows(), at('palette-show-box').length, at('palette-said-in-chat').length]).toEqual([true, 1, 0]);
      expect(root().classList.contains('flex-col')).toBe(false);

      at('palette-show-box')[0].click();
      fixture.detectChanges();
      TestBed.tick();
      expect([root().querySelector('chat-input') !== null, at('palette-speak-as').length]).toEqual([true, 0]);
      expect(asked).not.toHaveBeenCalled();

      side.set('left');
      fixture.detectChanges();
      expect([flows(), root().classList.contains('flex-col')]).toEqual([false, true]);
    });

    describe('with something being written in its box', () => {
      const text = 'まだ誰にも言えない話';
      const whispered = 'someone';
      let goblin: GameCharacter;
      let close: ReturnType<typeof vi.spyOn>;
      const box = () => component.chatInputComponent();
      const tick = () => {
        fixture.detectChanges();
        TestBed.tick();
        fixture.detectChanges();
      };

      beforeEach(() => {
        TestBed.inject(PaletteLookService).setOwnBox(true);
        fixture.destroy();
        fixture = TestBed.createComponent(ChatPaletteComponent);
        component = fixture.componentInstance;
        goblin = pieceWith('ゴブリン');
        component.open(goblin);
        const registry = TestBed.inject(ChatPaletteRegistryService);
        registry.register({ ...chatWindow(), kind: 'palette' as const });
        registry.register(chatWindow());
        close = vi.spyOn(TestBed.inject(PanelService), 'close').mockImplementation(() => undefined);
        tick();
      });

      afterEach(() => TestBed.inject(PaletteLookService).setOwnBox(false));

      const write = () => {
        box()!.text = text;
        box()!.sendTo = whispered;
        tick();
      };
      const ways: [string, () => void][] = [
        ['joined to another window', () => menu('ほかのパレットの窓とまとめる')],
        ['handed back to the chat', () => menu('チャットに戻す')],
        [
          'with its last palette put away',
          () => (component as unknown as { goUnlessWriting(): void }).goUnlessWriting(),
        ],
        ['with its last piece deleted', () => goblin.destroy()],
      ];

      it('has it there again, to whoever it was for, as the box is put away and got out again', () => {
        write();
        menu('入力欄をしまう');
        tick();
        expect(box()).toBeUndefined();

        root().querySelector<HTMLElement>('[data-testid="palette-show-box"]')!.click();
        tick();

        expect([box()!.text, box()!.sendTo]).toEqual([text, whispered]);
      });

      it.each(ways)('stays with it, its palettes gone, %s, and goes where nothing is written', async (_way, go) => {
        write();
        go();
        await vi.waitFor(() => expect(TestBed.inject(PanelService).about()).toBeNull());
        tick();

        expect(close).not.toHaveBeenCalled();
        expect(component.desk.pieces()).toEqual([]);
        expect([box()!.text, box()!.sendTo]).toEqual([text, whispered]);

        box()!.text = '';
        tick();
        component.open(pieceWith('オーク'));
        tick();
        (component as unknown as { goUnlessWriting(): void }).goUnlessWriting();
        expect(close).toHaveBeenCalled();
      });

      it('takes it along as the window itself is moved elsewhere', () => {
        write();
        const told = vi.fn();
        component.keep(told);
        fixture.destroy();
        const [state] = told.mock.calls[0];
        expect(state.writing).toMatchObject({ text, sendTo: whispered });

        fixture = TestBed.createComponent(ChatPaletteComponent);
        component = fixture.componentInstance;
        component.takeOver(state);
        tick();

        expect([box()!.text, box()!.sendTo]).toEqual([text, whispered]);
      });
    });

    it('has the button to speak as the piece turned to by the words that its lines go into the chat', () => {
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      const goblin = pieceWith('ゴブリン');
      component.open(goblin);
      const chat = chatWindow();
      chat.lines.speaker.mockReturnValue(PeerCursor.myCursor.identifier);
      TestBed.inject(ChatPaletteRegistryService).register(chat);
      fixture.detectChanges();

      root().querySelector<HTMLElement>('[data-testid="palette-speak-as"]')!.click();

      expect(chat.lines.speakAs).toHaveBeenCalledExactlyOnceWith(goblin.identifier);
    });

    it('hands its palettes back to it and goes, and offers to only while one stands', () => {
      const goblin = pieceWith('ゴブリン');
      component.open(goblin);
      fixture.detectChanges();
      expect(menu()).toEqual(['パレットの表示を変える']);

      const chat = chatWindow();
      TestBed.inject(ChatPaletteRegistryService).register(chat);
      fixture.detectChanges();
      const close = vi.spyOn(panel, 'close').mockImplementation(() => undefined);
      menu('チャットに戻す');

      expect(chat.takeOver).toHaveBeenCalledWith({
        pieces: [goblin.identifier],
        turnedTo: goblin.identifier,
        saidByAll: [],
        spokenAs: '',
      });
      expect(close).toHaveBeenCalled();
    });

    it('is known as a window showing a palette while it stands, and tells what it held as it goes', () => {
      const registry = TestBed.inject(ChatPaletteRegistryService);
      const goblin = pieceWith('ゴブリン');
      const golem = pieceWith('ゴーレム');
      component.open(goblin);
      component.open(golem);
      const told = vi.fn();
      component.keep(told);
      fixture.detectChanges();
      expect(registry.showing(golem.identifier)?.kind).toBe('palette');
      // The other one is out, but behind it.
      expect(registry.showing(goblin.identifier)).toBeNull();

      fixture.destroy();

      expect(registry.active()).toBeNull();
      expect(told).toHaveBeenCalledWith(expect.objectContaining({ pieces: [goblin.identifier, golem.identifier] }));
    });
  });

  describe('the tabs lines are sent to', () => {
    let tabs: ChatTab[];

    function tabNames(): string[] {
      const names = root().querySelectorAll('[data-testid="chat-input-tab"] option');
      return [...names].map((name) => name.textContent!.trim());
    }

    beforeEach(() => {
      tabs = [ChatTabList.instance.addChatTab('一枚目'), ChatTabList.instance.addChatTab('二枚目')];
      fixture.destroy();
      fixture = TestBed.createComponent(ChatPaletteComponent);
      component = fixture.componentInstance;
      component.open(pieceWith('術者'));
      fixture.detectChanges();
    });

    it('starts on the first tab', () => {
      expect(component.chatTabidentifier()).toBe(tabs[0].identifier);
    });

    it('moves to the first tab left where the one chosen goes', async () => {
      component.chatTabidentifier.set(tabs[1].identifier);
      tabs[1].destroy();
      await fixture.whenStable();

      expect(component.chatTabidentifier()).toBe(tabs[0].identifier);
    });

    it('moves on to the next tab as the wheel turns over them, as the chat window does', () => {
      const field = root().querySelector('[data-testid="chat-input-tab"]')!;

      field.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true }));
      fixture.detectChanges();

      expect(component.chatTabidentifier()).toBe(tabs[1].identifier);
    });

    it('leaves out a tab this seat may not read, and moves off it', () => {
      component.chatTabidentifier.set(tabs[1].identifier);
      fixture.detectChanges();

      PeerCursor.myCursor.role = PeerRole.Player;
      tabs[1].plCanView = false;
      TestBed.inject(ObjectChangeService).notifyChanged(tabs[1].identifier);
      TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);
      fixture.detectChanges();

      expect(tabNames()).toEqual(['一枚目']);
      expect(component.chatTabidentifier()).toBe(tabs[0].identifier);
    });

    it('shows the input as read only in a tab this seat may not speak in', () => {
      PeerCursor.myCursor.role = PeerRole.Player;
      tabs[0].plCanSpeak = false;
      TestBed.inject(ObjectChangeService).notifyChanged(tabs[0].identifier);
      TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);
      fixture.detectChanges();

      const input = root().querySelector('chat-input')!;
      expect(input.querySelector('textarea[name="chat-input-text"]')).toBeNull();
    });
  });

  describe('a palette opened before the room’s tabs have come', () => {
    it('moves on from the system tab it fell on to the room’s tab once that comes', () => {
      const system = ChatTabList.instance.ensureSystemTab();
      component.open(pieceWith('術者'));
      fixture.detectChanges();
      expect(component.chatTabidentifier()).toBe(system.identifier);

      const main = ChatTabList.instance.addChatTab('メインタブ');
      fixture.detectChanges();

      expect(component.chatTabidentifier()).toBe(main.identifier);
    });
  });
});
