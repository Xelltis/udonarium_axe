import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ChatLineEditService } from '@axe/application/chat/chat-line-edit.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { ChatPaletteRegistryService } from '@axe/application/chat/chat-palette-registry.service';
import { ChatPreferencesService } from '@axe/application/chat/chat-preferences.service';
import { PortraitScaleService } from '@axe/application/chat/portrait-scale.service';
import { NO_SYSTEM_AVATAR, SystemAvatarService } from '@axe/application/chat/system-avatar.service';
import { LanguageService } from '@axe/application/i18n/language.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { ThemeService } from '@axe/application/ui/theme.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { VisualNovelModeService } from '@axe/application/ui/visual-novel-mode.service';
import { AudioStorage } from '@axe/core/storage/audio-storage';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ModelStorage } from '@axe/core/storage/model-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GRAVEYARD_LOCATION } from '@axe/domain/character/character-control';
import { usePortraitFolder } from '@axe/domain/character/character-portrait';
import { GameCharacter } from '@axe/domain/character/game-character';
import { addPortraitFolder, putPortraitsIn, setPortraitScale } from '@axe/domain/character/portrait-folders';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { DataElement } from '@axe/domain/data/data-element';
import { DiceBot } from '@axe/domain/dice/dice-bot';
import { AudioTag } from '@axe/domain/media/audio-tag';
import { Jukebox } from '@axe/domain/media/jukebox';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { CONCEALED_LOCATION } from '@axe/domain/tabletop/board-switch/concealed-place';
import { TurnState } from '@axe/domain/tabletop/turn-state';
import { DOCK_ISLAND_GAP_PX, tableRangeOf } from '@axe/domain/ui/panel-dock';
import { leftOfSlot, VN_STAGE_SLOT_COUNT } from '@axe/domain/visual-novel/vn-stage-cast';
import { chatStreamPanelName } from '@axe/features/chat/chat-stream/chat-stream-panel.service';
import { VisualNovelOverlayComponent } from '@axe/features/visual-novel/visual-novel-overlay/visual-novel-overlay.component';
import {
  VN_BACKLOG_PANEL,
  VN_DIRECTION_PANEL,
  VN_DISPLAY_PANEL,
  VN_EMOTE_PANEL,
  VN_SHEET_PANEL,
} from '@axe/features/visual-novel/visual-novel-panels';
import { VisualNovelPlaybackService } from '@axe/features/visual-novel/visual-novel-playback.service';
import { VisualNovelSceneService } from '@axe/features/visual-novel/visual-novel-scene.service';
import { VisualNovelSettingsService } from '@axe/features/visual-novel/visual-novel-settings.service';
import { VisualNovelSoundBoardComponent } from '@axe/features/visual-novel/visual-novel-sound-board/visual-novel-sound-board.component';
import { VnStageCastService } from '@axe/features/visual-novel/vn-stage-cast.service';
import { installPanelLayer } from '@axe/testing/panel-layer';
import { keepPlayersToOwnPieces, pieceHeldBy, sitAsPlayerInRoom } from '@axe/testing/play-limits-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { BalloonOutlineComponent } from '@axe/ui/balloon/balloon-outline.component';
import { EffectPictureComponent } from '@axe/ui/components/effect-picture/effect-picture.component';
import { TranslocoService } from '@jsverse/transloco';
import GameSystemClass from 'bcdice/lib/game_system';

