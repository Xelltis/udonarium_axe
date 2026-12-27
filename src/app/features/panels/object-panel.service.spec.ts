import { signal, ViewContainerRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  type ChatPaletteHandle,
  ChatPaletteRegistryService,
} from '@axe/application/chat/chat-palette-registry.service';
import { ChatPreferencesService } from '@axe/application/chat/chat-preferences.service';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { GameCharacterSheetComponent } from '@axe/features/character/game-character-sheet/game-character-sheet.component';
import { ChatPaletteComponent } from '@axe/features/chat/chat-palette/chat-palette.component';
import { RemoteControllerComponent } from '@axe/features/controller/remote-controller/remote-controller.component';
import { FoeSettlingComponent } from '@axe/features/dungeon-run/foe-settling/foe-settling.component';
import { ObjectPanelService } from '@axe/features/panels/object-panel.service';
import { keepPlayersToOwnPieces, pieceHeldBy, sitAsPlayerInRoom } from '@axe/testing/play-limits-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ObjectPanelService', () => {
  let service: ObjectPanelService;
  let openLazy: ReturnType<typeof vi.fn>;
  let selectObject: ReturnType<typeof vi.spyOn>;

  const character = { identifier: 'c1', aliasName: 'character', name: 'Alice' } as GameCharacter;
  const terrain = { identifier: 't1', aliasName: 'terrain', name: 'Hill' } as Terrain;

  beforeEach(() => {
    openLazy = vi.fn();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    TestBed.overrideProvider(PanelService, { useValue: { openLazy } });
    TestBed.overrideProvider(PointerDeviceService, { useValue: { pointers: [{ x: 1000, y: 700 }] } });
    selectObject = vi.spyOn(TestBed.inject(SelectionSignalService), 'selectObject');
    service = TestBed.inject(ObjectPanelService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  it('centres a sheet on the pointer and selects what it shows', async () => {
    service.openSheet(terrain, 'Terrain - Hill', { width: 600, height: 300 });

    expect(selectObject).toHaveBeenCalledWith('t1', 'terrain');
    const [load, option, setup] = openLazy.mock.calls[0];
    expect(option).toEqual(
      expect.objectContaining({ title: 'Terrain - Hill', width: 600, height: 300, left: 700, top: 550 })
    );
    await expect(load()).resolves.toBe(GameCharacterSheetComponent);
    const sheet = { tabletopObject: null } as unknown as GameCharacterSheetComponent;
    setup(sheet);
    expect(sheet.tabletopObject).toBe(terrain);
  });

  it('opens what a book leaves to settle of a foe beside the pointer, about that foe', async () => {
    service.openSettling(character);

    const [load, option, setup] = openLazy.mock.calls[0];
    expect(option).toMatchObject({ width: 300, height: 420, about: character });
    await expect(load()).resolves.toBe(FoeSettlingComponent);
    const settling = { pieceIdentifier: signal('') };
    setup(settling);
    expect(settling.pieceIdentifier()).toBe('c1');
  });

  it("opens a piece's sheet on its settings when asked to", () => {
    service.openSheetSettings(character, 'Sheet - Alice', { width: 800, height: 600 });

    const [, option, setup] = openLazy.mock.calls[0];
    expect(option).toEqual(expect.objectContaining({ title: 'Sheet - Alice', width: 800, height: 600 }));
    const sheet = { tabletopObject: null, activeTab: signal<'sheet' | 'settings'>('sheet') };
    setup(sheet);
    expect(sheet.tabletopObject).toBe(character);
    expect(sheet.activeTab()).toBe('settings');
  });

  it('offers to send the panel to a window of its own, or into one already out as a tab', () => {
    service.openSheet(terrain, 'Terrain - Hill', { width: 600, height: 300 });

    const [, option] = openLazy.mock.calls[0];
    expect(option.controls?.map((control: { icon: string }) => control.icon)).toEqual(['open_in_new', 'add_to_queue']);
  });

  it('tells a panel drawn into a window that it is in one, and offers it no way out again', () => {
    const host = {} as ViewContainerRef;

    service.openSheet(terrain, 'Terrain - Hill', { width: 600, height: 300 }, {}, host);

    const [, option, , parent] = openLazy.mock.calls[0];
    expect(option.windowed).toBe(true);
    expect(option.controls).toEqual([]);
    expect(parent).toBe(host);
  });

  it('leaves a panel standing on the table knowing it is not in a window', () => {
    service.openSheet(terrain, 'Terrain - Hill', { width: 600, height: 300 });

    expect(openLazy.mock.calls[0][1].windowed).toBe(false);
  });

  it('takes a point and an offset of its own', () => {
    service.openSheet(
      terrain,
      'Terrain',
      { width: 600, height: 600 },
      { at: { x: 40, y: 50 }, offset: { x: -20, y: -30 } }
    );

    expect(openLazy.mock.calls[0][1]).toEqual(expect.objectContaining({ left: 60, top: 80 }));
  });

  it('names the character sheet after its character and hangs it to the left', () => {
    service.openCharacterSheet(character, { single: 'sheet:c1' });

    const option = openLazy.mock.calls[0][1];
    expect(option.title).toContain('Alice');
    expect(option).toEqual(
      expect.objectContaining({ width: 800, height: 600, left: 200, top: 400, single: 'sheet:c1' })
    );
  });

  it('opens the chat palette centred and the remote controller near the pointer', async () => {
    service.openChatPalette(character);
    service.openRemoteController(character);

    const [paletteLoad, palette] = openLazy.mock.calls[0];
    const [remoteLoad, remote] = openLazy.mock.calls[1];
    expect(palette).toEqual(expect.objectContaining({ width: 760, height: 500, left: 620, top: 450 }));
    expect(palette.single).toBeUndefined();
    expect(remote).toEqual(expect.objectContaining({ width: 700, height: 600, left: 750, top: 525 }));
    await expect(paletteLoad()).resolves.toBe(ChatPaletteComponent);
    await expect(remoteLoad()).resolves.toBe(RemoteControllerComponent);
  });

  it('opens no chat palette or remote controller, which speak as their piece, for one the reader may not speak as', () => {
    sitAsPlayerInRoom('me');
    const own = pieceHeldBy('me', '自分の駒');
    const theirs = pieceHeldBy('someone', 'よその駒');
    try {
      keepPlayersToOwnPieces(true);
      service.openChatPalette(theirs);
      service.openRemoteController(theirs);
      expect(openLazy).not.toHaveBeenCalled();

      service.openChatPalette(own);
      service.openRemoteController(own);
      expect(openLazy).toHaveBeenCalledTimes(2);
    } finally {
      keepPlayersToOwnPieces(false);
      own.destroy();
      theirs.destroy();
      PeerCursor.myCursor = null!;
    }
  });

  describe('showing the chat palette of a piece where the reader is', () => {
    function standing(kind: ChatPaletteHandle['kind'], shows = false): ChatPaletteHandle {
      const handle: ChatPaletteHandle = {
        kind,
        openPalette: vi.fn(() => true),
        showsPalette: () => shows,
        putPaletteAway: vi.fn(),
        bringForward: vi.fn(),
      };
      TestBed.inject(ChatPaletteRegistryService).register(handle);
      return handle;
    }

    afterEach(() => localStorage.removeItem(STORAGE_KEYS.chatPreferences));

    it('gets it out in the window used last and brings that forward, or opens one where none stands', () => {
      service.showChatPalette(character);
      expect(openLazy).toHaveBeenCalledTimes(1);

      const chat = standing('chat');
      service.showChatPalette(character);

      expect(chat.openPalette).toHaveBeenCalledWith(character.identifier);
      expect(chat.bringForward).toHaveBeenCalled();
      expect(openLazy).toHaveBeenCalledTimes(1);
    });

    it('keeps it apart from the chat for a reader who does, in the window that stands so or a new one', () => {
      TestBed.inject(ChatPreferencesService).setPalettesApart(true);
      const chat = standing('chat');
      service.showChatPalette(character);
      expect(openLazy).toHaveBeenCalledTimes(1);

      const apart = standing('palette');
      TestBed.inject(ChatPaletteRegistryService).use(chat);
      service.showChatPalette(character);

      expect(apart.openPalette).toHaveBeenCalledWith(character.identifier);
      expect(chat.openPalette).not.toHaveBeenCalled();
      expect(openLazy).toHaveBeenCalledTimes(1);
    });

    it('takes it out of view again where it is asked for in view, as a slot of the hotbar does', () => {
      const chat = standing('chat', true);

      service.toggleChatPalette(character);

      expect(chat.putPaletteAway).toHaveBeenCalled();
      expect(chat.openPalette).not.toHaveBeenCalled();
    });
  });

  it('opens each panel about its piece, whichever panel it is, so that one gone or out of sight opens nothing', () => {
    service.openSheet(terrain, 'Terrain', { width: 600, height: 300 });
    service.openChatPalette(character);
    service.openRemoteController(character);

    expect(openLazy.mock.calls.map(([, option]) => option.about)).toEqual([terrain, character, character]);
  });
});
