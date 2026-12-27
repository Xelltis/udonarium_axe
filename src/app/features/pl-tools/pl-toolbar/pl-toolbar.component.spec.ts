import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { FirstPersonService } from '@axe/application/tabletop/first-person.service';
import { TableHistoryService } from '@axe/application/tabletop/history/table-history.service';
import { PiecePlaceService } from '@axe/application/tabletop/piece-place.service';
import { TableFocusService } from '@axe/application/tabletop/table-focus.service';
import { TabletopActionService } from '@axe/application/tabletop/tabletop-action.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { BuffViewPreferenceService } from '@axe/application/ui/buff-view-preference.service';
import { ButtonGuideService } from '@axe/application/ui/button-guide.service';
import { MenuLayoutService } from '@axe/application/ui/menu-layout.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { PieceOverlayPreferenceService } from '@axe/application/ui/piece-overlay-preference.service';
import { ToolbarFoldService } from '@axe/application/ui/toolbar-fold.service';
import { ToolbarSceneService } from '@axe/application/ui/toolbar-scene.service';
import { WidgetVisibilityService } from '@axe/application/ui/widget-visibility.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { GameCharacter } from '@axe/domain/character/game-character';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { RangeArea } from '@axe/domain/tabletop/range';
import { TurnState } from '@axe/domain/tabletop/turn-state';
import { parseMenuLayout } from '@axe/domain/ui/menu-layout';
import { ButtonGuideEventHandlerService } from '@axe/features/button-guide/button-guide-event-handler.service';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { OwnedCharacterListPanelComponent } from '@axe/features/pl-tools/owned-character-list/owned-character-list-panel.component';
import { PlToolbarComponent } from '@axe/features/pl-tools/pl-toolbar/pl-toolbar.component';
import { layTableWide } from '@axe/testing/table-width';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { UiToolbarScenesComponent } from '@axe/ui/components/toolbar-scenes/toolbar-scenes.component';
import { TableToolDirective } from '@axe/ui/directives/table-tool.directive';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('PlToolbarComponent', () => {
  let component: PlToolbarComponent;
  let fixture: ComponentFixture<PlToolbarComponent>;
  let panelStub: {
    open: ReturnType<typeof vi.fn>;
    openLazy: ReturnType<typeof vi.fn>;
    standingPanels: () => readonly PanelService[];
  };
  let objectChange: ObjectChangeService;

  beforeEach(async () => {
    panelStub = { open: vi.fn(), openLazy: vi.fn(), standingPanels: () => [] };
    await TestBed.configureTestingModule({
      imports: [PlToolbarComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
    TestBed.overrideProvider(PanelService, { useValue: panelStub });
    // The bar is a widget this seat can put away, and the choice is kept in the browser, so it is
    // said here rather than inherited from whatever ran before.
    TestBed.inject(WidgetVisibilityService).plToolbar.set(true);
    layTableWide(1440);
    fixture = TestBed.createComponent(PlToolbarComponent);
    component = fixture.componentInstance;
    objectChange = TestBed.inject(ObjectChangeService);
    PeerCursor.createMyCursor();
  });

  afterEach(() => {
    PeerCursor.myCursor = null!;
    Config.forget();
  });

  function bar(): HTMLElement | null {
    return fixture.nativeElement.querySelector('.pl-toolbar');
  }

  function setRole(role: PeerRole): void {
    PeerCursor.myCursor.role = role;
    objectChange.notifyChanged(PeerCursor.myCursor.identifier);
  }

  it('is stacked with the panels, drawn in front of one brought forward before it once it is pressed', async () => {
    const panel = document.createElement('div');
    panel.setAttribute('data-window-stack', '');
    panel.style.zIndex = '5';
    document.body.append(panel);
    try {
      fixture.detectChanges();
      await fixture.whenStable();
      const held = bar()!;

      held.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 10, clientY: 10 }));
      document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0, clientX: 10, clientY: 10 }));

      expect(held.classList).not.toContain('z-150');
      expect([panel.style.zIndex, held.style.zIndex]).toEqual(['1', '2']);
    } finally {
      panel.remove();
    }
  });

  it('carries the buffs on every piece to the next display, and shows which one is on', () => {
    const preference = TestBed.inject(BuffViewPreferenceService);
    preference.set('icon');
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('[data-testid="buff-view-cycle"]') as HTMLButtonElement;

    expect(button.querySelector('i')!.textContent).toBe('bubble_chart');

    button.click();
    fixture.detectChanges();

    expect(preference.mode()).toBe('detail');
    expect(button.querySelector('i')!.textContent).toBe('format_list_bulleted');
    expect(button.getAttribute('aria-label')).toContain('詳細');
  });

  it('turns to the lineup of a scene of play, naming its tools where the buttons are named, and back to the whole bar', () => {
    const scenes = TestBed.inject(ToolbarSceneService);
    const names = () =>
      Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('[data-testid="icon-button-text"]')).map((text) =>
        text.textContent?.trim().replaceAll('\u200b', '')
      );
    setRole(PeerRole.Player);
    scenes.choose('prepare');
    fixture.detectChanges();
    expect(names()).toEqual([]);

    scenes.setNames(true);
    scenes.choose('all');
    fixture.detectChanges();
    expect(names().length).toBeGreaterThan(5);

    fixture.nativeElement.querySelector('[data-testid="toolbar-scene-prepare"]').click();
    fixture.detectChanges();
    expect(names()).toEqual(['所有キャラ', 'コマを作る', 'キャラ取り込み', 'マイダイス', '画像']);

    scenes.setNames(false);
    scenes.choose('all');
    fixture.detectChanges();
    expect(names()).toEqual([]);
  });

  it('opens the arrangement of the lineup it draws now, asked for from the menu of its tabs', () => {
    const open = vi.spyOn(TestBed.inject(RoomPanelService), 'openMenuEditorOn').mockImplementation(() => undefined);
    setRole(PeerRole.Player);
    TestBed.inject(ToolbarSceneService).choose('prepare');
    fixture.detectChanges();

    fixture.debugElement.query(By.directive(UiToolbarScenesComponent)).componentInstance.arrange.emit();

    expect(open).toHaveBeenCalledWith('plPrepare');
    TestBed.inject(ToolbarSceneService).choose('all');
  });

  it('lets nothing be taken back while nothing was done, and takes it back once something was, put on the bar', () => {
    const next = signal<string | null>(null);
    const undo = vi.fn();
    Object.assign(TestBed.inject(TableHistoryService), { nextUndo: next, undo });
    TestBed.inject(MenuLayoutService).save('plToolbar', { nodes: [{ id: 'undo', command: 'undo' }] });
    try {
      setRole(PeerRole.Player);
      fixture.detectChanges();
      const button = fixture.nativeElement.querySelector('[data-testid="table-undo"]') as HTMLButtonElement;

      button.click();
      expect([button.getAttribute('aria-disabled'), undo.mock.calls.length]).toEqual(['true', 0]);

      next.set('「ゴブリン」の移動');
      fixture.detectChanges();
      button.click();
      expect([button.getAttribute('aria-disabled'), undo.mock.calls.length]).toEqual([null, 1]);
    } finally {
      TestBed.inject(MenuLayoutService).reset('plToolbar');
    }
  });

  it('opens the list of the characters you own', async () => {
    (component as unknown as { openOwnedCharacterList: () => void }).openOwnedCharacterList();
    expect(panelStub.openLazy).toHaveBeenCalledWith(
      expect.any(Function),
      expect.objectContaining({ width: 420, height: 560 })
    );
    await expect(panelStub.openLazy.mock.calls[0][0]()).resolves.toBe(OwnedCharacterListPanelComponent);
  });

  it('opens that list from the range button, and no shape menu, while there is nothing to work on', async () => {
    const toolbar = component as unknown as { toggleRangeMenu: () => void; rangeOpen: () => boolean };

    toolbar.toggleRangeMenu();

    expect(toolbar.rangeOpen()).toBe(false);
    expect(panelStub.openLazy).toHaveBeenCalledWith(
      expect.any(Function),
      expect.objectContaining({ width: 420, height: 560 })
    );
    await expect(panelStub.openLazy.mock.calls[0][0]()).resolves.toBe(OwnedCharacterListPanelComponent);
  });

  it('opens the inventory, which it carries from the start', () => {
    setRole(PeerRole.Player);
    fixture.detectChanges();
    const open = vi.spyOn(TestBed.inject(RoomPanelService), 'open').mockImplementation(() => {});

    (fixture.nativeElement.querySelector('[data-testid="fab-entry-inventory"]') as HTMLButtonElement).click();

    expect(open).toHaveBeenCalledWith('inventory');
  });

  it('writes out the name of every button beside it while the guide is out, and only then', () => {
    setRole(PeerRole.Player);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('ui-button-guide')).toBeNull();

    TestBed.inject(ButtonGuideService).show();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.pl-toolbar ui-button-guide')).toBeTruthy();
    const named = Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('.pl-toolbar [data-guide-label]'));
    expect(named.map((each) => each.getAttribute('data-guide-label'))).toContain('インベントリ');
    TestBed.inject(ButtonGuideService).hide();
  });

  it('lays a range for the piece by the corner the page lays things at for it, on the floor under one on a wall', () => {
    const character = GameCharacter.create('壁', 1, '');
    const toolbar = fixture.componentInstance as unknown as {
      activeCharacter: () => GameCharacter | null;
      createRange(typeName: string): void;
    };
    vi.spyOn(toolbar, 'activeCharacter').mockReturnValue(character);
    vi.spyOn(TestBed.inject(PiecePlaceService), 'floorCornerOf').mockReturnValue({ x: 950, y: 975, z: 0 });
    vi.spyOn(TestBed.inject(PiecePlaceService), 'follow').mockImplementation(() => undefined);
    const create = vi
      .spyOn(TestBed.inject(TabletopActionService), 'createSolidRangeArea')
      .mockReturnValue(RangeArea.create('範囲', 1, 2, 50));

    toolbar.createRange('CIRCLE');

    expect(create.mock.calls[0][0]).toEqual({ x: 950, y: 975, z: 0 });
    character.destroy();
  });

  describe('once somebody has put the guide on the bar', () => {
    afterEach(() => {
      TestBed.inject(ButtonGuideService).hide();
      TestBed.inject(MenuLayoutService).reset('plToolbar');
    });

    function arrange(): void {
      TestBed.inject(MenuLayoutService).save(
        'plToolbar',
        parseMenuLayout(
          JSON.stringify([
            { id: 'buttonGuide', command: 'buttonGuide', label: '操作ガイド' },
            { id: 'inventory', command: 'inventory', label: '持ち物' },
          ])
        )!
      );
      setRole(PeerRole.Player);
      fixture.detectChanges();
    }

    function guideButton(): HTMLButtonElement {
      return fixture.nativeElement.querySelector('[data-testid="fab-entry-buttonGuide"]');
    }

    it('brings the guide out from the bar, and names what is on it by the names it was given', () => {
      arrange();

      guideButton().click();
      fixture.detectChanges();

      expect(TestBed.inject(ButtonGuideService).shown()).toBe(true);
      const named = Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('.pl-toolbar [data-guide-label]'));
      expect(named.map((each) => each.getAttribute('data-guide-label'))).toEqual(
        expect.arrayContaining(['操作ガイド', '持ち物'])
      );
    });

    it('keeps the guide out when the button is pressed again, though the press puts it away first', () => {
      TestBed.inject(ButtonGuideEventHandlerService);
      arrange();
      const guide = TestBed.inject(ButtonGuideService);
      guide.show();
      TestBed.tick();

      guideButton().dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      guideButton().click();

      expect(guide.shown()).toBe(true);
    });
  });

  it('shows the toolbar to a player alone', async () => {
    setRole(PeerRole.Player);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(bar()).not.toBeNull();

    setRole(PeerRole.GameMaster);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(bar()).toBeNull();

    setRole(PeerRole.Guest);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(bar()).toBeNull();
  });

  describe('the turn', () => {
    let piece: GameCharacter;

    beforeEach(() => {
      setRole(PeerRole.Player);
      PeerCursor.myCursor.userId = 'me';
      piece = GameCharacter.create('アルト', 1, '');
      piece.setLocation('table');
      const turn = TurnState.instance;
      turn.round = 2;
      turn.phase = 'acting';
      turn.currentIdentifier = piece.identifier;
      objectChange.notifyChanged(turn.identifier);
    });

    afterEach(() => {
      const turn = TurnState.instance;
      turn.round = 0;
      turn.phase = 'idle';
      turn.currentIdentifier = '';
      piece.destroy();
    });

    async function draw(): Promise<HTMLElement> {
      objectChange.notifyChanged(piece.identifier);
      fixture.detectChanges();
      await fixture.whenStable();
      return fixture.nativeElement as HTMLElement;
    }

    it('gives whose turn it is a room of one width for the whole round, wider where the round is taken side by side', async () => {
      const room = async () => (await draw()).querySelector<HTMLElement>('[data-testid="pl-turn"]')!;
      expect((await room()).classList).toContain('w-52');
      expect((await room()).classList).toContain('shrink-0');

      const turnOrder = TestBed.inject(TurnOrderService);
      vi.spyOn(turnOrder, 'turnOrderMode', 'get').mockReturnValue('faction');
      vi.spyOn(turnOrder, 'currentSide', 'get').mockReturnValue('a-side');
      objectChange.notifyChanged(TurnState.instance.identifier);

      expect((await room()).classList).toContain('w-64');
      const side = (await room()).querySelector<HTMLElement>('[data-testid="pl-turn-side"]')!;
      expect(side.title).toBe(side.textContent!.trim());
      expect([...side.classList]).toEqual(expect.arrayContaining(['min-w-0', 'truncate']));
      const name = (await room()).querySelector<HTMLElement>('[data-testid="pl-turn-focus"]')!;
      expect([...name.classList]).toEqual(expect.arrayContaining(['min-w-0', 'truncate']));
      vi.restoreAllMocks();
    });

    it('moves the view to the piece whose turn it is when its name is pressed', async () => {
      const focus = vi.spyOn(TestBed.inject(TableFocusService), 'focusOn').mockImplementation(() => undefined);

      (await draw()).querySelector<HTMLButtonElement>('[data-testid="pl-turn-focus"]')!.click();

      expect(focus).toHaveBeenCalledWith(piece);
    });

    it('offers the next press only while the piece up is the player’s own, and hands the turn on with it', async () => {
      const next = vi.spyOn(TestBed.inject(TurnOrderService), 'endTurn').mockImplementation(() => undefined);
      piece.owner = 'someone-else';
      const others = await draw();
      expect(others.querySelector('[data-testid="pl-turn-next"]')).toBeNull();
      expect(others.querySelector('[data-testid="pl-turn"]')!.textContent).not.toContain('あなたの手番');

      piece.owner = 'me';
      const root = await draw();
      const own = root.querySelector<HTMLButtonElement>('[data-testid="pl-turn-next"]')!;
      expect(root.querySelector('[data-testid="pl-turn"]')!.contains(own)).toBe(true);
      expect(root.querySelector('[data-testid="pl-turn"]')!.textContent).toContain('あなたの手番');
      expect(own.getAttribute('aria-label')).toBe('自分のキャラクターの手番を終えて、次へ渡す');
      own.click();

      expect(next).toHaveBeenCalledTimes(1);
    });

    it('says the button ends the turn and hands it to nobody where a side moves freely through its phase', async () => {
      const endTurn = vi.spyOn(TestBed.inject(TurnOrderService), 'endTurn').mockImplementation(() => undefined);
      Config.instance.turnOrderMode = 'faction';
      Config.instance.factionPhaseMode = 'free';
      piece.owner = 'me';
      const own = (await draw()).querySelector<HTMLButtonElement>('[data-testid="pl-turn-next"]')!;

      expect(own.textContent).toContain('終了');
      expect(own.getAttribute('aria-label')).toBe('自分のキャラクターの手番を終える（次に動くコマは陣営の中で選ぶ）');
      own.click();
      expect(endTurn).toHaveBeenCalledTimes(1);
    });

    it('names a piece off the table as nothing to press, as the view has nowhere to go', async () => {
      piece.setLocation('common');

      const root = await draw();

      expect(root.querySelector('[data-testid="pl-turn-focus"]')).toBeNull();
      expect(root.textContent).toContain('アルト');
    });

    it('names a piece this player cannot see as nothing to press', async () => {
      vi.spyOn(TestBed.inject(VisionService), 'mayBeListed').mockReturnValue(false);
      piece.owner = 'someone-else';

      const root = await draw();

      expect(root.querySelector('[data-testid="pl-turn-focus"]')).toBeNull();
      expect(root.textContent).not.toContain('アルト');
    });
  });

  /** Moves the bar the way a hand does: taken hold of, by a mouse or a finger, moved, and let go or given up. */
  function drag(el: HTMLElement, left: string, top = el.style.top, givenUp = false, byTouch = false): void {
    const held = fixture.debugElement.query((found) => found.nativeElement === el);
    held.triggerEventHandler('draggable.start', byTouch ? new Event('touchstart') : new MouseEvent('mousedown'));
    el.style.left = left;
    el.style.top = top;
    if (givenUp) held.triggerEventHandler('draggable.cancelled');
    else held.triggerEventHandler('draggable.end', new MouseEvent('mouseup'));
  }

  it('is a tool of the table, which gives the focus back to the page once the pointer has pressed it', async () => {
    setRole(PeerRole.Player);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.debugElement.query(By.directive(TableToolDirective)).nativeElement).toBe(bar());
  });

  it('stays where it was dragged across a change of role', async () => {
    setRole(PeerRole.Player);
    fixture.detectChanges();
    await fixture.whenStable();

    const el = bar();
    expect(el).not.toBeNull();
    drag(el!, '360px', '240px');

    setRole(PeerRole.GameMaster);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(bar()).toBeNull();

    setRole(PeerRole.Player);
    fixture.detectChanges();
    await fixture.whenStable();

    const restored = bar();
    expect(restored).not.toBeNull();
    expect(restored!.style.left).toBe('360px');
    expect(restored!.style.top).toBe('240px');
  });

  it('takes a finger that drifts a little over a tap as having pressed, where a mouse moved as far has moved it', async () => {
    const widgets = TestBed.inject(WidgetVisibilityService);
    const comesBackAt = async () => {
      widgets.togglePlToolbar();
      fixture.detectChanges();
      await fixture.whenStable();
      widgets.togglePlToolbar();
      fixture.detectChanges();
      await fixture.whenStable();
      return bar()!.style.left;
    };
    setRole(PeerRole.Player);
    fixture.detectChanges();
    await fixture.whenStable();
    drag(bar()!, '360px', '8px');

    drag(bar()!, '368px', '8px', true, true);
    expect(await comesBackAt()).toBe('360px');

    drag(bar()!, '368px', '8px', true);
    expect(await comesBackAt()).toBe('368px');
    localStorage.removeItem('ui-widgets');
  });

  it('comes back where a drag that was given up left it', async () => {
    const widgets = TestBed.inject(WidgetVisibilityService);
    setRole(PeerRole.Player);
    fixture.detectChanges();
    await fixture.whenStable();
    drag(bar()!, '360px', '8px', true);

    widgets.togglePlToolbar();
    fixture.detectChanges();
    await fixture.whenStable();
    widgets.togglePlToolbar();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(bar()!.style.left).toBe('360px');
    localStorage.removeItem('ui-widgets');
  });

  it('hides from a player who turns it off in the widget menu, and comes back where it was', async () => {
    const widgets = TestBed.inject(WidgetVisibilityService);
    setRole(PeerRole.Player);
    fixture.detectChanges();
    await fixture.whenStable();
    drag(bar()!, '360px');

    widgets.togglePlToolbar();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(bar()).toBeNull();

    widgets.togglePlToolbar();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(bar()!.style.left).toBe('360px');
    localStorage.removeItem('ui-widgets');
  });

  it('switches the resource bars and the buffs over the pieces off and on again', async () => {
    setRole(PeerRole.Player);
    fixture.detectChanges();
    await fixture.whenStable();
    const overlay = TestBed.inject(PieceOverlayPreferenceService);
    const press = (id: string) =>
      (fixture.nativeElement.querySelector(`[data-testid="${id}"]`) as HTMLButtonElement).click();

    try {
      press('toolbar-resource-bars');
      press('toolbar-buffs');
      expect(overlay.resourceBars()).toBe(false);
      expect(overlay.buffs()).toBe(false);

      press('toolbar-resource-bars');
      press('toolbar-buffs');
      expect(overlay.resourceBars()).toBe(true);
      expect(overlay.buffs()).toBe(true);
    } finally {
      localStorage.removeItem('ui-piece-overlay');
    }
  });

  it('carries none of the widget switches, which belong to the display settings', async () => {
    setRole(PeerRole.Player);
    fixture.detectChanges();
    await fixture.whenStable();
    const icons = Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('ui-icon-button i')).map((icon) =>
      icon.textContent?.trim()
    );

    for (const widget of ['apps', 'schedule', 'radio_button_checked', 'network_check', 'play_circle']) {
      expect(icons).not.toContain(widget);
    }
  });

  describe('folding', () => {
    afterEach(() => localStorage.removeItem('ui-toolbars'));

    function tool(testId: string): HTMLElement | null {
      return fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
    }

    it('folds down to its title and opens again, and remembers which', async () => {
      setRole(PeerRole.Player);
      fixture.detectChanges();
      await fixture.whenStable();
      expect(tool('buff-view-cycle')).not.toBeNull();

      tool('pl-toolbar-fold')!.click();
      fixture.detectChanges();

      expect(bar()).not.toBeNull();
      expect(bar()!.textContent).toContain('PLツール');
      expect(tool('buff-view-cycle')).toBeNull();
      expect(TestBed.inject(ToolbarFoldService).isFolded('pl')).toBe(true);

      tool('pl-toolbar-fold')!.click();
      fixture.detectChanges();

      expect(tool('buff-view-cycle')).not.toBeNull();
      expect(TestBed.inject(ToolbarFoldService).isFolded('pl')).toBe(false);
    });

    it('closes the range menu along with the bar', async () => {
      setRole(PeerRole.Player);
      fixture.detectChanges();
      await fixture.whenStable();
      const toolbar = component as unknown as { rangeOpen: { set: (open: boolean) => void; (): boolean } };
      toolbar.rangeOpen.set(true);

      tool('pl-toolbar-fold')!.click();
      tool('pl-toolbar-fold')!.click();

      expect(toolbar.rangeOpen()).toBe(false);
    });
  });

  describe('looking out of a piece', () => {
    let table: GameTable;

    beforeEach(() => {
      localStorage.removeItem(STORAGE_KEYS.firstPersonPiece);
      table = new GameTable();
      table.width = 12;
      table.height = 12;
      table.gridSize = 50;
      table.initialize();
      setRole(PeerRole.Player);
    });

    afterEach(() => localStorage.removeItem(STORAGE_KEYS.firstPersonPiece));

    function pieceNamed(name: string): GameCharacter {
      const character = GameCharacter.create(name, 1, '');
      character.location = { name: 'table', x: 100, y: 100 };
      character.owner = PeerCursor.myCursor.userId;
      objectChange.notifyChanged(character.identifier);
      return character;
    }

    function button(): HTMLButtonElement {
      return fixture.nativeElement.querySelector('[data-testid="first-person-enter"]') as HTMLButtonElement;
    }

    function seats(): HTMLElement[] {
      return Array.from(fixture.nativeElement.querySelectorAll('[data-testid="first-person-seat"]'));
    }

    it('goes straight in when the seat has one piece to look out of', async () => {
      const piece = pieceNamed('斥候');
      fixture.detectChanges();
      await fixture.whenStable();

      button().click();
      fixture.detectChanges();

      expect(TestBed.inject(FirstPersonService).piece()?.identifier).toBe(piece.identifier);
      expect(seats()).toHaveLength(0);
    });

    it('asks which piece when the seat has several', async () => {
      pieceNamed('斥候');
      pieceNamed('狩人');
      fixture.detectChanges();
      await fixture.whenStable();

      button().click();
      fixture.detectChanges();

      const first = TestBed.inject(FirstPersonService);
      expect(first.showing()).toBe(false);
      expect(seats().map((seat) => seat.textContent?.trim())).toEqual(['斥候', '狩人']);

      seats()[1].click();
      fixture.detectChanges();

      expect(first.piece()?.name).toBe('狩人');
      expect(seats()).toHaveLength(0);
    });

    it('refuses the press, and says why, while the seat has no piece on the table', async () => {
      fixture.detectChanges();
      await fixture.whenStable();

      expect(button().getAttribute('aria-disabled')).toBe('true');
      expect(button().getAttribute('aria-label')).toContain('見られるコマがいません');

      button().click();
      fixture.detectChanges();

      expect(TestBed.inject(FirstPersonService).showing()).toBe(false);
    });

    it('leaves the view again on the same button, framed and said in use while the view stands', async () => {
      const piece = pieceNamed('斥候');
      const first = TestBed.inject(FirstPersonService);
      first.enterSeat(piece.identifier);
      fixture.detectChanges();
      await fixture.whenStable();

      expect(button().getAttribute('aria-label')).toBe('ダンジョンドリィマスターモード（使用中）');
      expect(button().querySelector('[data-command-mark="held"]')).not.toBeNull();

      button().click();
      fixture.detectChanges();

      expect(first.showing()).toBe(false);
    });

    async function sharedByGameMaster(): Promise<void> {
      const master = new PeerCursor();
      master.initialize();
      master.role = PeerRole.GameMaster;
      objectChange.notifyChanged(master.identifier);
      const piece = pieceNamed('斥候');
      table.sharedViewPiece = piece.identifier;
      objectChange.notifyChanged(table.identifier);
      fixture.detectChanges();
      await fixture.whenStable();
    }

    it('does not offer to leave a view the game master is holding everyone in', async () => {
      await sharedByGameMaster();

      const first = TestBed.inject(FirstPersonService);
      expect(first.forced()).toBe(true);
      expect(button().getAttribute('aria-label')).not.toBe('卓に戻る');

      button().click();
      fixture.detectChanges();

      expect(first.showing()).toBe(true);
    });

    it('stands the button down while the game master is sharing a view, and says so', async () => {
      await sharedByGameMaster();

      expect(button().getAttribute('aria-disabled')).toBe('true');
      expect(button().getAttribute('aria-label')).toBe('GM が共有中');
    });
  });
});
