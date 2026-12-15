import { signal, ViewContainerRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AiLinkViewService } from '@axe/application/agent/ai-link-view.service';
import { MinigameViewService } from '@axe/application/minigame/minigame-view.service';
import { PanelOption, PanelService } from '@axe/application/ui/panel.service';
import { ScreenPlacesService } from '@axe/application/ui/screen-places.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { DOCK_ISLAND_GAP_PX } from '@axe/domain/ui/panel-dock';
import { RoomPanelName } from '@axe/domain/ui/room-panel';
import { HandOverviewPanelComponent } from '@axe/features/card/hand-overview/hand-overview-panel.component';
import { DiceTableSettingComponent } from '@axe/features/dice/dice-table-setting/dice-table-setting.component';
import { DungeonGeneratorComponent } from '@axe/features/dungeon-generator/dungeon-generator.component';
import { MapEditorPanelComponent } from '@axe/features/map-editor/editor/map-editor-panel.component';
import { PanelWindowRequest, PanelWindowService } from '@axe/features/panels/panel-window.service';
import {
  FEATURE_GUIDE_SIZE,
  featureGuideStartPlace,
  FIRST_PANEL_TOP,
  PEER_MENU_HEIGHT,
  PEER_MENU_WIDTH,
  peerMenuStartPlace,
  RoomPanelService,
  START_CHAT_LEAST_WIDTH,
  START_CHAT_SIZE,
  START_PANEL_BESIDE_MENU,
  START_PANEL_LEFT,
  START_PEER_MENU_LEAST_HEIGHT,
  startChatPlace,
  startPanels,
  WELCOME_SIZE,
  welcomePlace,
} from '@axe/features/panels/room-panel.service';
import { CharacterRosterPanelComponent } from '@axe/features/tabletop/character-roster/character-roster-panel.component';
import { SCREEN_EDGE_ATTRIBUTE, SCREEN_EDGE_PASSING } from '@axe/infrastructure/ui/screen-boxes';
import { dockStandIns } from '@axe/testing/docked-stand-ins';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('RoomPanelService', () => {
  let service: RoomPanelService;
  let openLazy: ReturnType<typeof vi.fn>;
  let standing: PanelService[];

  beforeEach(() => {
    openLazy = vi.fn();
    standing = [];
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    TestBed.overrideProvider(PanelService, { useValue: { openLazy, standingPanels: () => standing } });
    service = TestBed.inject(RoomPanelService);
  });

  afterEach(() => TestBed.resetTestingModule());

  function option(call = 0): PanelOption {
    return openLazy.mock.calls[call][1] as PanelOption;
  }

  /** Takes the pop-out button's word for how the panel is to be opened again. */
  function popOut(call = 0): PanelWindowRequest {
    let asked: PanelWindowRequest | null = null;
    vi.spyOn(TestBed.inject(PanelWindowService), 'popOut').mockImplementation((request) => {
      asked = request;
      return true;
    });
    option(call).controls![0].press({ close: vi.fn(), windowed: () => false } as unknown as PanelService);
    return asked!;
  }

  it('opens the AI link panel on the game master’s half when asked for by that name, and only then turns it', () => {
    const view = TestBed.inject(AiLinkViewService);
    const hasSingle = vi.fn(() => true);
    (TestBed.inject(PanelService) as unknown as { hasSingle: typeof hasSingle }).hasSingle = hasSingle;

    service.open('aiLink');
    expect(view.tab()).toBe('link');
    expect(option().single).toBe('ai-link');

    service.open('aiGm');
    expect(view.tab()).toBe('gm');
    expect(option(1).single).toBe('ai-link');

    // Asking whether it stands leaves the half shown alone, and so does moving it to a window of its
    // own and back: opened by the game master's name, it is the AI link panel by its own from there on.
    view.show('link');
    expect(service.isOpen('aiGm')).toBe(true);
    expect(view.tab()).toBe('link');
    const moved = popOut(1);
    moved.open({} as ViewContainerRef);
    expect(view.tab()).toBe('link');
    moved.restore();
    expect(view.tab()).toBe('link');
  });

  it('closes a panel that stands one at a time by its name, and never one that may stand several', () => {
    const closeSingle = vi.fn((single: string) => single === 'ai-link');
    (TestBed.inject(PanelService) as unknown as { closeSingle: typeof closeSingle }).closeSingle = closeSingle;

    expect(service.close('aiGm')).toBe(true);
    expect(closeSingle).toHaveBeenCalledWith('ai-link');
    expect(service.close('soundSettings')).toBe(false);
    expect(closeSingle).toHaveBeenCalledTimes(1);
  });

  it('turns the AI link panel to the game master’s half too when it is opened by that name among the panels opened in turn', () => {
    const view = TestBed.inject(AiLinkViewService);
    const panelOf = vi
      .spyOn(service as unknown as { panelOf(name: RoomPanelName): unknown }, 'panelOf')
      .mockReturnValue({ load: () => Promise.resolve({}), option: {} });

    service.openInTurn([['chatWindow'], ['aiGm']]);

    expect(panelOf).toHaveBeenCalledWith('aiLink');

    expect(view.tab()).toBe('gm');
  });

  it('opens the minigames panel on the game waiting for a bet when asked for by its own name, and on chō-han by the name chō-han went by', () => {
    const view = TestBed.inject(MinigameViewService);
    const show = vi.spyOn(view, 'show');
    const fitting = vi.spyOn(view, 'showFitting');

    service.open('minigames');
    expect([fitting.mock.calls.length, show.mock.calls.length]).toEqual([1, 0]);
    expect(option().single).toBe('minigames');

    service.open('chohan');
    expect(show).toHaveBeenLastCalledWith('chohan');
    expect(fitting).toHaveBeenCalledTimes(1);
    expect(option(1).single).toBe('minigames');
  });

  it('offers to send a panel on the table to a window of its own, or into one already out as a tab', () => {
    service.open('cutInList');

    expect(option().controls?.map((control) => control.icon)).toEqual(['open_in_new', 'add_to_queue']);
    expect(option().windowed).toBe(false);
  });

  it('shows the button only while this browser lets a panel out, as that can change once a mouse is seen', () => {
    const supported = vi.spyOn(TestBed.inject(PanelWindowService), 'isSupported', 'get').mockReturnValue(false);
    service.open('cutInList');
    const control = option().controls![0];
    const panel = {} as PanelService;
    expect(control.shown?.(panel)).toBe(false);

    supported.mockReturnValue(true);

    expect(control.shown?.(panel)).toBe(true);
  });

  it('does nothing when the button travelled to a window with the panel it was made for', () => {
    service.open('cutInList');
    const windows = vi.spyOn(TestBed.inject(PanelWindowService), 'popOut');

    option().controls![0].press({ close: vi.fn(), windowed: () => true } as unknown as PanelService);

    expect(windows).not.toHaveBeenCalled();
  });

  it('offers no way out again to one already in a window', () => {
    service.open('cutInList', {}, undefined, {} as ViewContainerRef);

    expect(option().controls).toEqual([]);
    expect(option().windowed).toBe(true);
  });

  it('opens it again in the window with everything it was asked for', () => {
    const setup = vi.fn();
    const host = {} as ViewContainerRef;
    service.open('cutInList', { width: 1200, title: 'カットイン' }, setup);

    popOut().open(host);

    const [, drawn, given, parent] = openLazy.mock.calls[1];
    expect(drawn).toEqual(expect.objectContaining({ width: 1200, title: 'カットイン', left: 0, top: 0 }));
    expect(given).toBe(setup);
    expect(parent).toBe(host);
  });

  it('brings a panel that went back to its kind’s edge back from its window afloat, known by its name still', () => {
    service.openInTurn([['chatWindow', { left: 10, top: 20, returnsToDock: true }]]);

    popOut().restore();

    const back = option(1);
    expect(back.returnsToDock).toBeUndefined();
    expect(back.reopenAs).toBe('chatWindow');
  });

  it('opens a panel from a button afloat, with no word of going back to its kind’s edge', () => {
    service.press('chatWindow');
    service.press('fileStorage');

    expect(option(0).returnsToDock).toBeUndefined();
    expect(option(1).returnsToDock).toBeUndefined();
  });

  it('brings it back the size it was, not the size the panel is opened at by default', () => {
    const setup = vi.fn();
    service.open('cutInList', { width: 1200, title: 'カットイン' }, setup);

    popOut().restore();

    const [, back, given] = openLazy.mock.calls[1];
    expect(back).toEqual(expect.objectContaining({ width: 1200, title: 'カットイン' }));
    expect(given).toBe(setup);
  });

  it('loads the map editor and the map generator at the size each is drawn at', async () => {
    service.open('mapEditor');
    service.open('dungeonGenerator');

    expect(option(0)).toEqual(expect.objectContaining({ width: 1100, height: 740 }));
    expect(option(1)).toEqual(expect.objectContaining({ width: 460, height: 660 }));
    await expect(openLazy.mock.calls[0][0]()).resolves.toBe(MapEditorPanelComponent);
    await expect(openLazy.mock.calls[1][0]()).resolves.toBe(DungeonGeneratorComponent);
  });

  describe('the list of effects', () => {
    afterEach(() => localStorage.removeItem(STORAGE_KEYS.effectLibrarySize));

    it('opens at 540 by 720 the first time, and may be made no smaller than 340 by 420', () => {
      localStorage.removeItem(STORAGE_KEYS.effectLibrarySize);

      service.open('effectLibrary');

      expect(option()).toEqual(expect.objectContaining({ width: 540, height: 720, minWidth: 340, minHeight: 420 }));
    });

    it('opens at the size the reader left it at, read as each one is opened', () => {
      localStorage.setItem(STORAGE_KEYS.effectLibrarySize, JSON.stringify({ width: 700, height: 600 }));
      service.open('effectLibrary');
      localStorage.setItem(STORAGE_KEYS.effectLibrarySize, 'broken');
      service.open('effectLibrary');

      expect(option(0)).toEqual(expect.objectContaining({ width: 700, height: 600, minWidth: 340, minHeight: 420 }));
      expect(option(1)).toEqual(expect.objectContaining({ width: 540, height: 720 }));
    });
  });

  it('opens the inventory as a panel the minimise button folds to its bar, like any other', () => {
    service.open('inventory');

    expect(option().minimizeToContent).toBeFalsy();
  });

  it('names a panel by what it is opened by, on the table and in a window of its own, where it is told apart by standing there', () => {
    service.open('chatWindow');
    service.open('aiGm');
    service.open('inventory', {}, undefined, {} as ViewContainerRef);

    expect([option(0).reopenAs, option(1).reopenAs, option(2).reopenAs]).toEqual(['chatWindow', 'aiLink', 'inventory']);
    expect([option(0).windowed, option(2).windowed]).toEqual([false, true]);
  });

  it('names no panel opened with something to set up or options of its own, which its name alone would not open', () => {
    service.open('menuEditor', {}, () => undefined);
    service.open('ownedCharacters', { title: '所持キャラクター' });
    service.open('diceTableSetting', { left: 10, top: 20, width: 300, height: 200 });

    expect([option(0).reopenAs, option(1).reopenAs, option(2).reopenAs]).toEqual([
      undefined,
      undefined,
      'diceTableSetting',
    ]);
  });

  describe('a panel whose code is fetched ahead of opening it', () => {
    it('is opened at once with what a panel opened by its name is opened with', async () => {
      const open = vi.fn();
      (TestBed.inject(PanelService) as unknown as { open: typeof open }).open = open;

      const component = await service.fetch('diceTableSetting');
      expect(component).toBe(DiceTableSettingComponent);
      service.openFetched('diceTableSetting', component!, { left: 300, top: 200, width: 500, height: 400 });

      expect(openLazy).not.toHaveBeenCalled();
      expect(open).toHaveBeenCalledTimes(1);
      const [opened, given] = open.mock.calls[0] as [unknown, PanelOption];
      expect(opened).toBe(DiceTableSettingComponent);
      expect(given).toMatchObject({ left: 300, top: 200, width: 500, height: 400, reopenAs: 'diceTableSetting' });
      expect(given.title).toBeTruthy();
      expect(given.controls?.map((control) => control.icon)).toEqual(['open_in_new', 'add_to_queue']);
    });
  });

  it('opens the panel the arrangements of panels are kept from as one alone', () => {
    service.open('panelLayouts');

    expect(option().single).toBe('panel-layouts');
  });

  it('opens a panel without a place of its own clear of the toolbars along the top, each next one a step lower', () => {
    service.open('diceTableSetting');
    service.open('statusAilment');

    expect(openLazy.mock.calls.map(([, given]) => (given as PanelOption).top)).toEqual([64, 84]);
  });

  it('counts the place of a panel without one of its own from the left of the table, beside panels docked there', () => {
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1280);
    service.open('diceTableSetting');
    dockStandIns({ left: 300 });
    service.open('statusAilment');
    service.open('diceTableSetting', { left: 40, top: 50 });

    expect(openLazy.mock.calls.map(([, given]) => (given as PanelOption).left)).toEqual([
      105,
      300 + 2 * DOCK_ISLAND_GAP_PX + 110,
      40,
    ]);
    vi.restoreAllMocks();
  });

  it('counts the place of a panel without one of its own down from the top of the table, under a band docked there', () => {
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1280);
    service.open('diceTableSetting');
    dockStandIns({ top: 200 });
    service.open('statusAilment');
    service.open('diceTableSetting', { left: 40, top: 50 });

    expect(openLazy.mock.calls.map(([, given]) => (given as PanelOption).top)).toEqual([
      64,
      200 + 2 * DOCK_ISLAND_GAP_PX + 84,
      50,
    ]);
    vi.restoreAllMocks();
  });

  it('opens a panel without a place of its own clear of a tool standing over the table, and one given a place where it is given', () => {
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1280);
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800);
    const toolbar = document.createElement('div');
    toolbar.setAttribute(SCREEN_EDGE_ATTRIBUTE, '');
    toolbar.getBoundingClientRect = () => new DOMRect(400, 120, 600, 90);
    document.body.append(toolbar);

    service.open('diceTableSetting');
    service.open('diceTableSetting', { left: 40, top: 50 });
    toolbar.remove();
    service.open('statusAilment');

    expect(openLazy.mock.calls.map(([, given]) => (given as PanelOption).top)).toEqual([218, 50, 104]);
    vi.restoreAllMocks();
  });

  it('opens a panel put below a tool as much lower as it is put down, no lower than it may be made, and leaves one given a place as high as asked', () => {
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1280);
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800);
    const toolbar = document.createElement('div');
    toolbar.setAttribute(SCREEN_EDGE_ATTRIBUTE, '');
    toolbar.getBoundingClientRect = () => new DOMRect(400, 120, 600, 90);
    document.body.append(toolbar);

    service.open('diceTableSetting', { width: 400, height: 600 });
    service.open('diceTableSetting', { width: 400, height: 200, minHeight: 160 });
    service.open('diceTableSetting', { width: 400, height: 600, top: 50 });
    toolbar.remove();
    service.open('diceTableSetting', { width: 400, height: 600 });

    const given = openLazy.mock.calls.map(([, option]) => option as PanelOption);
    expect(given.map(({ top, height }) => [top, height])).toEqual([
      [218, 600 - (218 - 64)],
      [238, 160],
      [50, 600],
      [124, 600],
    ]);
    vi.restoreAllMocks();
  });

  it('opens a panel without a place of its own as high as ever over a part out only while it is used, as the menu opened', () => {
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1280);
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800);
    const drawer = document.createElement('nav');
    drawer.setAttribute(SCREEN_EDGE_ATTRIBUTE, SCREEN_EDGE_PASSING);
    drawer.getBoundingClientRect = () => new DOMRect(300, 60, 500, 300);
    document.body.append(drawer);

    service.open('diceTableSetting', { width: 400, height: 600 });
    drawer.remove();

    expect(openLazy.mock.calls[0][1] as PanelOption).toMatchObject({ top: 64, height: 600 });
    vi.restoreAllMocks();
  });

  it('keeps the bar of a panel without a place of its own on the table, however much the tools take of it', () => {
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1280);
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800);
    const tall = document.createElement('div');
    tall.setAttribute(SCREEN_EDGE_ATTRIBUTE, '');
    tall.getBoundingClientRect = () => new DOMRect(300, 0, 800, 790);
    document.body.append(tall);

    service.open('diceTableSetting');
    tall.remove();

    expect((openLazy.mock.calls[0][1] as PanelOption).top).toBe(800 - 64);
    vi.restoreAllMocks();
  });

  it('opens a panel without a place of its own as high as ever beside a tool off to the side of it', () => {
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1280);
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800);
    const corner = document.createElement('div');
    corner.setAttribute(SCREEN_EDGE_ATTRIBUTE, '');
    corner.getBoundingClientRect = () => new DOMRect(980, 4, 300, 122);
    document.body.append(corner);

    service.open('diceTableSetting', { width: 400 });
    corner.remove();

    expect((openLazy.mock.calls[0][1] as PanelOption).top).toBe(64);
    vi.restoreAllMocks();
  });

  describe('where a panel opened by its name alone opens', () => {
    const LEFT_AT = { left: 300, top: 200, width: 500, height: 400 };

    it('opens where it was left, at the size it was left at, while no copy of it stands', () => {
      vi.spyOn(TestBed.inject(ScreenPlacesService), 'recall').mockReturnValue(LEFT_AT);

      service.open('inventory');

      expect(option()).toMatchObject({ ...LEFT_AT, reopenAs: 'inventory' });
      expect(option().seeksRoom).toBeUndefined();
    });

    it('opens a copy beside one standing in the clear nearest the step from the last, not where the first was left', () => {
      vi.spyOn(TestBed.inject(ScreenPlacesService), 'recall').mockReturnValue(LEFT_AT);
      standing.push({ reopenName: 'chatWindow' } as PanelService);

      service.open('chatWindow');

      expect(option()).toMatchObject({ left: 105, top: 64, width: 700, seeksRoom: true });
    });

    it('opens one never left in the clear nearest the step from the last', () => {
      vi.spyOn(TestBed.inject(ScreenPlacesService), 'recall').mockReturnValue(null);

      service.open('inventory');

      expect(option()).toMatchObject({ left: 105, top: 64, seeksRoom: true, reopenAs: 'inventory' });
    });

    it('opens one asked for a place just there, and one asked for a size or something to set up in the clear', () => {
      const recall = vi.spyOn(TestBed.inject(ScreenPlacesService), 'recall').mockReturnValue(LEFT_AT);

      service.open('inventory', { left: 40, top: 50 });
      service.open('inventory', { width: 300, height: 300 });
      service.open('inventory', {}, () => undefined);

      expect(option(0)).toMatchObject({ left: 40, top: 50 });
      expect(option(0).seeksRoom).toBeUndefined();
      expect(option(1)).toMatchObject({ width: 300, height: 300, seeksRoom: true });
      expect(option(2)).toMatchObject({ seeksRoom: true });
      expect(recall).not.toHaveBeenCalled();
    });
  });

  it('opens the list of pieces to aim at as one alone, however often it is asked for', () => {
    service.open('targetList');

    expect(option().single).toBe('target-list');
  });

  it('opens the list of the characters on the table as one alone, known by its name, loading it when first asked for', async () => {
    service.open('characterRoster');
    service.open('characterRoster');

    expect([option(0).single, option(1).single]).toEqual(['character-roster', 'character-roster']);
    expect(option().reopenAs).toBe('characterRoster');
    await expect(openLazy.mock.calls[0][0]()).resolves.toBe(CharacterRosterPanelComponent);
  });

  it('opens the list of everyone’s hands as one alone, known by its name, loading it when first asked for', async () => {
    service.open('handOverview');
    service.open('handOverview');

    expect([option(0).single, option(1).single]).toEqual(['hand-overview', 'hand-overview']);
    expect(option().reopenAs).toBe('handOverview');
    expect(option().title).toBe('全員の手札');
    await expect(openLazy.mock.calls[0][0]()).resolves.toBe(HandOverviewPanelComponent);
  });

  it('opens the table settings again beside one already open, as they keep to no single panel', () => {
    service.open('tableSetting');
    service.open('tableSetting');

    expect(openLazy).toHaveBeenCalledTimes(2);
    expect([option(0).single, option(1).single]).toEqual([undefined, undefined]);
  });

  it('loads the dice table settings, so the menu and the chat window open the same panel', async () => {
    service.open('diceTableSetting');

    expect(option()).toEqual(expect.objectContaining({ width: 650, height: 400 }));
    await expect(openLazy.mock.calls[0][0]()).resolves.toBe(DiceTableSettingComponent);
  });

  describe('several panels opened together', () => {
    let opened: string[];
    let arrive: Map<RoomPanelName, { resolve: (component: unknown) => void; reject: (reason: unknown) => void }>;

    beforeEach(() => {
      opened = [];
      arrive = new Map();
      openLazy.mockImplementation((load: () => Promise<unknown>, given: PanelOption) => {
        void load().then(
          () => opened.push(given.title!),
          () => undefined
        );
      });
      vi.spyOn(service as unknown as { panelOf(name: RoomPanelName): unknown }, 'panelOf').mockImplementation(
        (name: RoomPanelName) => ({
          load: () => new Promise((resolve, reject) => arrive.set(name, { resolve, reject })),
          option: {},
        })
      );
    });

    it('stands each over those before it, whichever code comes back first', async () => {
      service.openInTurn([
        ['peerMenu', { title: 'first' }],
        ['chatWindow', { title: 'second' }],
      ]);

      arrive.get('chatWindow')!.resolve({});
      await new Promise((resolve) => setTimeout(resolve));
      expect(opened).toEqual([]);
      arrive.get('peerMenu')!.resolve({});

      await vi.waitFor(() => expect(opened).toEqual(['first', 'second']));
    });

    it('still opens the rest when the code of one ahead of them cannot be fetched', async () => {
      service.openInTurn([
        ['peerMenu', { title: 'first' }],
        ['chatWindow', { title: 'second' }],
      ]);

      arrive.get('chatWindow')!.resolve({});
      arrive.get('peerMenu')!.reject(new Error('no chunk'));

      await vi.waitFor(() => expect(opened).toEqual(['second']));
    });
  });

  describe('pressing the button of a panel', () => {
    interface StandIn {
      readonly panel: PanelService;
      readonly close: ReturnType<typeof vi.fn>;
      readonly bringForward: ReturnType<typeof vi.fn>;
      readonly focus: ReturnType<typeof vi.fn>;
    }

    /** A panel standing by a name, floating at an order among the others unless told otherwise. */
    function stand(
      name: string,
      how: { order?: number; folded?: boolean; docked?: boolean; away?: boolean; cutIn?: boolean } = {}
    ): StandIn {
      const close = vi.fn();
      const bringForward = vi.fn();
      const focus = vi.fn();
      const away = { defaultView: { focus } } as unknown as Document;
      const panel = {
        reopenName: name,
        layer: 0,
        isCutIn: how.cutIn ?? false,
        invisible: false,
        frameless: false,
        isGhost: () => false,
        close,
        bringForward,
      } as unknown as PanelService;
      const frame = {
        docking: () =>
          how.docked ? { spot: { side: 'left' }, before: { left: 0, top: 0, width: 0, height: 0 } } : null,
        frontPanel: () => panel,
        isFolded: () => how.folded ?? false,
        stackOrder: () => how.order ?? 0,
        frameDocument: () => (how.away ? away : document),
      };
      (panel as unknown as { standingFrame: unknown }).standingFrame = frame;
      standing.push(panel);
      return { panel, close, bringForward, focus };
    }

    beforeEach(() => {
      (TestBed.inject(PanelService) as unknown as Record<string, unknown>)['hasSingle'] = () => false;
    });

    it('opens the panel where none stands by its name', () => {
      service.press('jukebox');

      expect(openLazy).toHaveBeenCalledTimes(1);
      expect(option().reopenAs).toBe('jukebox');
    });

    it('closes the panel standing in front of the others', () => {
      stand('chatWindow', { order: 3 });
      const jukebox = stand('jukebox', { order: 5 });

      service.press('jukebox');

      expect(jukebox.close).toHaveBeenCalled();
      expect(openLazy).not.toHaveBeenCalled();
    });

    it('brings forward the panel standing behind another, or folded to its bar, rather than opening another', () => {
      const jukebox = stand('jukebox', { order: 3, folded: true });
      stand('chatWindow', { order: 5 });

      service.press('jukebox');

      expect(jukebox.bringForward).toHaveBeenCalled();
      expect(jukebox.close).not.toHaveBeenCalled();
      expect(openLazy).not.toHaveBeenCalled();
    });

    it('takes no cut-in for a panel in front of the one pressed', () => {
      const jukebox = stand('jukebox', { order: 3 });
      stand('', { order: 9, cutIn: true });

      service.press('jukebox');

      expect(jukebox.close).toHaveBeenCalled();
    });

    it('brings forward the window of its own a panel stands in, rather than opening it again on the table', () => {
      const jukebox = stand('jukebox', { away: true });

      service.press('jukebox');

      expect(jukebox.focus).toHaveBeenCalled();
      expect(openLazy).not.toHaveBeenCalled();
    });

    it('opens one more beside the one standing with Shift held, for a panel that may stand several at a time', () => {
      const jukebox = stand('jukebox', { order: 5 });

      service.press('jukebox', { another: true });

      expect(openLazy).toHaveBeenCalledTimes(1);
      expect(jukebox.close).not.toHaveBeenCalled();
    });

    it('presses one that stands one at a time as ever with Shift held, as there is no second of it', () => {
      const guide = stand('featureGuide', { order: 5 });

      service.press('featureGuide', { another: true });

      expect(guide.close).toHaveBeenCalled();
      expect(openLazy).not.toHaveBeenCalled();
      expect(service.mayOpenAnother('featureGuide')).toBe(false);
      expect(service.mayOpenAnother('jukebox')).toBe(true);
    });

    it('opens one more at every press of a panel each copy of which shows a tab or a mode of its own', () => {
      for (const name of ['chatWindow', 'inventory', 'fileStorage', 'objectList'] as const) {
        openLazy.mockClear();
        const inFront = stand(name, { order: 9 });
        const behind = stand(name, { order: 1, folded: true });
        const away = stand(name, { away: true });

        service.press(name);

        expect(openLazy).toHaveBeenCalledTimes(1);
        expect(option().reopenAs).toBe(name);
        for (const copy of [inFront, behind, away]) {
          expect(copy.close).not.toHaveBeenCalled();
          expect(copy.bringForward).not.toHaveBeenCalled();
          expect(copy.focus).not.toHaveBeenCalled();
        }
        expect(service.opensAnotherAtPress(name)).toBe(true);
      }
      expect(service.opensAnotherAtPress('jukebox')).toBe(false);
      expect(service.opensAnotherAtPress('featureGuide')).toBe(false);
    });

    it('turns the AI link panel standing in front to the half its former name meant, rather than closing it', () => {
      const view = TestBed.inject(AiLinkViewService);
      const link = stand('aiLink', { order: 5 });

      service.press('aiGm');
      expect(view.tab()).toBe('gm');
      expect(link.close).not.toHaveBeenCalled();

      service.press('aiGm');
      expect(link.close).toHaveBeenCalled();
    });

    it('shows a panel it is sent to without ever closing it', () => {
      const inventory = stand('inventory', { order: 5 });

      service.show('inventory');
      expect(inventory.bringForward).toHaveBeenCalled();
      expect(inventory.close).not.toHaveBeenCalled();

      service.show('jukebox');
      expect(openLazy).toHaveBeenCalledTimes(1);
    });

    it('tells whether a panel stands by its name', () => {
      expect(service.isStanding('inventory')).toBe(false);
      stand('inventory');
      expect(service.isStanding('inventory')).toBe(true);
    });
  });
});