describe('VisualNovelOverlayComponent', () => {
  let component: VisualNovelOverlayComponent;
  let fixture: ComponentFixture<VisualNovelOverlayComponent>;
  let tab: ChatTab;
  let nextTimestamp = 1000;
  let nextImageId = 0;
  let nextCharacterId = 0;
  const charactersByName = new Map<string, GameCharacter>();

  function characterFor(name: string): GameCharacter {
    let character = charactersByName.get(name);
    if (!character) {
      character = new GameCharacter(`vn-char-${nextCharacterId++}`);
      character.initialize();
      charactersByName.set(name, character);
    }
    return character;
  }

  // A line with a portrait counts as spoken by a character, tying the sender to the picture.
  function addMessage(text: string, name = 'アリス', imageIdentifier = '', imagePos?: number): void {
    const context: Record<string, unknown> = {
      from: 'test-user',
      name,
      text,
      timestamp: nextTimestamp++,
      imageIdentifier,
    };
    if (imageIdentifier.length > 0) context['sendFrom'] = characterFor(name).identifier;
    if (imagePos != null) context['imagePos'] = imagePos;
    tab.addMessage(context);
  }

  function addImage(): string {
    return ImageStorage.instance.add(`test://vn/image-${nextImageId++}.png`).identifier;
  }

  function ensureJukebox(): Jukebox {
    let jukebox = ObjectStore.instance.get<Jukebox>('Jukebox');
    if (!jukebox) {
      jukebox = new Jukebox('Jukebox');
      jukebox.initialize();
    }
    return jukebox;
  }

  let removePanelLayer: (() => void) | undefined;

  function createComponent(): void {
    TestBed.inject(VisualNovelPlaybackService).setChatTab(tab.identifier);
    fixture = TestBed.createComponent(VisualNovelOverlayComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  beforeEach(async () => {
    PeerCursor.createMyCursor();
    TestBed.configureTestingModule({
      imports: [VisualNovelOverlayComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
  });

  beforeEach(() => {
    tab = ChatTabList.instance.addChatTab('テストタブ');
    removePanelLayer = installPanelLayer();
  });

  afterEach(() => {
    fixture?.destroy();
    removePanelLayer?.();
    tab?.destroy();
    for (const character of charactersByName.values()) character.destroy();
    charactersByName.clear();
    AudioStorage.instance.audios.forEach((a) => AudioStorage.instance.delete(a.identifier));
    ObjectStore.instance.getObjects(AudioTag).forEach((t) => ObjectStore.instance.delete(t, false));
    localStorage.removeItem('vn-settings');
    PeerCursor.myCursor.role = PeerRole.Player;
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('should create', () => {
    createComponent();
    expect(component).toBeTruthy();
  });

  it('opens on the first chat tab', () => {
    createComponent();
    expect(component.chatTabIdentifier).toBe(tab.identifier);
    expect(component.chatTab()).toBe(tab);
  });

  it('offers the system tab to read under its name in the reader language', () => {
    const system = ChatTabList.instance.ensureSystemTab();
    try {
      TestBed.inject(TranslocoService).setActiveLang('en');
      createComponent();

      const offered = [...(fixture.nativeElement as HTMLElement).querySelectorAll('option')].map((option) =>
        option.textContent?.trim()
      );
      expect(offered).toContain('System');
      expect(offered).not.toContain('システム');
    } finally {
      system.destroy();
    }
  });

  it('follows the newest message', () => {
    addMessage('一つ目');
    addMessage('二つ目');
    createComponent();
    expect(component.currentMessage()?.text).toBe('二つ目');
    expect(component.isLatest()).toBe(true);
  });

  it('shows the whole line at once when it is advanced mid-type', () => {
    addMessage('こんにちは、世界！');
    createComponent();
    expect(component.isTyping()).toBe(true);
    component.advance();
    expect(component.isTyping()).toBe(false);
    expect(component.displayedText()).toBe('こんにちは、世界！');
  });

  it('types the characters out one after another', () => {
    vi.useFakeTimers();
    addMessage('あいうえお');
    createComponent();
    expect(component.displayedText()).toBe('');
    vi.advanceTimersByTime(60);
    expect(component.displayedText()).toBe('あい');
    vi.advanceTimersByTime(300);
    expect(component.displayedText()).toBe('あいうえお');
    expect(component.isTyping()).toBe(false);
  });

  it('writes a reading over its word as the line is typed, never the notation', () => {
    vi.useFakeTimers();
    addMessage('あ|漢字《かんじ》い');
    createComponent();
    vi.advanceTimersByTime(60);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('ruby.chat-ruby rb')?.textContent).toBe('漢');
    expect(host.querySelector('ruby.chat-ruby rt')?.textContent).toBe('かんじ');

    vi.advanceTimersByTime(300);
    fixture.detectChanges();
    expect(component.displayedText()).toBe('あ漢字い');
    expect(host.querySelector('ruby.chat-ruby rb')?.textContent).toBe('漢字');
    expect(host.textContent).not.toMatch(/[|｜《》]/);
  });

  it('goes back, forward and to the latest through the history', () => {
    addMessage('m1');
    addMessage('m2');
    addMessage('m3');
    createComponent();
    component.advance();

    component.back();
    fixture.detectChanges();
    expect(component.currentIndex()).toBe(1);
    expect(component.currentMessage()?.text).toBe('m2');
    expect(component.displayedText()).toBe('m2');
    expect(component.isLatest()).toBe(false);

    component.back();
    fixture.detectChanges();
    expect(component.currentIndex()).toBe(0);

    component.back();
    expect(component.currentIndex()).toBe(0);

    component.advance();
    fixture.detectChanges();
    expect(component.currentIndex()).toBe(1);

    component.toLatest();
    fixture.detectChanges();
    expect(component.isLatest()).toBe(true);
    expect(component.currentMessage()?.text).toBe('m3');
  });

  it('shows a new message while it is on the latest', () => {
    addMessage('m1');
    createComponent();
    component.advance();
    addMessage('m2');
    fixture.detectChanges();
    expect(component.currentMessage()?.text).toBe('m2');
  });

  it('stays put while it is reading an older one', () => {
    addMessage('m1');
    addMessage('m2');
    createComponent();
    component.advance();
    component.back();
    fixture.detectChanges();
    addMessage('m3');
    fixture.detectChanges();
    expect(component.currentIndex()).toBe(0);
    expect(component.currentMessage()?.text).toBe('m1');
    expect(component.isLatest()).toBe(false);
  });

  it('sends to the tab that is open', async () => {
    createComponent();
    const chatMessageService = TestBed.inject(ChatMessageService);
    const sendSpy = vi.spyOn(chatMessageService, 'sendMessage').mockReturnValue(null as unknown as ChatMessage);
    const forLine = vi.spyOn(DiceBot, 'gameSystemForLineAsync').mockResolvedValue(null as unknown as GameSystemClass);

    component.text.set('  やあ  ');
    component.send();
    await vi.waitFor(() => expect(sendSpy).toHaveBeenCalled(), { timeout: 5000 });

    expect(forLine).toHaveBeenCalledWith(expect.any(String), 'やあ');
    expect(sendSpy).toHaveBeenCalledWith(
      tab,
      'やあ',
      null,
      PeerCursor.myCursor.identifier,
      '',
      0,
      expect.any(String),
      [{ text: 'やあ', object: null }],
      [],
      '',
      '',
      { light: '', dark: '' },
      undefined,
      undefined,
      undefined
    );
    expect(component.text()).toBe('');
  });

  it('says a round command first, moves the round, and then says the rest', async () => {
    createComponent();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    const turns = TestBed.inject(TurnOrderService);
    turns.reset();
    const rounds: number[] = [];
    const sendSpy = vi.spyOn(TestBed.inject(ChatMessageService), 'sendMessage').mockImplementation(() => {
      rounds.push(TurnState.instance.round);
      return null as unknown as ChatMessage;
    });
    vi.spyOn(DiceBot, 'gameSystemForLineAsync').mockResolvedValue(null as unknown as GameSystemClass);

    component.text.set('&RS 始めます');
    component.send();
    await vi.waitFor(() => expect(sendSpy).toHaveBeenCalledTimes(2), { timeout: 5000 });

    expect(sendSpy.mock.calls.map((call) => call[1])).toEqual(['&RS', '始めます']);
    expect(rounds).toEqual([0, 1]);
    turns.reset();
    TurnState.instance.history = '[]';
  });

  it('sends nothing for an empty line', async () => {
    createComponent();
    const chatMessageService = TestBed.inject(ChatMessageService);
    const sendSpy = vi.spyOn(chatMessageService, 'sendMessage');
    component.text.set('   ');
    component.send();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(sendSpy).not.toHaveBeenCalled();
  });

  it('leaves the novel mode on escape', () => {
    createComponent();
    const vnMode = TestBed.inject(VisualNovelModeService);
    vnMode.activate();
    component.onKeydown(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(vnMode.active()).toBe(false);
  });

  describe('the buttons round the stage', () => {
    function button(titleKey: string): HTMLButtonElement {
      const title = TestBed.inject(TRANSLATE_FN)(titleKey);
      return (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(`button[title="${title}"]`)!;
    }

    it('leaves the novel mode from its exit button', () => {
      createComponent();
      const vnMode = TestBed.inject(VisualNovelModeService);
      vnMode.activate();

      button('feature.visualNovel.exit').click();

      expect(vnMode.active()).toBe(false);
    });

    it('keeps the log open while the staging window is opened beside it', () => {
      addMessage('m1');
      createComponent();

      button('feature.visualNovel.log').click();
      fixture.detectChanges();
      button('feature.visualNovel.emote.title').click();

      expect(component.isBacklogOpen()).toBe(true);
      expect(component.isEmotePanelOpen()).toBe(true);
    });

    it('opens the stream of the tab being read in a window of its own, and puts it away again', async () => {
      addMessage('m1');
      createComponent();
      const panels = TestBed.inject(PanelService);
      const stream = chatStreamPanelName(tab.identifier);

      button('feature.chat.stream.title').click();
      await vi.waitFor(() => expect(panels.hasSingle(stream)).toBe(true));
      fixture.detectChanges();
      button('feature.chat.stream.title').click();

      expect(panels.hasSingle(stream)).toBe(false);
    });
  });

  it('lists its keys from the list of keys', () => {
    createComponent();
    component.toggleShortcutHelp();
    fixture.detectChanges();

    const rows = [...fixture.nativeElement.querySelectorAll('dt')].map((term: HTMLElement) => [
      term.textContent?.trim(),
      term.nextElementSibling?.textContent?.trim(),
    ]);
    expect(rows[0]).toEqual(['Enter / Space / → / ↓', '次へ進む / 全文表示']);
    expect(rows.at(-1)).toEqual(['Esc', '閉じる / 終了']);
    expect(rows).toHaveLength(8);
  });

  it('does not advance the text from a key pressed in a field', () => {
    addMessage('こんにちは');
    createComponent();
    const input = document.createElement('input');
    const event = new KeyboardEvent('keydown', { key: ' ' });
    Object.defineProperty(event, 'target', { value: input });
    const before = component.displayedText();
    component.onKeydown(event);
    expect(component.displayedText()).toBe(before);
  });

  it('puts several speakers on stage at once', () => {
    addMessage('こんにちは', 'アリス', addImage());
    addMessage('やあ', 'ボブ', addImage());
    createComponent();
    const stage = component.stageCharacters();
    expect(stage).toHaveLength(2);
    expect(stage.map((chara) => chara.name)).toContain('アリス');
    expect(stage.find((chara) => chara.isActive)?.name).toBe('ボブ');
    expect(stage.every((chara) => chara.url.length > 0)).toBe(true);
  });

  it('stands a speaker whose piece is drawn as a 3D model held here as that model, and the rest as their pictures', () => {
    addMessage('こんにちは', 'アリス', addImage());
    addMessage('やあ', 'ボブ', addImage());
    characterFor('アリス').modelIdentifier = 'knight';
    characterFor('ボブ').modelIdentifier = 'not-held';
    vi.spyOn(TestBed.inject(ModelStorage), 'get').mockImplementation(
      (identifier) => (identifier === 'knight' ? { isReady: true, url: 'blob:knight' } : null) as never
    );
    createComponent();
    fixture.detectChanges();

    const stage = fixture.nativeElement as HTMLElement;
    expect(stage.querySelectorAll('[data-testid="vn-stage-model"]')).toHaveLength(1);
    expect(stage.querySelectorAll('img[alt="アリス"]')).toHaveLength(0);
    expect(stage.querySelectorAll('img[alt="ボブ"]')).toHaveLength(1);
  });

  describe('the effects a portrait on the stage is drawn with', () => {
    const effectPictures = () =>
      fixture.debugElement.queryAll(By.directive(EffectPictureComponent)).map((drawn) => ({
        element: drawn.nativeElement as HTMLElement,
        picture: drawn.componentInstance as EffectPictureComponent,
      }));

    it('are those of the line it stands for, moving until the staging is turned down; the rest stand as they were', () => {
      characterFor('アリス').pictureEffects = 'color:mono motion:float';
      addMessage('こんにちは', 'アリス', addImage());
      addMessage('やあ', 'ボブ', addImage());
      createComponent();
      characterFor('アリス').pictureEffects = '';
      fixture.detectChanges();

      const [alice] = effectPictures();
      expect(effectPictures()).toHaveLength(1);
      expect([alice.picture.effects(), alice.picture.moving(), alice.picture.alt()]).toEqual([
        'color:mono motion:float',
        true,
        'アリス',
      ]);
      expect((fixture.nativeElement as HTMLElement).querySelector('img[alt="ボブ"]')?.parentElement?.tagName).toBe(
        'DIV'
      );

      TestBed.inject(VisualNovelSettingsService).setReduceMotion(true);
      fixture.detectChanges();
      expect(alice.picture.moving()).toBe(false);
    });

    it('lie inside the flip and the emphasis, which go on as they did', () => {
      tab.addMessage({
        from: 'test-user',
        name: 'アリス',
        text: 'ふふ',
        timestamp: nextTimestamp++,
        imageIdentifier: addImage(),
        sendFrom: characterFor('アリス').identifier,
        vnEmote: 'flip',
        pictureEffects: 'blink:flash/green',
      });
      createComponent();
      fixture.detectChanges();

      const [alice] = effectPictures();
      expect(alice.element.classList).toContain('-scale-x-100');
      expect(alice.element.parentElement?.parentElement?.classList).toContain('scale-105');
    });

    it('colour the canvas of a speaker standing as a model, the model inside the picture', () => {
      characterFor('アリス').pictureEffects = 'color:tint/blue';
      addMessage('こんにちは', 'アリス', addImage());
      characterFor('アリス').modelIdentifier = 'knight';
      vi.spyOn(TestBed.inject(ModelStorage), 'get').mockImplementation(
        (identifier) => (identifier === 'knight' ? { isReady: true, url: 'blob:knight' } : null) as never
      );
      createComponent();
      fixture.detectChanges();

      const [alice] = effectPictures();
      expect(alice.picture.effects()).toBe('color:tint/blue');
      expect(alice.element.querySelectorAll('[data-testid="vn-stage-model"]')).toHaveLength(1);
      expect(alice.element.querySelector('img')).toBeNull();
    });
  });

  it('keeps a player off it', () => {
    // keeps a player's line off it even with a picture
    tab.addMessage({
      from: 'test-user',
      name: 'プレイヤー',
      text: '2d6',
      timestamp: nextTimestamp++,
      imageIdentifier: addImage(),
      sendFrom: PeerCursor.myCursor.identifier,
    });
    createComponent();
    expect(component.stageCharacters()).toHaveLength(0);
  });

  it('marks whoever was speaking as it goes back through the history', () => {
    addMessage('こんにちは', 'アリス', addImage());
    addMessage('やあ', 'ボブ', addImage());
    createComponent();
    component.advance();
    component.back();
    fixture.detectChanges();
    expect(component.stageCharacters().find((chara) => chara.isActive)?.name).toBe('アリス');
  });

  it('keeps a system message off it', () => {
    tab.addMessage({
      from: 'System',
      name: 'System',
      text: 'お知らせ',
      timestamp: nextTimestamp++,
      imageIdentifier: addImage(),
    });
    createComponent();
    expect(component.stageCharacters()).toHaveLength(0);
  });

  it('puts the balloon over the portrait of whoever is speaking', () => {
    addMessage('こんにちは', 'アリス', addImage(), 4);
    createComponent();
    const anchor = component.bubbleAnchor();
    expect(anchor?.left).toBeCloseTo(leftOfSlot(4), 3);
    expect(anchor?.bottom).toBe('calc(57.4dvh + var(--vn-balloon-reach-below))');
  });

  describe('where the reader puts the balloon', () => {
    const balloon = () => fixture.nativeElement.querySelector('[data-testid="vn-balloon"]') as HTMLElement | null;
    const style = (name: string) => balloon()?.style.getPropertyValue(name);

    it('stands it on the head of the speaker, one at the very edge too, until the reader puts it at one height', () => {
      addMessage('こんにちは', 'アリス', addImage(), 0);
      createComponent();

      expect(component.bubbleAnchor()).toEqual({
        left: leftOfSlot(0),
        bottom: 'calc(57.4dvh + var(--vn-balloon-reach-below))',
      });
      expect(balloon()?.classList).toContain('vn-balloon');
      expect(balloon()?.style.left).toBe(`${leftOfSlot(0)}%`);
      expect(style('--vn-speaker-x')).toBe(`${leftOfSlot(0)}vw`);
      expect(style('--vn-balloon-foot')).toBe('calc(57.4dvh + var(--vn-balloon-reach-below))');
      expect(style('--vn-balloon-reach-below')).toMatch(/px$/);
    });

    it('stands it at one height, held off the edges of the stage, once the reader puts it there', () => {
      TestBed.inject(VisualNovelSettingsService).setBalloonPlace('fixed');
      addMessage('こんにちは', 'アリス', addImage(), 0);
      createComponent();

      expect(balloon()?.classList).toContain('vn-balloon');
      expect(balloon()?.style.left).toBe('17%');
      expect(style('--vn-speaker-x')).toBe('17vw');
      expect(style('--vn-balloon-foot')).toBe('58vh');
    });

    it('stands it on the head of a portrait drawn smaller on a compact screen', () => {
      Object.assign(TestBed.inject(ViewportService), { isCompact: signal(true) });
      addMessage('こんにちは', 'アリス', addImage(), 4);
      createComponent();

      expect(component.bubbleAnchor()?.bottom).toBe('calc(47.15dvh + var(--vn-balloon-reach-below))');
    });
  });

  describe('the room the balloon is kept to', () => {
    const room = (side: string) =>
      (fixture.nativeElement.querySelector('[data-testid="vn-balloon"]') as HTMLElement).style.getPropertyValue(
        `--vn-room-${side}`
      );

    it('is the table a gap in from its edges, wherever the balloon is put', () => {
      for (const place of ['portrait', 'fixed'] as const) {
        TestBed.inject(VisualNovelSettingsService).setBalloonPlace(place);
        addMessage('こんにちは', 'アリス', addImage(), 0);
        createComponent();

        expect(room('left')).toBe('8px');
        expect(room('right')).toBe(`${window.innerWidth - 8}px`);
        expect(room('top')).toBe(`${window.innerHeight - 8}px`);
        expect(room('bottom')).toBe('8px');
        fixture.destroy();
      }
    });

    it('keeps to the table between the panels docked at its sides', () => {
      const screen = { width: window.innerWidth, height: window.innerHeight };
      vi.spyOn(TestBed.inject(PanelDockService), 'tableRange').mockReturnValue(
        tableRangeOf(screen, { left: 300, right: 240, top: 0, bottom: 0 })
      );
      addMessage('こんにちは', 'アリス', addImage(), 0);
      createComponent();

      const gaps = 2 * DOCK_ISLAND_GAP_PX;
      expect(room('left')).toBe(`${300 + gaps + 8}px`);
      expect(room('right')).toBe(`${screen.width - 240 - gaps - 8}px`);
    });

    it('keeps between the bands docked at the top and the bottom, counted up from the foot of the screen', () => {
      const screen = { width: window.innerWidth, height: window.innerHeight };
      vi.spyOn(TestBed.inject(PanelDockService), 'tableRange').mockReturnValue(
        tableRangeOf(screen, { left: 0, right: 0, top: 150, bottom: 200 })
      );
      addMessage('こんにちは', 'アリス', addImage(), 0);
      createComponent();

      const gaps = 2 * DOCK_ISLAND_GAP_PX;
      expect(room('bottom')).toBe(`${200 + gaps + 8}px`);
      expect(room('top')).toBe(`${screen.height - 150 - gaps - 8}px`);
    });
  });

  describe('a line too long for the box it is read in', () => {
    const texts = () => [...fixture.nativeElement.querySelectorAll('[data-vn-message-text]')] as HTMLElement[];
    const text = () => texts()[0];
    const reading = () => component.currentFullText();

    /** Each place a line is typed out in, and how a line comes to be read there. */
    const places: readonly { readonly place: string; readonly say: (line: string) => void }[] = [
      { place: 'a balloon', say: (line) => addMessage(line, 'アリス', addImage(), 0) },
      { place: 'the window at the foot of the screen', say: (line) => addMessage(line) },
      {
        place: 'the whole screen',
        say: (line) => {
          TestBed.inject(VisualNovelSettingsService).setLayout('nvl');
          addMessage(line);
        },
      },
      { place: 'narration', say: (line) => addMessage(`${line} 〔地の文〕`) },
      {
        place: 'a notice of the room',
        say: (line) =>
          tab.addMessage({
            from: 'System',
            name: 'System',
            text: line,
            tag: 'system-message',
            timestamp: nextTimestamp++,
          }),
      },
    ];

    /** Has the text of the line run this far past what it shows, scrolled down this far. */
    function overflow(height: number, scrolled: number): void {
      Object.defineProperty(text(), 'scrollHeight', { configurable: true, value: height + 300 });
      Object.defineProperty(text(), 'clientHeight', { configurable: true, value: height });
      Object.defineProperty(text(), 'scrollTop', { configurable: true, writable: true, value: scrolled });
    }

    function wheel(deltaY: number): WheelEvent {
      const event = new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true });
      text().dispatchEvent(event);
      return event;
    }

    /** Presses on the text this far across it and lets go, its content drawn 290px wide beside a scrollbar. */
    function clickAcross(x: number): void {
      vi.spyOn(text(), 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 100, 300, 200));
      Object.defineProperty(text(), 'clientWidth', { configurable: true, value: 290 });
      Object.defineProperty(text(), 'clientHeight', { configurable: true, value: 200 });
      const at = { bubbles: true, clientX: 100 + x, clientY: 150 };
      text().dispatchEvent(new PointerEvent('pointerdown', at));
      text().dispatchEvent(new MouseEvent('click', at));
    }

    it.each(places)('is read in a text of its own in $place', ({ say }) => {
      say('一つ目');
      createComponent();
      component.advance();
      fixture.detectChanges();

      expect(texts()).toHaveLength(1);
      expect(text().querySelector('ruby-text')?.textContent).toBe('一つ目');
    });

    it.each(places)(
      'is scrolled under the wheel before the wheel reads on, from either end of it, in $place',
      ({ say }) => {
        say('一つ目');
        say('二つ目');
        createComponent();
        component.advance();
        fixture.detectChanges();

        overflow(100, 150);
        expect(wheel(-100).defaultPrevented).toBe(false);
        expect(reading()).toBe('二つ目');

        overflow(100, 0);
        expect(wheel(-100).defaultPrevented).toBe(true);
        expect(reading()).toBe('一つ目');
      }
    );

    it.each(places)(
      'keeps its end in sight while it is typed out, and is left where the reader scrolls it once it is, in $place',
      ({ say }) => {
        vi.useFakeTimers();
        say('あいうえおかきくけこさしすせそ');
        createComponent();
        overflow(100, 0);
        const end = text().querySelector('[data-vn-typed-end]');
        if (end) {
          const at = () => new DOMRect(0, 500 - text().scrollTop, 0, 0);
          vi.spyOn(end, 'getBoundingClientRect').mockImplementation(at);
        }

        vi.advanceTimersByTime(60);
        fixture.detectChanges();
        expect(text().scrollTop).toBe(400);

        component.advance();
        fixture.detectChanges();
        text().scrollTop = 0;
        fixture.detectChanges();
        expect(text().scrollTop).toBe(0);
      }
    );

    it.each(places)('reads nothing on from a press on the scrollbar of its text, in $place', ({ say }) => {
      say('一つ目');
      say('二つ目');
      createComponent();
      component.jumpTo(0);
      fixture.detectChanges();

      clickAcross(295);
      expect(reading()).toBe('一つ目');

      clickAcross(200);
      expect(reading()).toBe('二つ目');
    });
  });

  it('shows a line in the window at the foot of the screen when its speaker is not on stage', () => {
    // A balloon with nobody to come from would float in the middle with its tail on nothing.
    addMessage('こんにちは');
    createComponent();
    expect(component.bubbleAnchor()).toBeNull();
    expect(component.speechLayout()).toBe('adv');
  });

  it('leaves the balloon behind once the stage is cleared under it', () => {
    const image = addImage();
    addMessage('やあ', 'アリス', image);
    createComponent();
    expect(component.speechLayout()).toBe('bubble');

    PeerCursor.myCursor.role = PeerRole.GameMaster;
    TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);
    TestBed.inject(VisualNovelSceneService).resetStage(tab);
    TestBed.inject(ObjectChangeService).notifyChanged(tab.identifier);
    fixture.detectChanges();

    expect(component.stageCharacters()).toEqual([]);
    expect(component.bubbleAnchor()).toBeNull();
  });

  it('draws the line in the window at the foot of the screen, with no balloon, once the layout is ADV', () => {
    addMessage('レイアウトの確認', 'アリス', addImage());
    createComponent();
    component.advance();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="vn-balloon"]')).not.toBeNull();

    TestBed.inject(VisualNovelSettingsService).setLayout('adv');
    fixture.detectChanges();

    const lines = [...fixture.nativeElement.querySelectorAll('ruby-text')].map((line: Element) => line.textContent);
    expect(fixture.nativeElement.querySelector('[data-testid="vn-balloon"]')).toBeNull();
    expect(lines).toEqual(['レイアウトの確認']);
  });

  it('keeps the chosen layout where the speaker is on stage', () => {
    addMessage('こんにちは', 'アリス', addImage(), 4);
    createComponent();
    expect(component.speechLayout()).toBe('bubble');
  });

  it('gives a dice bot message to the mascot and no balloon of its own', () => {
    tab.addMessage({
      from: 'System-BCDice',
      name: 'BCDice',
      tag: 'system',
      text: 'DiceBot : (2D6) → 7[3,4]',
      timestamp: nextTimestamp++,
    });
    createComponent();
    expect(component.systemSpeaker()?.imageUrl).toBe('assets/images/system_chang_roll.webp');
    expect(component.bubbleAnchor()).toBeNull();
  });

  it('leaves the mascot out once the room picks no picture for the rolls', () => {
    const systemAvatar = TestBed.inject(SystemAvatarService);
    try {
      systemAvatar.setImage('dice', NO_SYSTEM_AVATAR);
      tab.addMessage({
        from: 'System-BCDice',
        name: 'BCDice',
        tag: 'system',
        text: 'DiceBot : (2D6) → 7[3,4]',
        timestamp: nextTimestamp++,
      });
      createComponent();

      expect(component.systemSpeaker()?.imageUrl).toBe('');
    } finally {
      systemAvatar.resetImage('dice');
    }
  });

  it('leaves the mascot out of a dice bot message once the room hides it', () => {
    const systemAvatar = TestBed.inject(SystemAvatarService);
    try {
      systemAvatar.setVisible(false);
      tab.addMessage({
        from: 'System-BCDice',
        name: 'BCDice',
        tag: 'system',
        text: 'DiceBot : (2D6) → 7[3,4]',
        timestamp: nextTimestamp++,
      });
      createComponent();

      expect(component.systemSpeaker()?.imageUrl).toBe('');
    } finally {
      systemAvatar.setVisible(true);
    }
  });

  it('never breaks an emoji as it types', () => {
    vi.useFakeTimers();
    TestBed.inject(VisualNovelSettingsService).setTypewriterSpeed('normal');
    addMessage('あ🎉い👨‍👩‍👧う');
    createComponent();

    const seen: string[] = [];
    for (let i = 0; i < 12; i++) {
      seen.push(component.displayedText());
      vi.advanceTimersByTime(30);
      fixture.detectChanges();
    }

    for (const text of seen) {
      expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(text)).toBe(false);
      expect(text).toBe('あ🎉い👨‍👩‍👧う'.slice(0, text.length));
    }
    expect(component.displayedText()).toBe('あ🎉い👨‍👩‍👧う');
    expect(component.isTyping()).toBe(false);
  });

  it('drops the portrait and balloon animations in the quieter mode', () => {
    addMessage('うわあ 〔叫び・ゆれ・ジャンプ〕', 'アリス', addImage());
    createComponent();
    expect(component.bubbleAnimationClass()).toBe('animate-vn-shake');
    expect(component.portraitEmoteClass()).toBe('animate-vn-jump');

    TestBed.inject(VisualNovelSettingsService).setReduceMotion(true);
    fixture.detectChanges();

    expect(component.bubbleAnimationClass()).toBe('');
    expect(component.portraitEmoteClass()).toBe('');
    expect(component.bubbleEnterClass()).toBe('');
    expect(component.portraitAnimationClass()).toBe('');
    expect(component.speakClass()).toBe('');
  });

  it('shows the whole line at once with the typing turned off', () => {
    TestBed.inject(VisualNovelSettingsService).setTypewriterSpeed('off');
    addMessage('こんにちは');
    createComponent();
    expect(component.isTyping()).toBe(false);
    expect(component.displayedText()).toBe('こんにちは');
  });

  it('jumps to any message from the backlog and leaves the log standing', () => {
    addMessage('m1');
    addMessage('m2');
    addMessage('m3');
    createComponent();
    component.toggleBacklog();
    component.jumpTo(0);
    fixture.detectChanges();
    expect(component.currentIndex()).toBe(0);
    expect(component.displayedText()).toBe('m1');
    // Reading somewhere else is what the log is for, so it stays open to be read on.
    expect(component.isBacklogOpen()).toBe(true);
  });

  it('leaves the log standing when a cut-in is played from the sound board', () => {
    addMessage('m1');
    createComponent();
    component.toggleBacklog();
    component.toggleSoundBoard();
    fixture.detectChanges();

    const board = fixture.debugElement.query(By.directive(VisualNovelSoundBoardComponent));
    expect(board).toBeTruthy();
    board.componentInstance.played.emit();
    fixture.detectChanges();

    expect(component.isPopover('soundBoard')).toBe(false);
    expect(component.isBacklogOpen()).toBe(true);
  });

  it('offers a guest no sound board, the jukebox and the cut-ins being for the players', () => {
    const original = PeerCursor.myCursor;
    PeerCursor.myCursor = { role: PeerRole.Guest } as PeerCursor;
    try {
      createComponent();
      fixture.detectChanges();

      expect(component.mayEditTable()).toBe(false);
      expect(fixture.nativeElement.querySelector('button[title="SE再生"]')).toBeNull();
      component.toggleSlotGuide();
      expect(component.isPopover('slotGuide')).toBe(false);
    } finally {
      PeerCursor.myCursor = original;
    }
  });

  it('opens and closes the log from the same button', () => {
    addMessage('m1');
    createComponent();
    expect(component.isBacklogOpen()).toBe(false);

    component.toggleBacklog();
    expect(component.isBacklogOpen()).toBe(true);

    component.toggleBacklog();
    expect(component.isBacklogOpen()).toBe(false);
  });

  it('puts the log button out when the log is closed by its own frame', () => {
    addMessage('m1');
    createComponent();
    component.toggleBacklog();
    expect(component.isBacklogOpen()).toBe(true);

    // Closed the way a reader closes it, which the button never hears about of its own accord.
    TestBed.inject(PanelService).closeSingle(VN_BACKLOG_PANEL);

    expect(component.isBacklogOpen()).toBe(false);
  });

  it('opens the log again after it was closed by its own frame', () => {
    addMessage('m1');
    createComponent();
    component.toggleBacklog();
    TestBed.inject(PanelService).closeSingle(VN_BACKLOG_PANEL);

    component.toggleBacklog();

    expect(component.isBacklogOpen()).toBe(true);
  });

  it('takes the log down when novel mode is left', () => {
    addMessage('m1');
    createComponent();
    component.toggleBacklog();

    fixture.destroy();

    expect(TestBed.inject(PanelService).hasSingle(VN_BACKLOG_PANEL)).toBe(false);
  });

  it('goes back through the history on the wheel', () => {
    addMessage('m1');
    addMessage('m2');
    createComponent();
    component.advance();
    component.onMessageWheel(new WheelEvent('wheel', { deltaY: -100, cancelable: true }));
    fixture.detectChanges();
    expect(component.currentIndex()).toBe(0);
  });

  it('sends the chosen expression beside the line and keeps it chosen', async () => {
    createComponent();
    const chatMessageService = TestBed.inject(ChatMessageService);
    const sendSpy = vi.spyOn(chatMessageService, 'sendMessage').mockReturnValue(null as unknown as ChatMessage);
    vi.spyOn(DiceBot, 'gameSystemForLineAsync').mockResolvedValue(null as unknown as GameSystemClass);

    component.selectedShape.set('shout');
    component.selectedBubbleAnimation.set('shake');
    component.selectedPortraitEmote.set('jump');
    component.text.set('なんだって！？');
    component.send();
    await vi.waitFor(() => expect(sendSpy).toHaveBeenCalled(), { timeout: 5000 });

    expect(sendSpy.mock.calls[0][1]).toBe('なんだって！？');
    expect(sendSpy.mock.calls[0][12]).toBe('shape:shout bubble:shake portrait:jump');
    expect(component.selectedShape()).toBe('shout');
    expect(component.selectedBubbleAnimation()).toBe('shake');
    expect(component.selectedPortraitEmote()).toBe('jump');
    component.resetEmote();
    expect(component.selectedShape()).toBe('auto');
    expect(component.hasEmoteSelection()).toBe(false);
  });

  it('shows narration as narration rather than in a balloon', async () => {
    createComponent();
    const chatMessageService = TestBed.inject(ChatMessageService);
    const sendSpy = vi.spyOn(chatMessageService, 'sendMessage').mockReturnValue(null as unknown as ChatMessage);
    vi.spyOn(DiceBot, 'gameSystemForLineAsync').mockResolvedValue(null as unknown as GameSystemClass);
    component.selectedKind.set('narration');
    component.text.set('一行は森の奥へ進んだ。');
    component.send();
    await vi.waitFor(() => expect(sendSpy).toHaveBeenCalled(), { timeout: 5000 });
    expect(sendSpy.mock.calls[0][1]).toBe('一行は森の奥へ進んだ。');
    expect(sendSpy.mock.calls[0][12]).toBe('kind:narration');

    // A line said before the staging was kept apart still reads the same way.
    addMessage('一行は森の奥へ進んだ。 〔地の文〕');
    fixture.detectChanges();
    expect(component.narrationKind()).toBe('narration');
    expect(component.bubbleAnchor()).toBeNull();
  });

  it('shows a location at once, without typing it', () => {
    addMessage('忘れられた森 〔ロケーション〕');
    createComponent();
    expect(component.narrationKind()).toBe('location');
    expect(component.isTyping()).toBe(false);
    expect(component.currentFullText()).toBe('忘れられた森');
  });

  it('fills the balloon with the bubble the line asks for on this reader’s page, writing on it in black or white', () => {
    const theme = TestBed.inject(ThemeService);
    theme.theme.set('light');
    addMessage('こんにちは', 'アリス', addImage());
    const line = tab.chatMessages.at(-1)!;
    line.messBubbleLight = '#ffcc88';
    line.messBubbleDark = '#223344';
    createComponent();
    const outline = () => fixture.debugElement.query(By.directive(BalloonOutlineComponent)).componentInstance;
    const box = () => fixture.nativeElement.querySelector('[data-testid="vn-balloon"] .vn-balloon-box') as HTMLElement;

    expect([outline().ground(), box().style.color]).toEqual(['#ffcc88', '#000000']);
    theme.theme.set('dark');
    fixture.detectChanges();
    expect([outline().ground(), box().style.color]).toEqual(['#223344', '#ffffff']);
    line.messBubbleDark = '#ffeeaa';
    TestBed.inject(ObjectChangeService).notifyChanged(line.identifier);
    fixture.detectChanges();
    expect([outline().ground(), box().style.color]).toEqual(['#ffeeaa', '#000000']);
    theme.theme.set('auto');
  });

  it('sizes the text in the balloon from the setting', () => {
    createComponent();
    const settings = TestBed.inject(VisualNovelSettingsService);
    expect(component.bubbleTextSizeClass()).toBe('text-[15px]/relaxed');
    settings.setTextSize('large');
    expect(component.bubbleTextSizeClass()).toBe('text-[19px]/relaxed');
    settings.setTextSize('small');
    expect(component.bubbleTextSizeClass()).toBe('text-[13px]/relaxed');
  });

  it('keeps the place of the speaking character in range', () => {
    addMessage('こんにちは', 'アリス', addImage());
    const speaker = charactersByName.get('アリス')!;
    createComponent();

    component.toggleSlotGuide();
    expect(component.isPopover('slotGuide')).toBe(true);

    component.pickSlot(99);

    expect(component.isPopover('slotGuide')).toBe(false);
    // Anything outside is pulled to the end frame.
    expect(speaker.vnPortraitPos).toBe(VN_STAGE_SLOT_COUNT - 1);
  });

  it('lets a guest neither place nor turn the speaking character', () => {
    addMessage('こんにちは', 'アリス', addImage());
    const speaker = charactersByName.get('アリス')!;
    const before = speaker.vnPortraitPos;
    PeerCursor.myCursor.role = PeerRole.Guest;
    createComponent();

    component.toggleSlotGuide();
    component.pickSlot(3);

    expect(component.isPopover('slotGuide')).toBe(false);
    expect(speaker.vnPortraitPos).toBe(before);
  });

  it('lists the key for the stage slots to those who may place a character, and not to a guest', () => {
    createComponent();
    const slotKey = 'feature.visualNovel.shortcuts.slot';
    const listed = () => component.shortcutHelpItems().map((item) => item.labelKey);
    expect(listed()).toContain(slotKey);

    PeerCursor.myCursor.role = PeerRole.Guest;
    TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);

    expect(listed()).not.toContain(slotKey);
    expect(listed()).toContain('feature.visualNovel.shortcuts.next');
  });

  it('reads what the room says of itself in words, not as the key it is kept under', () => {
    tab.addMessage({
      from: 'System',
      name: '@i18n:common.chat.systemName:{}',
      text: '@i18n:common.chat.logClearedBy:{"user":"GM"}',
      tag: 'system-message',
      timestamp: nextTimestamp++,
    });
    createComponent();

    expect(component.currentFullText()).toContain('ログをクリア');
    expect(component.currentFullText()).toContain('GM');
    expect(component.speakerName()).not.toContain('@i18n:');
  });

  it('reads a line again when the language is changed', async () => {
    tab.addMessage({
      from: 'System',
      name: '@i18n:common.chat.systemName:{}',
      text: '@i18n:common.chat.logClearedBy:{"user":"GM"}',
      tag: 'system-message',
      timestamp: nextTimestamp++,
    });
    createComponent();
    const spokenAs = component.speakerName();
    const said = component.currentFullText();
    expect(spokenAs).toBeTruthy();
    expect(said).toContain('ログをクリア');

    await TestBed.inject(LanguageService).setLang('en');
    fixture.detectChanges();

    expect(component.speakerName()).not.toBe(spokenAs);
    expect(component.currentFullText()).not.toBe(said);
  });

  describe('how large the portraits stand', () => {
    const heights = () => {
      const stood = [
        ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('[data-testid="vn-stage-portrait"]'),
      ];
      return stood.map((portrait) => portrait.style.getPropertyValue('--vn-portrait-height'));
    };

    it('is as this reader has them all and each of them, and as the character is kept at itself', () => {
      addMessage('こんにちは', 'アリス', addImage());
      addMessage('やあ', 'ボブ', addImage());
      const alice = charactersByName.get('アリス')!;
      alice.createDataElements();
      createComponent();
      expect(heights()).toEqual(['56dvh', '56dvh']);

      const settings = TestBed.inject(VisualNovelSettingsService);
      settings.setPortraitScale(50);
      TestBed.inject(PortraitScaleService).setScaleOf('ボブ', 150);
      setPortraitScale(alice.imageDataElement!, 0.5);
      TestBed.inject(ObjectChangeService).notifyChanged(alice.identifier);
      fixture.detectChanges();

      expect(heights().sort()).toEqual(['14dvh', '42dvh']);
    });

    it('keeps the head of the largest on the stage, and tells the settings who stands there', () => {
      addMessage('こんにちは', 'アリス', addImage());
      createComponent();
      const settings = TestBed.inject(VisualNovelSettingsService);
      settings.setPortraitScale(150);
      TestBed.inject(PortraitScaleService).setScaleOf('アリス', 150);
      fixture.detectChanges();

      expect(heights()).toEqual(['85dvh']);
      expect(
        TestBed.inject(VnStageCastService)
          .cast()
          .map(({ name }) => name)
      ).toEqual(['アリス']);

      fixture.destroy();
      expect(TestBed.inject(VnStageCastService).cast()).toEqual([]);
    });
  });

  describe('choosing which picture speaks', () => {
    /** The character comes with one picture already; the named ones are added after it. */
    function speakerWithPortraits(...names: string[]): GameCharacter {
      addMessage('こんにちは', 'アリス', addImage());
      const speaker = charactersByName.get('アリス')!;
      speaker.createDataElements();
      for (const [index, name] of names.entries()) {
        const element = DataElement.create(`portrait-${index}`, addImage(), { type: 'image' });
        element.currentValue = name;
        speaker.imageDataElement!.appendChild(element);
      }
      return speaker;
    }

    function speakAs(speaker: GameCharacter): void {
      createComponent();
      component.sendFrom = speaker.identifier;
      fixture.detectChanges();
    }

    const arrow = (title: string) =>
      fixture.nativeElement.querySelector(`[data-testid="vn-portraits"] [title="${title}"]`) as HTMLButtonElement;

    it('answers the arrow with the next picture', () => {
      const speaker = speakerWithPortraits('笑顔', '怒り');
      speakAs(speaker);

      arrow('次の立ち絵').click();
      fixture.detectChanges();

      expect(speaker.selectedPortraitIndex).toBe(1);
      expect(component.speakerPortrait()).toMatchObject({ index: 1, label: '笑顔' });
    });

    it('stops at either end of the row', () => {
      speakAs(speakerWithPortraits('笑顔'));
      expect([arrow('前の立ち絵').disabled, arrow('次の立ち絵').disabled]).toEqual([true, false]);

      arrow('次の立ち絵').click();
      fixture.detectChanges();

      expect([arrow('前の立ち絵').disabled, arrow('次の立ち絵').disabled]).toEqual([false, true]);
    });

    it('shows the name of a lone picture too, there being nothing to step to', () => {
      const speaker = speakerWithPortraits();
      const only = speaker.imageDataElement!.children[0] as DataElement;
      only.currentValue = 'いつもの';
      speakAs(speaker);

      expect(component.speakerPortrait()?.label).toBe('いつもの');
      expect(arrow('次の立ち絵')).toBeNull();
    });

    it('calls a picture nobody has named by its place', () => {
      speakAs(speakerWithPortraits('笑顔'));

      expect(component.speakerPortrait()?.label).toBe('1/2');
    });

    it('lists every picture on a press of its name, and speaks with the one picked', () => {
      const speaker = speakerWithPortraits('笑顔', '怒り');
      speakAs(speaker);
      const popover = fixture.nativeElement.querySelector('[data-testid="portrait-list"]') as HTMLElement;
      popover.showPopover = () => undefined;
      popover.hidePopover = () => undefined;

      (fixture.nativeElement.querySelector('[data-testid="vn-portrait-list"]') as HTMLElement).click();
      fixture.detectChanges();
      popover.querySelectorAll<HTMLElement>('[role="option"]')[2].click();

      expect(speaker.selectedPortraitIndex).toBe(2);
    });

    it('goes through the folder in use alone, turned to from the button beside it', () => {
      const speaker = speakerWithPortraits('笑顔', '怒り', '涙');
      const [, , anger, tears] = speaker.imageDataElement!.children as DataElement[];
      addPortraitFolder(speaker.imageDataElement!, '戦闘');
      putPortraitsIn([anger, tears], '戦闘');
      speakAs(speaker);

      usePortraitFolder(speaker, '戦闘');
      TestBed.inject(ObjectChangeService).notifyChanged(speaker.identifier);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('[data-testid="portrait-folder"]').textContent).toContain('戦闘');
      expect(component.speakerPortrait()).toMatchObject({ index: 2, label: '怒り', before: null, after: 3 });
    });
  });

  it('places from novel mode without disturbing where the character stands in chat', () => {
    addMessage('こんにちは', 'アリス', addImage());
    const speaker = charactersByName.get('アリス')!;
    speaker.createDataElements();
    speaker.portraitPosition = 2;
    createComponent();

    component.pickSlot(9);

    expect(speaker.vnPortraitPos).toBe(9);
    expect(speaker.portraitPosition).toBe(2);
  });

  it('follows the chat position again once the novel-mode place is given up', async () => {
    addMessage('こんにちは', 'アリス', addImage());
    const speaker = charactersByName.get('アリス')!;
    speaker.createDataElements();
    speaker.portraitPosition = 2;
    createComponent();
    component.pickSlot(9);
    // Change notices are batched into a microtask, so the stage hears about them a tick later.
    await Promise.resolve();
    expect(component.speakerSlot()).toBe(9);

    component.followChatSlot();
    await Promise.resolve();

    expect(component.speakerSlot()).toBe(2);
    expect(component.speakerSlotOverridden()).toBe(false);
  });

  it('keeps a portrait from being cut off at the edge of the screen', () => {
    addMessage('端のキャラ', 'みぎは', addImage(), 11);
    createComponent();
    const stage = component.stageCharacters();
    expect(stage[0].left).toBeLessThanOrEqual(92);
    expect(stage[0].left).toBeGreaterThanOrEqual(8);
  });

  it('shows the body alone of a line with a suffix and works its classes out', () => {
    addMessage('考えごと… 〔もやもや・ドキドキ・ぶるぶる〕');
    createComponent();
    component.advance();
    expect(component.displayedText()).toBe('考えごと…');
    expect(component.isTyping()).toBe(false);
    expect(component.balloonShape()).toBe('thought');
    expect(component.bubbleEnterClass()).toBe('vn-enter-thought');
    expect(component.bubbleAnimationClass()).toBe('animate-vn-pulse');
    expect(component.portraitEmoteClass()).toBe('animate-vn-tremble');
  });

  it('gives a line without one the plain shape, the usual entrance and the hop', () => {
    addMessage('こんにちは');
    createComponent();
    expect(component.balloonShape()).toBe('normal');
    expect(component.bubbleEnterClass()).toBe('vn-enter-normal');
    expect(component.bubbleAnimationClass()).toBe('');
    expect(component.portraitEmoteClass()).toBe('animate-vn-hop');
  });

  it('leaves the speaker still on a line without a motion where the reader has the hop off', () => {
    const prefs = TestBed.inject(ChatPreferencesService);
    prefs.setPortraitHop(false);
    addMessage('こんにちは');
    createComponent();
    expect(component.portraitEmoteClass()).toBe('');
    prefs.setPortraitHop(true);
    TestBed.tick();
  });

  it('keeps the shape picked for a line by hand, whatever its words would be said in', () => {
    addMessage('なんだって！？ 〔叫び〕');
    createComponent();
    expect(component.balloonShape()).toBe('shout');
    expect(component.bubbleEnterClass()).toBe('vn-enter-shout');
  });

  describe('a line left to its words', () => {
    afterEach(() => {
      Config.instance.balloonsFollowWords = true;
    });

    const drawn = () =>
      (fixture.nativeElement as HTMLElement).querySelector('[data-testid="vn-balloon"] [data-balloon-shape]');

    it('draws the balloon in the shape its words are said in', () => {
      addMessage('「かかってこい！」', 'アリス', addImage());
      createComponent();
      expect(component.balloonShape()).toBe('shout');
      expect(component.bubbleEnterClass()).toBe('vn-enter-shout');
      expect(drawn()?.getAttribute('data-balloon-shape')).toBe('shout');
    });

    it('draws it plainly where the room has balloons keep one shape', () => {
      Config.instance.balloonsFollowWords = false;
      addMessage('「かかってこい！」', 'アリス', addImage());
      createComponent();
      expect(component.balloonShape()).toBe('normal');
      expect(drawn()?.getAttribute('data-balloon-shape')).toBe('normal');
    });

    it('lays the whole line out from its first letter, the letters to come standing unseen', () => {
      addMessage('「かかってこい！」', 'アリス', addImage());
      createComponent();
      expect(component.isTyping()).toBe(true);
      const words = fixture.nativeElement.querySelector('[data-vn-message-text] [data-balloon-fit]');
      const unseen = words.querySelector('[aria-hidden="true"]');
      expect(unseen.classList).toContain('invisible');
      expect(words.textContent.replace(/[▏\s]/g, '')).toBe('「かかってこい！」');

      component.advance();
      fixture.detectChanges();
      expect(words.querySelector('[aria-hidden="true"]')).toBeNull();
    });
  });

  it('shares the game type with the chat service', () => {
    createComponent();
    const chatMessageService = TestBed.inject(ChatMessageService);
    component.gameType = 'Cthulhu7th';
    expect(chatMessageService.gameType).toBe('Cthulhu7th');
    expect(component.gameType).toBe('Cthulhu7th');
    chatMessageService.gameType = 'DiceBot';
  });

  describe('with the room set to a game system', () => {
    let before: string;

    beforeEach(() => {
      before = Config.instance.defaultDiceBot;
      Config.instance.defaultDiceBot = 'SwordWorld2.5';
    });

    afterEach(() => {
      Config.instance.defaultDiceBot = before;
      TestBed.inject(ChatMessageService).gameType = 'DiceBot';
    });

    it('rolls with the room default until a game system is picked here', () => {
      createComponent();

      expect(component.gameType).toBe('SwordWorld2.5');
    });

    it('keeps the plain dice bot picked here', () => {
      createComponent();

      component.gameType = 'DiceBot';

      expect(component.gameType).toBe('DiceBot');
    });
  });

  it('holds no more than six on stage', () => {
    for (let i = 0; i < 8; i++) {
      addMessage(`発言${i}`, `キャラ${i}`, addImage());
    }
    createComponent();
    expect(component.stageCharacters()).toHaveLength(6);
  });

  it('takes the place from the message', () => {
    addMessage('こんにちは', 'アリス', addImage(), 8);
    addMessage('やあ', 'ボブ', addImage(), 2);
    createComponent();
    const stage = component.stageCharacters();
    expect(stage.map((chara) => chara.name)).toEqual(['ボブ', 'アリス']);
    expect(stage[0].slot).toBe(2);
    expect(stage[1].slot).toBe(8);
    expect(stage[0].left).toBeCloseTo(leftOfSlot(2), 3);
    expect(stage[1].left).toBeCloseTo(leftOfSlot(8), 3);
  });

  it('stands a character where they stand in chat, without a place of its own', () => {
    addMessage('こんにちは', 'アリス', addImage());
    const speaker = charactersByName.get('アリス')!;
    speaker.createDataElements();
    speaker.portraitPosition = 6;
    createComponent();

    expect(component.stageCharacters()[0].slot).toBe(6);
  });

  it('moves the portrait when the chat position is changed on the sheet', async () => {
    addMessage('こんにちは', 'アリス', addImage());
    const speaker = charactersByName.get('アリス')!;
    speaker.createDataElements();
    speaker.portraitPosition = 6;
    createComponent();

    speaker.portraitPosition = 1;
    await Promise.resolve();

    expect(component.stageCharacters()[0].slot).toBe(1);
  });

  it('prefers the place given in novel mode over the one used in chat', () => {
    addMessage('こんにちは', 'アリス', addImage());
    const speaker = charactersByName.get('アリス')!;
    speaker.createDataElements();
    speaker.portraitPosition = 6;
    speaker.vnPortraitPos = 10;
    createComponent();

    expect(component.stageCharacters()[0].slot).toBe(10);
  });

  it('prefers the place given to one line over the one the character carries', () => {
    addMessage('こんにちは', 'アリス', addImage());
    const speaker = charactersByName.get('アリス')!;
    speaker.createDataElements();
    speaker.vnPortraitPos = 10;
    tab.chatMessages[tab.chatMessages.length - 1].vnPortraitPos = 3;
    createComponent();

    expect(component.stageCharacters()[0].slot).toBe(3);
  });

  it('reads the place out of a message saved before places were numbers', () => {
    addMessage('こんにちは', 'アリス', addImage());
    // Attributes come back from XML as strings, and a place written as one still has to count.
    (tab.chatMessages[tab.chatMessages.length - 1] as unknown as Record<string, unknown>)['imagePos'] = '7';
    createComponent();

    expect(component.stageCharacters()[0].slot).toBe(7);
  });

  it('shifts two in the same place apart so they do not overlap', () => {
    addMessage('こんにちは', 'アリス', addImage(), 3);
    addMessage('やあ', 'ボブ', addImage(), 3);
    createComponent();
    const stage = component.stageCharacters();
    expect(stage[0].left).not.toBeCloseTo(stage[1].left, 3);
  });

  it('measures every portrait from the same height, however many there are', () => {
    for (let i = 0; i < 6; i++) {
      addMessage(`発言${i}`, `キャラ${i}`, addImage(), i);
    }
    createComponent();
    const stage = component.stageCharacters();
    expect(stage).toHaveLength(6);
    expect(stage.every((chara) => !('width' in chara))).toBe(true);
  });

  it('works the mark out from the suffix', () => {
    addMessage('なっ…！ 〔💢・ぶるぶる〕');
    createComponent();
    expect(component.emotionMark()?.char).toBe('💢');
    expect(component.portraitEmoteClass()).toBe('animate-vn-tremble');
    expect(component.displayedText().length).toBeLessThanOrEqual('なっ…！'.length);
  });

  it('starts the speaker and bursts lines from behind it at the sudden ！？', () => {
    addMessage('なんだって 〔！？〕', 'アリス', addImage());
    createComponent();
    expect(component.emotionMark()?.shock).toBe(true);
    expect(component.portraitEmoteClass()).toBe('animate-vn-jolt');
    const [burst] = component.focusBurst();
    expect(burst.left).toBeCloseTo(component.stageCharacters().find((chara) => chara.isActive)!.left, 5);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="vn-focus-lines"]')).not.toBeNull();
  });

  it('bursts no lines for a plain surprise', () => {
    addMessage('なっ…！ 〔！〕', 'アリス', addImage());
    createComponent();
    expect(component.emotionMark()?.shock).toBe(false);
    expect(component.focusBurst()).toEqual([]);
    expect(component.portraitEmoteClass()).not.toBe('animate-vn-jolt');
  });

  it('bursts no lines at the ！？ while motion is held still', () => {
    TestBed.inject(VisualNovelSettingsService).setReduceMotion(true);
    addMessage('なんだって 〔！？〕', 'アリス', addImage());
    createComponent();
    expect(component.focusBurst()).toEqual([]);
  });

  it('empties the stage while a location is shown', () => {
    addMessage('こんにちは', 'アリス', addImage());
    addMessage('忘れられた森 〔ロケーション〕');
    createComponent();
    expect(component.narrationKind()).toBe('location');
    expect(component.stageCharacters()).toHaveLength(0);
  });

  it('clears the stage of everybody from before a change of scene', () => {
    addMessage('こんにちは', 'アリス', addImage());
    addMessage('場面は変わって 〔場面転換〕');
    addMessage('やあ', 'ボブ', addImage());
    createComponent();
    expect(component.stageCharacters().map((chara) => chara.name)).toEqual(['ボブ']);
  });

  it('takes both the stage and the balloon away while that message is shown', () => {
    addMessage('こんにちは', 'アリス', addImage());
    addMessage('〜その夜〜 〔場面転換〕');
    createComponent();
    expect(component.narrationKind()).toBe('scene');
    expect(component.stageCharacters()).toHaveLength(0);
    expect(component.bubbleAnchor()).toBeNull();
    expect(component.isTyping()).toBe(false);
  });

  it('offers the scene change to the game master alone', () => {
    createComponent();
    const objectChange = TestBed.inject(ObjectChangeService);
    expect(component.messageKindOptions()).not.toContain('scene');
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    objectChange.notifyChanged(PeerCursor.myCursor.identifier);
    expect(component.messageKindOptions()).toContain('scene');
    PeerCursor.myCursor.role = PeerRole.Player;
    objectChange.notifyChanged(PeerCursor.myCursor.identifier);
  });

  it('plays an attached sound as the line is sent and lets it go', async () => {
    const jukebox = ensureJukebox();
    const playSpy = vi.spyOn(jukebox, 'play').mockImplementation(() => undefined);
    createComponent();
    const chatMessageService = TestBed.inject(ChatMessageService);
    const sendSpy = vi.spyOn(chatMessageService, 'sendMessage').mockReturnValue(null as unknown as ChatMessage);
    vi.spyOn(DiceBot, 'gameSystemForLineAsync').mockResolvedValue(null as unknown as GameSystemClass);

    component.attachSe({ identifier: 'audio-1', name: 'ジャーン' });
    component.text.set('ここで効果音');
    component.send();
    await vi.waitFor(() => expect(sendSpy).toHaveBeenCalled(), { timeout: 5000 });

    expect(playSpy).toHaveBeenCalledWith('audio-1');
    expect(component.attachedSe()).toBeNull();
  });

  it('puts the rollers name and face on the mascot for a dice result', () => {
    const rollerImage = addImage();
    addMessage('5d6', 'アリス', rollerImage);
    const command = tab.chatMessages[tab.chatMessages.length - 1];
    tab.addMessage({
      from: 'System-BCDice',
      originFrom: command.from,
      name: '<BCDice：アリス>',
      tag: 'system',
      text: 'DiceBot : (5D6) → 18',
      timestamp: command.timestamp + 1,
    });
    createComponent();
    const speaker = component.systemSpeaker();
    expect(speaker?.rollerName).toBe('アリス');
    expect(speaker?.rollerImageUrl.length).toBeGreaterThan(0);
  });

  it('shows a dice command as a command, with no balloon and nobody on stage', () => {
    addMessage('5d6', 'アリス', addImage());
    const command = tab.chatMessages[tab.chatMessages.length - 1];
    tab.addMessage({
      from: 'System-BCDice',
      originFrom: command.from,
      name: '<BCDice：アリス>',
      tag: 'system',
      text: 'DiceBot : (5D6) → 18[2,3,4,4,5] → 18',
      timestamp: command.timestamp + 1,
    });
    createComponent();

    component.back();
    fixture.detectChanges();
    expect(component.currentMessage()?.text).toBe('5d6');
    expect(component.currentIsDiceCommand()).toBe(true);
    expect(component.diceCommand()?.name).toBe('アリス');
    expect(component.bubbleAnchor()).toBeNull();
    expect(component.stageCharacters()).toHaveLength(0);
    expect(component.displayedText()).toBe('5d6');
  });

  it('keeps whoever rolled off the stage', () => {
    addMessage('こんにちは', 'アリス', addImage());
    addMessage('5d6', 'ボブ', addImage());
    const command = tab.chatMessages[tab.chatMessages.length - 1];
    tab.addMessage({
      from: 'System-BCDice',
      originFrom: command.from,
      name: '<BCDice：ボブ>',
      tag: 'system',
      text: 'DiceBot : (5D6) → 12',
      timestamp: command.timestamp + 1,
    });
    createComponent();
    expect(component.stageCharacters().map((chara) => chara.name)).toEqual(['アリス']);
  });

  it('plays on from where it is', () => {
    addMessage('m1');
    addMessage('m2');
    addMessage('m3');
    createComponent();
    component.jumpTo(1);
    fixture.detectChanges();

    component.toggleAutoPlay();
    fixture.detectChanges();

    expect(component.autoPlay()).toBe(true);
    expect(component.currentIndex()).toBe(1);
  });

  it('skips to the latest while the modifier is held', () => {
    vi.useFakeTimers();
    addMessage('m1');
    addMessage('m2');
    addMessage('m3');
    createComponent();
    component.jumpTo(0);
    fixture.detectChanges();

    component.onKeydown(new KeyboardEvent('keydown', { key: 'Control' }));
    fixture.detectChanges();
    expect(component.isSkipping()).toBe(true);
    vi.advanceTimersByTime(600);
    fixture.detectChanges();

    expect(component.currentIndex()).toBe(2);
    component.onKeyup(new KeyboardEvent('keyup', { key: 'Control' }));
    expect(component.isSkipping()).toBe(false);
  });

  it('shows the messages of whichever tab is chosen', () => {
    addMessage('メインの発言');
    const otherTab = ChatTabList.instance.addChatTab('サブタブ');
    try {
      otherTab.addMessage({ from: 'test-user', name: 'ボブ', text: 'サブの発言', timestamp: nextTimestamp++ });
      createComponent();
      expect(component.messages().map((message) => message.text)).toEqual(['メインの発言']);
      expect(component.chatTabOptions().length).toBeGreaterThan(1);

      component.chatTabIdentifier = otherTab.identifier;
      fixture.detectChanges();

      expect(component.messages().map((message) => message.text)).toEqual(['サブの発言']);
    } finally {
      otherTab.destroy();
    }
  });

  it('does not start playing while it is on the latest', () => {
    addMessage('m1');
    addMessage('m2');
    createComponent();
    expect(component.isLatest()).toBe(true);

    component.toggleAutoPlay();
    fixture.detectChanges();

    expect(component.autoPlay()).toBe(false);
  });

  it('rewinds to the oldest to play from the start', () => {
    addMessage('m1');
    addMessage('m2');
    addMessage('m3');
    createComponent();
    expect(component.currentIndex()).toBe(2);

    component.playFromStart();
    fixture.detectChanges();

    expect(component.autoPlay()).toBe(true);
    expect(component.currentIndex()).toBe(0);
  });

  it('waits a beat after typing and goes on by itself', () => {
    vi.useFakeTimers();
    addMessage('あい');
    addMessage('うえ');
    addMessage('おか');
    createComponent();
    component.playFromStart();
    fixture.detectChanges();
    expect(component.currentIndex()).toBe(0);

    vi.advanceTimersByTime(100);
    fixture.detectChanges();
    expect(component.isTyping()).toBe(false);
    vi.advanceTimersByTime(1200 + 2 * 35 + 50);
    fixture.detectChanges();
    expect(component.currentIndex()).toBe(1);
    expect(component.autoPlay()).toBe(true);
  });

  it('stops playing once it reaches the latest', () => {
    vi.useFakeTimers();
    addMessage('あい');
    addMessage('うえ');
    createComponent();
    component.playFromStart();
    fixture.detectChanges();

    vi.advanceTimersByTime(100);
    fixture.detectChanges();
    vi.advanceTimersByTime(1400);
    fixture.detectChanges();
    expect(component.currentIndex()).toBe(1);

    vi.advanceTimersByTime(100);
    fixture.detectChanges();
    expect(component.isTyping()).toBe(false);
    fixture.detectChanges();
    expect(component.autoPlay()).toBe(false);
  });

  it('stops on any action of yours', () => {
    addMessage('m1');
    addMessage('m2');
    createComponent();
    component.playFromStart();
    fixture.detectChanges();
    expect(component.autoPlay()).toBe(true);
    component.userAdvance();
    expect(component.autoPlay()).toBe(false);

    component.playFromStart();
    fixture.detectChanges();
    expect(component.autoPlay()).toBe(true);
    component.onKeydown(new KeyboardEvent('keydown', { key: ' ' }));
    expect(component.autoPlay()).toBe(false);
  });

  it('chooses the first character rather than a player to speak', () => {
    addMessage('こんにちは', 'アリス', addImage());
    createComponent();
    fixture.detectChanges();
    const characters = component.gameCharacters();
    expect(characters.length).toBeGreaterThan(0);
    expect(component.sendFrom).toBe(characters[0].identifier);
    expect(component.sendFrom).not.toBe(PeerCursor.myCursor.identifier);
  });

  it('offers no speaker standing unseen on the table, as the chat does', () => {
    addMessage('こんにちは', 'アリス', addImage());
    addMessage('……', '闇の魔物', addImage());
    const lurker = characterFor('闇の魔物');
    lurker.setLocation('table');
    const listed = vi
      .spyOn(TestBed.inject(VisionService), 'mayBeListed')
      .mockImplementation((character) => character !== lurker);
    createComponent();
    fixture.detectChanges();

    expect(component.gameCharacters()).not.toContain(lurker);
    expect(component.gameCharacters()).toContain(characterFor('アリス'));
    listed.mockRestore();
  });

  it('moves to another once the chosen character is gone', () => {
    addMessage('こんにちは', 'アリス', addImage());
    addMessage('やあ', 'ボブ', addImage());
    createComponent();
    fixture.detectChanges();
    const characters = component.gameCharacters();
    component.sendFrom = characters[1].identifier;
    characters[1].destroy();
    fixture.detectChanges();
    expect(component.sendFrom).toBe(characters[0].identifier);
  });

  it('flips the portrait of a line that carries the token', () => {
    addMessage('ふりむく 〔反転〕', 'アリス', addImage());
    createComponent();
    const stage = component.stageCharacters();
    expect(stage[0].isFlipped).toBe(true);
    component.advance();
    expect(component.displayedText()).toBe('ふりむく');
  });

  it('records the flip on a line sent while it is flipped', async () => {
    const character = GameCharacter.create('反転テスト', 1, addImage());
    createComponent();
    component.sendFrom = character.identifier;
    const chatMessageService = TestBed.inject(ChatMessageService);
    const sendSpy = vi.spyOn(chatMessageService, 'sendMessage').mockReturnValue(null as unknown as ChatMessage);
    vi.spyOn(DiceBot, 'gameSystemForLineAsync').mockResolvedValue(null as unknown as GameSystemClass);

    component.toggleSpeakerFlip();
    TestBed.inject(ObjectChangeService).notifyChanged(character.identifier);
    fixture.detectChanges();
    expect(component.speakerFlip()).toBe(true);

    component.text.set('ふりかえる');
    component.send();
    await vi.waitFor(() => expect(sendSpy).toHaveBeenCalled(), { timeout: 5000 });
    expect(sendSpy.mock.calls[0][1]).toBe('ふりかえる');
    expect(sendSpy.mock.calls[0][12]).toBe('flip');
    character.destroy();
  });

  it('makes the flip row again under a name of its own once it was deleted, as a room server keeps that one deleted', () => {
    const character = GameCharacter.create('反転の作り直し', 1, addImage());
    createComponent();
    component.sendFrom = character.identifier;

    component.toggleSpeakerFlip();
    character.detailDataElement!.getFirstElementByName('FLIP')!.destroy();
    component.toggleSpeakerFlip();

    const again = character.detailDataElement!.getFirstElementByName('FLIP');
    expect(again).toBeTruthy();
    expect(again!.identifier).not.toBe(`FLIP_${character.identifier}`);
    expect(Number(again!.value)).toBe(1);
    character.destroy();
  });

  describe('with a piece’s palette', () => {
    let piece: GameCharacter;
    let sendSpy: ReturnType<typeof spyOnSending>;

    const spyOnSending = () =>
      vi.spyOn(TestBed.inject(ChatMessageService), 'sendMessage').mockReturnValue(null as unknown as ChatMessage);
    const said = () => sendSpy.mock.calls.map((call) => call[1]);

    beforeEach(() => {
      piece = GameCharacter.create('パレットテスト', 1, addImage());
      piece.detailDataElement!.appendChild(DataElement.create('斬撃力', 12, {}, `muscle_${piece.identifier}`));
      piece.chatPalette!.setPalette('◆攻撃\n2d6+{斬撃力} 斬る\n構えて\\n振り下ろす\n//残り=3');
      createComponent();
      component.sendFrom = piece.identifier;
      sendSpy = spyOnSending();
      vi.spyOn(DiceBot, 'gameSystemForLineAsync').mockResolvedValue(null as unknown as GameSystemClass);
    });

    afterEach(() => piece.destroy());

    async function say(line: string): Promise<void> {
      component.text.set(line);
      component.send();
      await vi.waitFor(() => expect(sendSpy).toHaveBeenCalled(), { timeout: 5000 });
    }

    const inNovel = <T extends HTMLElement>(testId: string) =>
      (fixture.nativeElement as HTMLElement).querySelector<T>(`[data-testid="${testId}"]`);

    function getOut(): void {
      inNovel('vn-palette-toggle')!.click();
      fixture.detectChanges();
    }

    it('lists it with its headings, and puts a line pressed in the input for its piece to say, the list left out', () => {
      component.text.set('書きかけ');
      getOut();
      expect(inNovel('palette-heading')!.textContent).toContain('攻撃');
      expect(inNovel('palette-line-name')!.textContent).toBe('斬る');
      expect(inNovel('vn-speaker')).not.toBeNull();

      inNovel('palette-line-put')!.click();
      fixture.detectChanges();

      expect(component.text()).toBe('2d6+{斬撃力} 斬る');
      expect(inNovel('vn-lent-line')!.textContent).toContain('パレットテストの行');
      expect(inNovel<HTMLInputElement>('vn-message')!.selectionStart).toBe('2d6+{斬撃力}'.length);
      expect(inNovel('chat-palette-list')).not.toBeNull();
    });

    it('sends a line pressed twice, or its mark once, as its piece, and goes on with what was being written', async () => {
      const writer = GameCharacter.create('語り手', 1, addImage());
      getOut();
      component.sendFrom = writer.identifier;
      component.text.set('書きかけ');
      const sender = () => sendSpy.mock.lastCall![3];

      inNovel('palette-line-put')!.click();
      inNovel('palette-line-put')!.click();
      await vi.waitFor(() => expect(said()).toEqual(['2d6+12 斬る']), { timeout: 5000 });
      expect(sender()).toBe(piece.identifier);
      inNovel('palette-line-send')!.click();
      await vi.waitFor(() => expect(said()).toHaveLength(2), { timeout: 5000 });

      expect([component.sendFrom, component.text()]).toEqual([writer.identifier, '書きかけ']);
      writer.destroy();
    });

    it('empties a reference nothing answers out of a line of it, and leaves one typed', async () => {
      piece.chatPalette!.setPalette('2d6+3 {叫び}斬る');
      getOut();
      inNovel('palette-line-send')!.click();
      await vi.waitFor(() => expect(said()).toEqual(['2d6+3 斬る']), { timeout: 5000 });

      sendSpy.mockClear();
      await say('{叫び}と言う');
      expect(said()).toEqual(['{叫び}と言う']);
    });

    it('puts a line away with Escape in the input, before anything is closed', () => {
      component.text.set('書きかけ');
      getOut();
      inNovel('palette-line-put')!.click();
      fixture.detectChanges();

      inNovel('vn-message')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      fixture.detectChanges();

      expect(component.text()).toBe('書きかけ');
      expect(inNovel('vn-palette')).not.toBeNull();
    });

    it('comes out as it is asked for from elsewhere, and goes along with a piece chosen without coming out', () => {
      const other = GameCharacter.create('別のコマ', 1, addImage());
      const novel = TestBed.inject(ChatPaletteRegistryService).active()!;
      novel.goAlong!(other.identifier);
      fixture.detectChanges();
      expect(component.sendFrom).toBe(other.identifier);
      expect(inNovel('vn-palette')).toBeNull();

      novel.openPalette(piece.identifier);
      fixture.detectChanges();
      expect(inNovel('vn-palette')).not.toBeNull();
      expect(novel.showsPalette(piece.identifier)).toBe(true);

      novel.putPaletteAway();
      fixture.detectChanges();
      expect(inNovel('vn-palette')).toBeNull();
      other.destroy();
    });

    it('fills a line’s references in from the piece as it sends, and leaves one nothing answers as typed', async () => {
      await say('2d6+{斬撃力} {歓喜}');

      expect(said()).toEqual(['2d6+12 {歓喜}']);
    });

    it('breaks a line where one is written in it', async () => {
      await say('構えて\\n振り下ろす');

      expect(said()).toEqual(['構えて\n振り下ろす']);
    });

    it('aims a line at the pieces it says', async () => {
      const goblin = GameCharacter.create('ゴブリン', 1, addImage());
      goblin.detailDataElement!.appendChild(DataElement.create('回避', 7, {}, `dodge_${goblin.identifier}`));
      goblin.targeted = true;

      await say('2d6>=t{回避} 斬る');

      expect(said()[0]).toContain('2d6>=7 斬る');
      expect(said()[0]).toContain('ゴブリン');
      goblin.destroy();
    });

    it('rolls with the dice bot of the palette, and keeps one picked for the piece with it', () => {
      piece.chatPalette!.dicebot = 'Cthulhu7th';
      expect(component.gameType).toBe('Cthulhu7th');

      component.gameType = 'SwordWorld2.5';
      expect(piece.chatPalette!.dicebot).toBe('SwordWorld2.5');

      component.sendFrom = PeerCursor.myCursor.identifier;
      expect(component.gameType).not.toBe('SwordWorld2.5');
    });
  });

  it('follows the character chosen in the non-player tool', () => {
    const npc = GameCharacter.create('NPCテスト', 1, addImage());
    createComponent();
    const registry = TestBed.inject(ChatPaletteRegistryService);
    expect(registry.active()).not.toBeNull();
    registry.active()!.openPalette(npc.identifier);
    expect(component.sendFrom).toBe(npc.identifier);
    npc.destroy();
  });

  describe('where the room keeps a player to their own pieces', () => {
    const held: GameCharacter[] = [];

    function heldBy(owner: string, name: string): GameCharacter {
      const piece = pieceHeldBy(owner, name);
      held.push(piece);
      return piece;
    }

    beforeEach(() => {
      sitAsPlayerInRoom('me');
    });

    afterEach(() => {
      keepPlayersToOwnPieces(false);
      for (const piece of held.splice(0)) piece.destroy();
    });

    it('offers no piece the reader may not speak as, and gives way to one it may once the room says so', () => {
      const own = heldBy('me', '自分の駒');
      const theirs = heldBy('someone', 'よその駒');
      createComponent();
      component.sendFrom = theirs.identifier;
      expect(component.sendFrom).toBe(theirs.identifier);

      keepPlayersToOwnPieces(true);
      fixture.detectChanges();

      expect(component.gameCharacters()).toContain(own);
      expect(component.gameCharacters()).not.toContain(theirs);
      expect(component.speakerOptions().map((option) => option.identifier)).not.toContain(theirs.identifier);
      expect(component.sendFrom).not.toBe(theirs.identifier);
      expect(component.gameCharacters().map((character) => character.identifier)).toContain(component.sendFrom);
    });

    it('follows no piece chosen in the non-player tool that the reader may not speak as', () => {
      const own = heldBy('me', '自分の駒');
      const theirs = heldBy('someone', 'よその駒');
      keepPlayersToOwnPieces(true);
      createComponent();
      const registry = TestBed.inject(ChatPaletteRegistryService);
      registry.active()!.openPalette(own.identifier);

      registry.active()!.openPalette(theirs.identifier);

      expect(component.sendFrom).toBe(own.identifier);
    });
  });

  it('waits less at a higher speed', () => {
    vi.useFakeTimers();
    TestBed.inject(VisualNovelSettingsService).setAutoPlaySpeed(2);
    addMessage('あい');
    addMessage('うえ');
    addMessage('おか');
    createComponent();
    component.playFromStart();
    fixture.detectChanges();
    vi.advanceTimersByTime(100);
    fixture.detectChanges();
    expect(component.isTyping()).toBe(false);
    vi.advanceTimersByTime(700);
    fixture.detectChanges();
    expect(component.currentIndex()).toBe(1);
  });

  it('closes the backlog alone while it is open', () => {
    createComponent();
    const vnMode = TestBed.inject(VisualNovelModeService);
    vnMode.activate();
    component.toggleBacklog();
    component.onKeydown(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(component.isBacklogOpen()).toBe(false);
    expect(vnMode.active()).toBe(true);
  });
  it('opens the speaker sheet and closes it again by the same button, and knows when it is closed elsewhere', () => {
    addMessage('やあ', 'アリス', addImage());
    createComponent();
    const panels = TestBed.inject(PanelService);

    component.toggleCharacterSheet();
    expect(component.sheetOpen()).toBe(true);
    expect(panels.hasSingle(VN_SHEET_PANEL)).toBe(true);

    component.toggleCharacterSheet();
    expect(component.sheetOpen()).toBe(false);

    component.toggleCharacterSheet();
    panels.closeSingle(VN_SHEET_PANEL);
    expect(component.sheetOpen()).toBe(false);
  });

  it('opens each small window of the bar by its own name and closes it by the same button', () => {
    createComponent();
    const panels = TestBed.inject(PanelService);
    const toggles: [string, () => void][] = [
      [VN_EMOTE_PANEL, () => component.toggleEmote()],
      [VN_DIRECTION_PANEL, () => component.toggleDirection()],
      [VN_DISPLAY_PANEL, () => component.toggleDisplaySettings()],
    ];

    for (const [name, toggle] of toggles) {
      toggle();
      expect(panels.hasSingle(name)).toBe(true);
      toggle();
      expect(panels.hasSingle(name)).toBe(false);
    }
  });

  describe('clearing the portraits', () => {
    it('empties the stage and keeps the notice out of the script', () => {
      const image = addImage();
      addMessage('やあ', 'モンスターA', image);
      createComponent();
      fixture.detectChanges();
      expect(component.stageCharacters()).toHaveLength(1);
      const linesBefore = component.messages().length;

      PeerCursor.myCursor.role = PeerRole.GameMaster;
      TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);
      TestBed.inject(VisualNovelSceneService).resetStage(tab);
      TestBed.inject(ObjectChangeService).notifyChanged(tab.identifier);
      fixture.detectChanges();

      // Nothing has been said since, so the reader is still on the last line; the stage is
      // cleared all the same, and there is no extra line to press through.
      expect(component.stageCharacters()).toEqual([]);
      expect(component.messages()).toHaveLength(linesBefore);
      expect(tab.chatMessages.at(-1)?.isOutOfStory).toBe(true);
    });

    it('keeps the stage clearing behind a line that was opened afterwards', () => {
      const image = addImage();
      addMessage('やあ', 'モンスターA', image);
      const secret = tab.addMessage({
        from: 'test-user',
        name: 'ダイス',
        text: '隠しダイス → 6',
        timestamp: nextTimestamp++,
        tag: 'system-message secret',
      });
      createComponent();

      PeerCursor.myCursor.role = PeerRole.GameMaster;
      TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);
      TestBed.inject(VisualNovelSceneService).resetStage(tab);
      const notice = tab.chatMessages[tab.chatMessages.length - 1];
      tab.addMessage({
        from: 'test-user',
        name: 'モンスターA',
        text: 'もどってきた',
        timestamp: notice.timestamp + 1,
        imageIdentifier: image,
        sendFrom: characterFor('モンスターA').identifier,
      });
      // and the roll from before the clearing is opened, which brings it to the end of the tab
      TestBed.inject(ChatLineEditService).discloseMessage(secret);
      TestBed.inject(ObjectChangeService).notifyChanged(tab.identifier);
      fixture.detectChanges();

      // The clearing lies before what was said since, so that line still stands on the stage.
      expect(component.stageCharacters()).toHaveLength(1);
    });

    it('shows the stage as it stood when read back to before the clearing', () => {
      const image = addImage();
      addMessage('やあ', 'モンスターA', image);
      addMessage('こんばんは', 'モンスターA', image);
      createComponent();

      PeerCursor.myCursor.role = PeerRole.GameMaster;
      TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);
      TestBed.inject(VisualNovelSceneService).resetStage(tab);
      TestBed.inject(ObjectChangeService).notifyChanged(tab.identifier);
      component.jumpTo(0);
      fixture.detectChanges();

      expect(component.stageCharacters()).toHaveLength(1);
    });
  });
  describe('pieces off the table', () => {
    function speakersOnStage(): string[] {
      return component.stageCharacters().map((chara) => chara.name);
    }

    async function moveTo(name: string, place: string): Promise<void> {
      characterFor(name).setLocation(place);
      await Promise.resolve();
      fixture.detectChanges();
    }

    it('takes a piece put out of sight off the stage, and reads its line in the window as a person’s', async () => {
      addMessage('こんにちは', 'アリス', addImage());
      addMessage('……', '闇の魔物', addImage());
      createComponent();
      expect(speakersOnStage()).toEqual(['アリス', '闇の魔物']);
      expect(component.speechLayout()).toBe('bubble');

      await moveTo('闇の魔物', CONCEALED_LOCATION);

      expect(speakersOnStage()).toEqual(['アリス']);
      expect(component.messages().map((message) => message.text)).toEqual(['こんにちは', '……']);
      expect(component.currentMessage()?.text).toBe('……');
      expect(component.speechLayout()).toBe('adv');
      expect(component.bubbleAnchor()).toBeNull();
      expect(component.speakerName()).toBe('闇の魔物');
    });

    it('stands it again once it is brought back to the table', async () => {
      addMessage('……', '闇の魔物', addImage());
      createComponent();

      await moveTo('闇の魔物', CONCEALED_LOCATION);
      expect(speakersOnStage()).toEqual([]);

      await moveTo('闇の魔物', 'table');
      expect(speakersOnStage()).toEqual(['闇の魔物']);
      expect(component.activeStageCharacter()?.name).toBe('闇の魔物');
      expect(component.speechLayout()).toBe('bubble');
    });

    it('follows the piece itself while it is off the stage, not only the list of pieces', () => {
      addMessage('……', '闇の魔物', addImage());
      const lurker = characterFor('闇の魔物');
      lurker.location.name = CONCEALED_LOCATION;
      createComponent();
      expect(speakersOnStage()).toEqual([]);

      lurker.location.name = 'table';
      TestBed.inject(ObjectChangeService).notifyChanged(lurker.identifier);
      fixture.detectChanges();

      expect(speakersOnStage()).toEqual(['闇の魔物']);
    });

    it('takes a piece sent to the graveyard off the stage, its model too, for the game master as for anyone', async () => {
      addMessage('やあ', 'アリス', addImage());
      addMessage('ぐふっ', 'ボブ', addImage());
      characterFor('ボブ').modelIdentifier = 'knight';
      vi.spyOn(TestBed.inject(ModelStorage), 'get').mockImplementation(
        (identifier) => (identifier === 'knight' ? { isReady: true, url: 'blob:knight' } : null) as never
      );
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      createComponent();
      fixture.detectChanges();
      expect((fixture.nativeElement as HTMLElement).querySelectorAll('[data-testid="vn-stage-model"]')).toHaveLength(1);

      await moveTo('ボブ', GRAVEYARD_LOCATION);

      expect(speakersOnStage()).toEqual(['アリス']);
      expect((fixture.nativeElement as HTMLElement).querySelectorAll('[data-testid="vn-stage-model"]')).toHaveLength(0);
      expect(component.messages().map((message) => message.text)).toContain('ぐふっ');

      await moveTo('ボブ', 'table');
      expect(speakersOnStage()).toEqual(['アリス', 'ボブ']);
    });

    it('keeps a piece put away in an inventory on the stage', async () => {
      addMessage('やあ', 'アリス', addImage());
      addMessage('どうも', 'ボブ', addImage());
      createComponent();

      await moveTo('アリス', 'common');
      await moveTo('ボブ', PeerCursor.myCursor.peerId || 'my-peer');

      expect(speakersOnStage()).toEqual(['アリス', 'ボブ']);
    });
  });

  describe('what the game master says as themselves', () => {
    function gameMasterSpeaks(text: string): void {
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);
      tab.addMessage({
        from: PeerCursor.myCursor.userId,
        name: 'ゲームマスター',
        text,
        timestamp: Date.now(),
        sendFrom: PeerCursor.myCursor.identifier,
      });
    }

    beforeEach(() => {
      if (!ObjectStore.instance.get(PeerCursor.myCursor.identifier)) PeerCursor.myCursor.initialize();
    });

    it('gives it the place the room own notices get, under the speaker own picture', () => {
      gameMasterSpeaks('では、判定をどうぞ');
      createComponent();

      const above = component.systemSpeaker();
      expect(above).not.toBeNull();
      expect(above?.speakerName).toBe('ゲームマスター');
      expect(above?.isSpeaker).toBe(true);
      // Not spoken in the scene, so no balloon and no window at the foot of the screen.
      expect(component.speechLayout()).toBeNull();
      expect(component.bubbleAnchor()).toBeNull();
    });

    it('leaves a character line alone', () => {
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);
      addMessage('やあ', 'アリス', addImage());
      createComponent();

      expect(component.systemSpeaker()).toBeNull();
      expect(component.speechLayout()).toBe('bubble');
    });
  });
  describe('taking leave with a line', () => {
    it('keeps the portrait for that line and lets it go on the next', () => {
      const image = addImage();
      addMessage('またね 〔退場〕', 'アリス', image);
      addMessage('行ってしまった', 'ボブ', addImage());
      createComponent();

      TestBed.inject(VisualNovelPlaybackService).jumpTo(0);
      fixture.detectChanges();
      expect(component.stageCharacters().map((chara) => chara.name)).toContain('アリス');
      expect(component.stageCharacters().find((chara) => chara.name === 'アリス')?.isLeaving).toBe(true);

      component.toLatest();
      fixture.detectChanges();
      expect(component.stageCharacters().map((chara) => chara.name)).not.toContain('アリス');
    });

    it('holds the fade back until the words are all there', () => {
      addMessage('またね 〔退場〕', 'アリス', addImage());
      createComponent();
      TestBed.inject(VisualNovelSettingsService).setTypewriterSpeed('slow');
      fixture.detectChanges();

      expect(component.isTyping()).toBe(true);
      expect(component.isLeavingLine()).toBe(false);

      component.userAdvance();
      fixture.detectChanges();
      expect(component.isTyping()).toBe(false);
      expect(component.isLeavingLine()).toBe(true);
    });

    it('does not fade for a reader who asked for less motion', () => {
      addMessage('またね 〔退場〕', 'アリス', addImage());
      createComponent();
      TestBed.inject(VisualNovelSettingsService).setReduceMotion(true);
      fixture.detectChanges();

      expect(component.isLeavingLine()).toBe(false);
    });
  });
  describe('speaking from above', () => {
    it('offers nobody but the cast to a player', () => {
      addMessage('やあ', 'アリス', addImage());
      createComponent();

      expect(component.speakerOptions().map((option) => option.identifier)).not.toContain(
        PeerCursor.myCursor.identifier
      );
    });

    it('lets the game master send a line as themselves without leaving novel mode', () => {
      addMessage('やあ', 'アリス', addImage());
      createComponent();
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);
      fixture.detectChanges();

      // First, so it is not hunted for among a long cast.
      expect(component.speakerOptions()[0].identifier).toBe(PeerCursor.myCursor.identifier);
    });

    it('keeps the game master as the speaker once they choose themselves, whatever the cast does', async () => {
      addMessage('やあ', 'アリス', addImage());
      createComponent();
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);
      fixture.detectChanges();
      component.sendFrom = PeerCursor.myCursor.identifier;
      fixture.detectChanges();
      await fixture.whenStable();
      expect(component.sendFrom).toBe(PeerCursor.myCursor.identifier);
      const character = component.gameCharacters()[0];
      character.name = 'アリス2';
      TestBed.inject(ObjectChangeService).notifyChanged(character.identifier);
      fixture.detectChanges();
      await fixture.whenStable();
      expect(component.sendFrom).toBe(PeerCursor.myCursor.identifier);
    });

    it('takes the offer away again once the role is given up', () => {
      addMessage('やあ', 'アリス', addImage());
      createComponent();
      const objectChange = TestBed.inject(ObjectChangeService);
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      objectChange.notifyChanged(PeerCursor.myCursor.identifier);
      expect(component.speakerOptions()).toHaveLength(2);

      PeerCursor.myCursor.role = PeerRole.Player;
      objectChange.notifyChanged(PeerCursor.myCursor.identifier);

      expect(component.speakerOptions()).toHaveLength(1);
    });
  });
});