describe('where the connection panel opens as the welcome', () => {
  it('stands in the middle of a wide screen at its full size', () => {
    expect(welcomePlace({ width: 1440, height: 900 })).toEqual({
      ...WELCOME_SIZE,
      left: (1440 - WELCOME_SIZE.width) / 2,
      top: (900 - WELCOME_SIZE.height) / 2,
    });
  });

  it('gives up width and height on a smaller screen rather than running off it, still in its middle', () => {
    const place = welcomePlace({ width: 420, height: 400 });

    expect(place).toEqual({ width: 420 - 32, height: 400 - 32, left: 16, top: 16 });
  });
});

describe('the panels the room opens with', () => {
  const view = { width: 1440, height: 900 };
  const chat = {
    ...START_CHAT_SIZE,
    left: START_PANEL_LEFT,
    top: 900 - START_CHAT_SIZE.height - 20,
    returnsToDock: true,
  };
  const peers = { left: START_PANEL_LEFT, top: FIRST_PANEL_TOP, width: PEER_MENU_WIDTH, height: PEER_MENU_HEIGHT };

  it('are the connection panel and the chat window over it below on a wide screen, for a browser welcomed before', () => {
    expect(startPanels(view, false, false)).toEqual([
      ['peerMenu', { ...peers, returnsToDock: true }],
      ['chatWindow', chat],
    ]);
  });

  it('are the chat window and the welcome over it in the middle of a wide screen, for a browser opening the app for the first time', () => {
    expect(startPanels(view, false, true)).toEqual([
      ['chatWindow', chat],
      ['peerMenu', welcomePlace(view)],
    ]);
  });

  it("stand clear of the menu's sheet where it is out, as far as the screen leaves room", () => {
    expect(startPanels(view, false, false, true)).toEqual([
      ['peerMenu', { ...peers, left: START_PANEL_BESIDE_MENU, returnsToDock: true }],
      ['chatWindow', { ...chat, left: START_PANEL_BESIDE_MENU }],
    ]);
    expect(startChatPlace({ width: 900, height: 700 }, true).left).toBe(900 - START_CHAT_LEAST_WIDTH - 16);
    expect(startChatPlace({ width: 700, height: 700 }, true).left).toBe(700 - START_CHAT_LEAST_WIDTH - 16);
  });

  it('narrow the chat window to keep clear of the widgets down the right, no narrower than its least', () => {
    expect(startChatPlace({ width: 1280, height: 720 }, true)).toEqual({
      left: START_PANEL_BESIDE_MENU,
      top: 720 - START_CHAT_SIZE.height - 20,
      width: 1280 - START_PANEL_BESIDE_MENU - 256,
      height: START_CHAT_SIZE.height,
    });
    expect(startChatPlace({ width: 1000, height: 720 }, true).width).toBe(START_CHAT_LEAST_WIDTH);
    expect(startChatPlace({ width: 1920, height: 1080 }, true).width).toBe(START_CHAT_SIZE.width);
  });

  it('make the connection panel as high as the room above the chat window leaves, no lower than its least', () => {
    expect(peerMenuStartPlace({ width: 1280, height: 720 }, true).height).toBe(240 - 8 - FIRST_PANEL_TOP);
    expect(peerMenuStartPlace({ width: 1280, height: 600 }, true).height).toBe(START_PEER_MENU_LEAST_HEIGHT);
  });

  it('are the welcome alone on a phone, rising from the bottom of its screen, and none for a phone welcomed before', () => {
    expect(startPanels({ width: 390, height: 844 }, true, true)).toEqual([['peerMenu', { risesOnPhone: true }]]);
    expect(startPanels({ width: 390, height: 844 }, true, false)).toEqual([]);
  });
});

describe('where the guide to the features opens after the welcome', () => {
  it('is to the right of the chat window, as wide as the room before the widgets down the right leaves', () => {
    expect(featureGuideStartPlace({ width: 1920, height: 1080 }, true, 1583)).toEqual({
      left: 384 + 660 + 8,
      top: FIRST_PANEL_TOP,
      width: 1583 - 8 - (384 + 660 + 8),
      height: FEATURE_GUIDE_SIZE.height,
    });
  });

  it('stands over the chat window, the connection panel above it left in sight, where the room beside the chat is too narrow', () => {
    expect(featureGuideStartPlace({ width: 1440, height: 900 }, true, 1103)).toEqual({
      left: START_PANEL_BESIDE_MENU,
      top: 900 - START_CHAT_SIZE.height - 20,
      width: FEATURE_GUIDE_SIZE.width,
      height: START_CHAT_SIZE.height,
    });
    expect(featureGuideStartPlace({ width: 1280, height: 720 }, true, 943).width).toBe(
      943 - 8 - START_PANEL_BESIDE_MENU
    );
  });
});

describe('what follows the welcome', () => {
  const compact = signal(false);
  const widgets: HTMLElement[] = [];

  beforeEach(() => {
    compact.set(false);
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1920);
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(1080);
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    TestBed.overrideProvider(ViewportService, { useValue: { isCompact: compact } });
  });

  afterEach(() => {
    widgets.splice(0).forEach((widget) => widget.remove());
    localStorage.removeItem(STORAGE_KEYS.menuState);
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('is the connection panel where the room opens with it and the guide to its right, before the widgets down the right', () => {
    const player = document.createElement('div');
    player.setAttribute(SCREEN_EDGE_ATTRIBUTE, '');
    vi.spyOn(player, 'getBoundingClientRect').mockReturnValue(new DOMRect(1583, 40, 300, 99));
    document.body.append(player);
    widgets.push(player);
    const service = TestBed.inject(RoomPanelService);
    const opened = vi.spyOn(service, 'openInTurn').mockImplementation(() => undefined);

    service.afterWelcome(false);

    const view = { width: 1920, height: 1080 };
    expect(opened).toHaveBeenCalledWith([
      ['peerMenu', { ...peerMenuStartPlace(view, true), returnsToDock: true }],
      ['featureGuide', featureGuideStartPlace(view, true, 1583)],
    ]);
  });

  it('is the guide alone on a phone, and only where its first steps are asked for', () => {
    compact.set(true);
    const service = TestBed.inject(RoomPanelService);
    const shown = vi.spyOn(service, 'show').mockImplementation(() => undefined);
    const opened = vi.spyOn(service, 'openInTurn').mockImplementation(() => undefined);

    service.afterWelcome(false);
    expect(shown).not.toHaveBeenCalled();

    service.afterWelcome(true);
    expect(shown).toHaveBeenCalledWith('featureGuide');
    expect(opened).not.toHaveBeenCalled();
  });
});
