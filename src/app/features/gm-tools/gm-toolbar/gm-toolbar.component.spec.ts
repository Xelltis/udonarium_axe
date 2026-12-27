import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { TableHistoryService } from '@axe/application/tabletop/history/table-history.service';
import { RulerService } from '@axe/application/tabletop/ruler.service';
import { GUEST_PERSONA, VisionService } from '@axe/application/tabletop/vision.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { MenuLayoutService } from '@axe/application/ui/menu-layout.service';
import { NpcBarService } from '@axe/application/ui/npc-bar.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { PieceOverlayPreferenceService } from '@axe/application/ui/piece-overlay-preference.service';
import { ToolbarFoldService } from '@axe/application/ui/toolbar-fold.service';
import { ToolbarSceneService } from '@axe/application/ui/toolbar-scene.service';
import { WidgetVisibilityService } from '@axe/application/ui/widget-visibility.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Card } from '@axe/domain/card/card';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TurnState } from '@axe/domain/tabletop/turn-state';
import { menuCommandOf } from '@axe/domain/ui/menu-command';
import { parseMenuLayout } from '@axe/domain/ui/menu-layout';
import { GameObjectListPanelComponent } from '@axe/features/gm-object-list/game-object-list-panel.component';
import { GmToolbarComponent } from '@axe/features/gm-tools/gm-toolbar/gm-toolbar.component';
import { MenuCommandService } from '@axe/features/menu/menu-command.service';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { layTableWide } from '@axe/testing/table-width';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { UiToolbarScenesComponent } from '@axe/ui/components/toolbar-scenes/toolbar-scenes.component';
import { TableToolDirective } from '@axe/ui/directives/table-tool.directive';

describe('GmToolbarComponent', () => {
  let component: GmToolbarComponent;
  let fixture: ComponentFixture<GmToolbarComponent>;
  let panelStub: {
    open: ReturnType<typeof vi.fn>;
    openLazy: ReturnType<typeof vi.fn>;
    standingPanels: () => readonly PanelService[];
  };

  beforeEach(async () => {
    panelStub = { open: vi.fn(), openLazy: vi.fn(), standingPanels: () => [] };
    await TestBed.configureTestingModule({
      imports: [GmToolbarComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
    TestBed.overrideProvider(PanelService, { useValue: panelStub });
    // The bar is a widget this seat can put away, and the choice is kept in the browser, so it is
    // said here rather than inherited from whatever ran before.
    TestBed.inject(WidgetVisibilityService).gmToolbar.set(true);
    layTableWide(1440);
    fixture = TestBed.createComponent(GmToolbarComponent);
    component = fixture.componentInstance;
  });

  /** Presses the entry wearing that mark, which is how somebody at the table reaches it. */
  function press(icon: string): void {
    PeerCursor.myCursor ??= Object.assign(new PeerCursor('me'), { role: PeerRole.GameMaster });
    fixture.detectChanges();
    const button = Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('ui-icon-button button')).find(
      (held) => held.querySelector('i')?.textContent?.trim() === icon
    );
    expect(button, icon).toBeTruthy();
    button!.click();
    fixture.detectChanges();
  }

  it('is stacked with the panels, drawn in front of one brought forward before it once it is pressed', async () => {
    const panel = document.createElement('div');
    panel.setAttribute('data-window-stack', '');
    panel.style.zIndex = '5';
    document.body.append(panel);
    try {
      PeerCursor.myCursor = Object.assign(new PeerCursor('me'), { role: PeerRole.GameMaster });
      fixture.detectChanges();
      await fixture.whenStable();
      const held = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.npc-bar-dropzone')!;

      held.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 10, clientY: 10 }));
      document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0, clientX: 10, clientY: 10 }));

      expect(held.classList).not.toContain('z-150');
      expect([panel.style.zIndex, held.style.zIndex]).toEqual(['1', '2']);
    } finally {
      panel.remove();
    }
  });

  it('writes whose turn it is in a room of one width for the whole round, wider where the round is taken side by side', async () => {
    PeerCursor.myCursor = Object.assign(new PeerCursor('me'), { role: PeerRole.GameMaster });
    const piece = GameCharacter.create('アルト', 1, '');
    const turn = TurnState.instance;
    turn.round = 2;
    turn.phase = 'acting';
    turn.currentIdentifier = piece.identifier;
    try {
      TestBed.inject(ObjectChangeService).notifyChanged(turn.identifier);
      fixture.detectChanges();
      await fixture.whenStable();

      const root = fixture.nativeElement as HTMLElement;
      const name = root.querySelector<HTMLElement>('[data-testid="gm-turn-name"]')!;
      expect(name.textContent).toBe('アルト');
      expect(name.title).toBe('アルト');
      expect([...name.classList]).toEqual(expect.arrayContaining(['min-w-0', 'truncate']));
      const room = () => root.querySelector<HTMLElement>('[data-testid="gm-turn"]')!;
      expect([...room().classList]).toEqual(expect.arrayContaining(['w-48', 'shrink-0']));

      const turnOrder = TestBed.inject(TurnOrderService);
      vi.spyOn(turnOrder, 'turnOrderMode', 'get').mockReturnValue('faction');
      vi.spyOn(turnOrder, 'currentSide', 'get').mockReturnValue('a-side');
      TestBed.inject(ObjectChangeService).notifyChanged(turn.identifier);
      fixture.detectChanges();
      await fixture.whenStable();

      expect(room().classList).toContain('w-64');
      const side = root.querySelector<HTMLElement>('[data-testid="gm-turn-side"]')!;
      expect(side.title).toBe(side.textContent!.trim());
      expect([...side.classList]).toEqual(expect.arrayContaining(['min-w-0', 'truncate']));
    } finally {
      vi.restoreAllMocks();
      turn.round = 0;
      turn.phase = 'idle';
      turn.currentIdentifier = '';
      piece.destroy();
    }
  });

  it('marks each of its tools by what pressing it leaves standing, as the menus do', async () => {
    PeerCursor.myCursor = Object.assign(new PeerCursor('me'), { role: PeerRole.GameMaster });
    vi.spyOn(TestBed.inject(RoomPanelService), 'isStanding').mockImplementation((name) => name === 'inventory');
    TestBed.inject(RulerService).inHand.set(true);
    try {
      fixture.detectChanges();
      await fixture.whenStable();
      const mark = (testId: string) =>
        (fixture.nativeElement as HTMLElement)
          .querySelector(`[data-testid="${testId}"] [data-command-mark]`)
          ?.getAttribute('data-command-mark');

      expect(mark('fab-entry-inventory')).toBe('open');
      expect(mark('toolbar-ruler')).toBe('held');
      expect(
        (fixture.nativeElement as HTMLElement)
          .querySelector('[data-testid="toolbar-ruler"]')!
          .getAttribute('aria-label')
      ).toBe('物差し（使用中）');
    } finally {
      TestBed.inject(RulerService).inHand.set(false);
      vi.restoreAllMocks();
    }
  });

  it('lets nothing be taken back while nothing was done, and takes it back once something was, put on the bar', () => {
    PeerCursor.myCursor = Object.assign(new PeerCursor('me'), { role: PeerRole.GameMaster });
    const next = signal<string | null>(null);
    const undo = vi.fn();
    Object.assign(TestBed.inject(TableHistoryService), { nextUndo: next, undo });
    TestBed.inject(MenuLayoutService).save('gmToolbar', { nodes: [{ id: 'undo', command: 'undo' }] });
    try {
      fixture.detectChanges();
      const button = fixture.nativeElement.querySelector('[data-testid="table-undo"]') as HTMLButtonElement;

      button.click();
      expect([button.getAttribute('aria-disabled'), undo.mock.calls.length]).toEqual(['true', 0]);

      next.set('「ゴブリン」の移動');
      fixture.detectChanges();
      button.click();
      expect([button.getAttribute('aria-disabled'), undo.mock.calls.length]).toEqual([null, 1]);
    } finally {
      TestBed.inject(MenuLayoutService).reset('gmToolbar');
    }
  });

  it('draws what a small menu holds rather than falling over it', async () => {
    // A bar has nowhere to open a small menu, but one can still reach its arrangement from a
    // file or from a version that allowed it, and a button standing for a menu has no command
    // behind it to run.
    localStorage.setItem(
      'axe.menu.gmToolbar',
      JSON.stringify([{ id: 'tools', icon: 'folder', label: '道具', items: [{ id: 'darkness', command: 'darkness' }] }])
    );
    try {
      TestBed.inject(MenuLayoutService).adopt({
        gmToolbar: parseMenuLayout(localStorage.getItem('axe.menu.gmToolbar')!)!,
      });
      PeerCursor.myCursor = Object.assign(new PeerCursor('me'), { role: PeerRole.GameMaster });
      fixture.detectChanges();
      await fixture.whenStable();

      const icons = Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('ui-icon-button button')).map(
        (held) => held.querySelector('i')?.textContent?.trim()
      );
      expect(icons).toContain('bedtime_off');
      expect(icons).not.toContain('folder');
      expect(() => press('bedtime_off')).not.toThrow();
    } finally {
      localStorage.removeItem('axe.menu.gmToolbar');
      TestBed.inject(MenuLayoutService).reset('gmToolbar');
    }
  });

  describe('turned to a scene of play', () => {
    let scenes: ToolbarSceneService;

    const marks = () =>
      Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('ui-icon-button button')).map((button) =>
        button.querySelector('i')?.textContent?.trim()
      );
    const names = () =>
      Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('[data-testid="icon-button-text"]')).map((text) =>
        text.textContent?.trim().replaceAll('\u200b', '')
      );

    beforeEach(() => {
      localStorage.removeItem(STORAGE_KEYS.toolbarScene);
      for (const key of ['axe.menu.gmToolbar', 'axe.menu.gmStage']) localStorage.removeItem(key);
      scenes = TestBed.inject(ToolbarSceneService);
      scenes.choose('all');
      PeerCursor.myCursor ??= Object.assign(new PeerCursor('me'), { role: PeerRole.GameMaster });
      fixture.detectChanges();
    });

    afterEach(() => {
      scenes.choose('all');
      TestBed.inject(MenuLayoutService).reset('gmStage');
      localStorage.removeItem(STORAGE_KEYS.toolbarScene);
    });

    it('carries the switch between the scenes, and draws the whole bar by its marks alone until one is chosen', () => {
      expect(fixture.nativeElement.querySelector('[data-testid="toolbar-scenes"]')).not.toBeNull();
      expect(names()).toEqual([]);
      expect(marks().length).toBeGreaterThan(12);
    });

    it('draws only the lineup of the scene it is turned to, by its marks alone as the whole bar is', () => {
      const whole = marks().length;
      fixture.nativeElement.querySelector('[data-testid="toolbar-scene-stage"]').click();
      fixture.detectChanges();

      expect(names()).toEqual([]);
      expect(marks()).toContain('queue_music');
      expect(marks().length).toBeLessThan(whole);
    });

    it('names each tool by what it is once this browser has the buttons named, on a scene and on the whole bar', () => {
      scenes.setNames(true);
      fixture.nativeElement.querySelector('[data-testid="toolbar-scene-stage"]').click();
      fixture.detectChanges();

      expect(names()).toEqual([
        'シーン',
        'ジュークボックス',
        'カットイン',
        'エフェクト',
        '戦闘カットイン',
        'ノベルモード',
        '全員の視点',
      ]);

      scenes.choose('play');
      fixture.detectChanges();
      expect(names()).toContain('暗闇');
      expect(names()).not.toContain('ジュークボックス');

      scenes.choose('all');
      fixture.detectChanges();
      expect(names()).toContain('暗闇');
      expect(names().length).toBeGreaterThan(12);
    });

    it('draws the whole bar with the tabs put away, whatever scene it stood on, keeping the ⋯ to bring them back', () => {
      const whole = marks();
      scenes.choose('stage');
      scenes.setTabs(false);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('[data-testid="toolbar-scenes"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="toolbar-scenes-more"]')).not.toBeNull();
      expect(marks()).toEqual(whole);
      scenes.setTabs(true);
    });

    it('opens the arrangement of the lineup it draws now, asked for from the menu of its tabs', () => {
      const open = vi.spyOn(TestBed.inject(RoomPanelService), 'openMenuEditorOn').mockImplementation(() => undefined);
      scenes.choose('stage');
      fixture.detectChanges();

      fixture.debugElement.query(By.directive(UiToolbarScenesComponent)).componentInstance.arrange.emit();

      expect(open).toHaveBeenCalledWith('gmStage');
    });

    it('does what a tool of the lineup is for, as the whole bar does', () => {
      const open = vi.spyOn(TestBed.inject(RoomPanelService), 'open').mockImplementation(() => undefined as never);
      scenes.choose('stage');
      fixture.detectChanges();

      press('queue_music');

      expect(open).toHaveBeenCalledWith('jukebox');
    });

    it('follows the way this screen has arranged the lineup of a scene', () => {
      TestBed.inject(MenuLayoutService).save('gmStage', { nodes: [{ id: 'jukebox', command: 'jukebox' }] });
      scenes.setNames(true);
      scenes.choose('stage');
      fixture.detectChanges();

      expect(names()).toEqual(['ジュークボックス']);
    });

    it('goes back to the whole bar, as it was arranged, when it is turned back', () => {
      const whole = marks();
      scenes.choose('battle');
      fixture.detectChanges();
      scenes.choose('all');
      fixture.detectChanges();

      expect(marks()).toEqual(whole);
      expect(names()).toEqual([]);
    });

    it('hides the switch with the tools while it is folded', () => {
      fixture.nativeElement.querySelector('[data-testid="gm-toolbar-fold"]').click();
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('[data-testid="toolbar-scenes"]')).toBeNull();
      fixture.nativeElement.querySelector('[data-testid="gm-toolbar-fold"]').click();
    });
  });

  describe('the switches of what is drawn over the pieces', () => {
    const group = () => fixture.nativeElement.querySelector('[data-testid="toolbar-over-pieces"]') as HTMLElement;
    const lit = () => [...group().querySelectorAll<HTMLElement>('button')].map((held) => held.dataset['switched']);

    beforeEach(() => {
      PeerCursor.myCursor = Object.assign(new PeerCursor('me'), { role: PeerRole.GameMaster });
      const overlay = TestBed.inject(PieceOverlayPreferenceService);
      if (!overlay.buffs()) TestBed.inject(MenuCommandService).run(menuCommandOf('buffs')!);
      fixture.detectChanges();
    });

    it('stand together in one cell, each switched by one press and lit while it is on', () => {
      expect(group().getAttribute('aria-label')).toBe('コマの表示');
      expect(lit()).toHaveLength(4);
      const buffs = group().querySelector<HTMLElement>('[data-testid="toolbar-buffs"]')!;
      expect([buffs.dataset['switched'], buffs.getAttribute('aria-pressed')]).toEqual(['on', 'true']);

      buffs.click();
      fixture.detectChanges();
      expect([buffs.dataset['switched'], buffs.getAttribute('aria-pressed')]).toEqual(['off', 'false']);
      expect(TestBed.inject(PieceOverlayPreferenceService).buffs()).toBe(false);

      buffs.click();
      expect(TestBed.inject(PieceOverlayPreferenceService).buffs()).toBe(true);
    });
  });

  it('lists the tools a full row has put away, by name, and does what each is for from there', () => {
    PeerCursor.myCursor = Object.assign(new PeerCursor('me'), { role: PeerRole.GameMaster });
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const cellOf = (testId: string) =>
      root.querySelector(`[data-testid="${testId}"]`)!.closest<HTMLElement>('[data-bar-cell]')!;
    cellOf('fab-entry-inventory').style.display = 'none';
    cellOf('toolbar-over-pieces').style.display = 'none';
    const open = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => undefined);
    const run = vi.spyOn(TestBed.inject(MenuCommandService), 'run').mockImplementation(() => undefined);

    root.querySelector<HTMLElement>('[data-testid="gm-toolbar-more"]')!.click();

    const [, actions, title] = open.mock.calls[0];
    expect(title).toBe('入りきらない道具');
    expect(actions.map((action) => action.name)).toEqual([
      'インベントリ',
      expect.stringMatching(/^[☑☐] 名前$/),
      expect.stringMatching(/^[☑☐] リソースバー$/),
      expect.stringMatching(/^[☑☐] バフ$/),
      expect.stringMatching(/^[☑☐] 吹き出し$/),
    ]);
    actions[0].action!();
    expect(run.mock.calls.map(([command]) => command.key)).toEqual(['inventory']);
    expect(
      root.querySelector('[data-testid="gm-turn"], [data-testid="gm-persona"]')!.closest('[data-bar-cell]')
    ).toBeNull();
    vi.restoreAllMocks();
  });

  it('switches the resource bars and the buffs over the pieces off and on again', async () => {
    PeerCursor.myCursor = Object.assign(new PeerCursor('me'), { role: PeerRole.GameMaster });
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

  it('carries none of the widget switches, which belong to the display settings', () => {
    PeerCursor.myCursor = Object.assign(new PeerCursor('me'), { role: PeerRole.GameMaster });
    fixture.detectChanges();
    const icons = Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('ui-icon-button i')).map((icon) =>
      icon.textContent?.trim()
    );

    for (const widget of ['apps', 'schedule', 'radio_button_checked', 'network_check', 'play_circle']) {
      expect(icons).not.toContain(widget);
    }
  });

  it('leads with the object list and the non-player bar, then the party', () => {
    PeerCursor.myCursor = Object.assign(new PeerCursor('me'), { role: PeerRole.GameMaster });
    fixture.detectChanges();
    const icons = Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('ui-icon-button i')).map((icon) =>
      icon.textContent?.trim()
    );

    expect(icons.slice(0, 3)).toEqual(['category', 'groups', 'group_work']);
  });

  it('offers no brush of its own, the painting having moved to the map editor', () => {
    PeerCursor.myCursor = Object.assign(new PeerCursor('me'), { role: PeerRole.GameMaster });
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="move-block-toggle"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="move-block-erase"]')).toBeNull();
  });

  it('opens the object list', async () => {
    press('category');

    expect(panelStub.openLazy).toHaveBeenCalledWith(
      expect.any(Function),
      expect.objectContaining({ width: 460, height: 620 })
    );
    await expect(panelStub.openLazy.mock.calls[0][0]()).resolves.toBe(GameObjectListPanelComponent);
  });

  it('opens the inventory, which it carries from the start', () => {
    const open = vi.spyOn(TestBed.inject(RoomPanelService), 'open').mockImplementation(() => {});

    press('folder_shared');

    expect(open).toHaveBeenCalledWith('inventory');
  });

  it('presses a panel’s button, or opens one more with Shift held or from the button’s menu', () => {
    const roomPanels = TestBed.inject(RoomPanelService);
    const pressed = vi.spyOn(roomPanels, 'press').mockImplementation(() => undefined);
    PeerCursor.myCursor ??= Object.assign(new PeerCursor('me'), { role: PeerRole.GameMaster });
    fixture.detectChanges();
    const buttonOf = (icon: string) =>
      Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('ui-icon-button button')).find(
        (held) => held.querySelector('i')?.textContent?.trim() === icon
      )!;
    const parties = buttonOf('group_work');

    parties.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
    expect(pressed).toHaveBeenLastCalledWith('partyList', { another: true });

    const offered: { name: string; action?: () => void }[] = [];
    vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(((
      _point: unknown,
      actions: { name: string; action?: () => void }[]
    ) => offered.push(...actions)) as never);
    vi.spyOn(TestBed.inject(PointerDeviceService), 'isAllowedToOpenContextMenu', 'get').mockReturnValue(true);
    parties.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    expect(offered.map((action) => action.name)).toEqual(['もう1枚開く（Shift＋クリック）', 'ホットバーに入れる']);

    offered.length = 0;
    buttonOf('folder_shared').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    expect(offered.map((action) => action.name)).toEqual(['ホットバーに入れる']);
  });

  it('opens and closes the non-player bar', () => {
    const bar = TestBed.inject(NpcBarService);

    expect(bar.isOpen()).toBe(false);
    press('groups');
    expect(bar.isOpen()).toBe(true);
    press('groups');
    expect(bar.isOpen()).toBe(false);
  });

  it('takes up and puts down a players point of view', () => {
    const vision = TestBed.inject(VisionService);
    const persona = component as unknown as { selectPersona: (id: string | null) => void };

    expect(vision.previewAsUserId()).toBeNull();
    persona.selectPersona('player-1');
    expect(vision.previewAsUserId()).toBe('player-1');
    expect(vision.viewer().isGameMaster).toBe(false);

    persona.selectPersona(null);
    expect(vision.previewAsUserId()).toBeNull();
  });

  describe('looking as a guest', () => {
    afterEach(() => {
      for (const cursor of TestBed.inject(ObjectStore).getObjects<PeerCursor>(PeerCursor)) cursor.destroy();
      PeerCursor.myCursor = null!;
      TestBed.inject(VisionService).previewAsUserId.set(null);
    });

    function openPersonaMenu(): void {
      PeerCursor.myCursor = Object.assign(new PeerCursor('me'), { role: PeerRole.GameMaster });
      fixture.detectChanges();
      (component as unknown as { togglePersona: () => void }).togglePersona();
      fixture.detectChanges();
    }

    function peer(userId: string, role: PeerRole): void {
      const cursor = new PeerCursor(`cursor-${userId}`);
      cursor.userId = userId;
      cursor.name = userId;
      cursor.role = role;
      cursor.initialize();
    }

    it('is offered with nobody else in the room, as offline', () => {
      openPersonaMenu();
      const guest = fixture.nativeElement.querySelector('[data-testid="persona-guest"]') as HTMLElement;

      guest.click();

      const vision = TestBed.inject(VisionService);
      expect(vision.previewAsUserId()).toBe(GUEST_PERSONA);
      expect(vision.viewer().isGameMaster).toBe(false);
    });

    it('names itself on the bar while it is on', () => {
      openPersonaMenu();
      (fixture.nativeElement.querySelector('[data-testid="persona-guest"]') as HTMLElement).click();
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.persona-dropdown')).toBeNull();
      expect(fixture.nativeElement.textContent).toContain('見学');
    });

    it('stands for every guest, so none of them is listed on their own', () => {
      peer('a-player', PeerRole.Player);
      peer('a-guest', PeerRole.Guest);
      openPersonaMenu();

      const listed = (fixture.nativeElement.querySelector('.persona-dropdown') as HTMLElement).textContent;
      expect(listed).toContain('a-player');
      expect(listed).not.toContain('a-guest');
    });
  });

  it('opens and closes that menu', () => {
    const persona = component as unknown as { togglePersona: () => void; personaOpen: () => boolean };
    expect(persona.personaOpen()).toBe(false);
    persona.togglePersona();
    expect(persona.personaOpen()).toBe(true);
  });

  describe('releaseOrphanedOwnership', () => {
    beforeEach(() => {});

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('releases what an absent owner holds, once confirmed', async () => {
      const card = Card.create('カード', 'front.png', 'back.png');
      card.owner = 'ghost-user';
      vi.spyOn(TestBed.inject(ConfirmService), 'ask').mockResolvedValue(true);

      press('key_off');
      await fixture.whenStable();

      expect(card.owner).toBe('');
    });

    it('releases nothing when the confirmation is dismissed', async () => {
      const card = Card.create('カード', 'front.png', 'back.png');
      card.owner = 'ghost-user';
      vi.spyOn(TestBed.inject(ConfirmService), 'ask').mockResolvedValue(false);

      press('key_off');
      await fixture.whenStable();

      expect(card.owner).toBe('ghost-user');
    });
  });

  describe('where the toolbar sits across a change of role', () => {
    let objectChange: ObjectChangeService;

    beforeEach(() => {
      objectChange = TestBed.inject(ObjectChangeService);
      PeerCursor.createMyCursor();
      PeerCursor.myCursor.role = PeerRole.GameMaster;
    });

    afterEach(() => {
      PeerCursor.myCursor = null!;
    });

    function bar(): HTMLElement | null {
      return fixture.nativeElement.querySelector('.npc-bar-dropzone');
    }

    function setRole(role: PeerRole): void {
      PeerCursor.myCursor.role = role;
      objectChange.notifyChanged(PeerCursor.myCursor.identifier);
    }

    it('shows itself to the game master alone, and neither to a player nor to a guest', async () => {
      const seenAs = async (role: PeerRole) => {
        setRole(role);
        fixture.detectChanges();
        await fixture.whenStable();
        return bar() !== null;
      };

      expect(await seenAs(PeerRole.GameMaster)).toBe(true);
      expect(await seenAs(PeerRole.Guest)).toBe(false);
      expect(await seenAs(PeerRole.Player)).toBe(false);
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
      fixture.detectChanges();
      await fixture.whenStable();

      expect(fixture.debugElement.query(By.directive(TableToolDirective)).nativeElement).toBe(bar());
    });

    it('stays where it was dragged through a round trip of roles', async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      const el = bar();
      expect(el).not.toBeNull();

      drag(el!, '480px', '320px');

      setRole(PeerRole.Player);
      fixture.detectChanges();
      await fixture.whenStable();
      expect(bar()).toBeNull();

      setRole(PeerRole.GameMaster);
      fixture.detectChanges();
      await fixture.whenStable();

      const restored = bar();
      expect(restored).not.toBeNull();
      expect(restored!.style.left).toBe('480px');
      expect(restored!.style.top).toBe('320px');
    });

    it('takes a finger that drifts a little over a tap as having pressed, where a mouse moved as far has moved it', async () => {
      const widgets = TestBed.inject(WidgetVisibilityService);
      const comesBackAt = async () => {
        widgets.toggleGmToolbar();
        fixture.detectChanges();
        await fixture.whenStable();
        widgets.toggleGmToolbar();
        fixture.detectChanges();
        await fixture.whenStable();
        return bar()!.style.left;
      };
      fixture.detectChanges();
      await fixture.whenStable();
      drag(bar()!, '480px', '8px');

      drag(bar()!, '488px', '8px', true, true);
      expect(await comesBackAt()).toBe('480px');

      drag(bar()!, '488px', '8px', true);
      expect(await comesBackAt()).toBe('488px');
      localStorage.removeItem('ui-widgets');
    });

    it('comes back where a drag that was given up left it', async () => {
      const widgets = TestBed.inject(WidgetVisibilityService);
      fixture.detectChanges();
      await fixture.whenStable();
      drag(bar()!, '480px', '8px', true);

      widgets.toggleGmToolbar();
      fixture.detectChanges();
      await fixture.whenStable();
      widgets.toggleGmToolbar();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(bar()!.style.left).toBe('480px');
      localStorage.removeItem('ui-widgets');
    });

    it('hides from the game master who turns it off in the widget menu, and comes back where it was', async () => {
      const widgets = TestBed.inject(WidgetVisibilityService);
      fixture.detectChanges();
      await fixture.whenStable();
      drag(bar()!, '480px');

      widgets.toggleGmToolbar();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(bar()).toBeNull();

      widgets.toggleGmToolbar();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(bar()!.style.left).toBe('480px');
      localStorage.removeItem('ui-widgets');
    });
  });

  describe('folding', () => {
    afterEach(() => localStorage.removeItem('ui-toolbars'));

    function tool(testId: string): HTMLElement | null {
      return fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
    }

    it('folds down to its title, keeping the player toolbar as it was, and opens again', () => {
      PeerCursor.myCursor = Object.assign(new PeerCursor('me'), { role: PeerRole.GameMaster });
      fixture.detectChanges();
      const tools = () => fixture.nativeElement.querySelectorAll('ui-icon-button').length;
      const open = tools();

      tool('gm-toolbar-fold')!.click();
      fixture.detectChanges();

      expect(tools()).toBe(0);
      expect(fixture.nativeElement.textContent).toContain('GMツール');
      expect(fixture.nativeElement.querySelector('npc-bar')).toBeNull();
      expect(TestBed.inject(ToolbarFoldService).isFolded('gm')).toBe(true);
      expect(TestBed.inject(ToolbarFoldService).isFolded('pl')).toBe(false);

      tool('gm-toolbar-fold')!.click();
      fixture.detectChanges();

      expect(tools()).toBe(open);
    });

    it('closes the persona list along with the bar', () => {
      PeerCursor.myCursor = Object.assign(new PeerCursor('me'), { role: PeerRole.GameMaster });
      fixture.detectChanges();
      const persona = component as unknown as { togglePersona: () => void; personaOpen: () => boolean };
      persona.togglePersona();

      tool('gm-toolbar-fold')!.click();

      expect(persona.personaOpen()).toBe(false);
    });
  });

  describe('the view everyone was put in', () => {
    let table: GameTable;

    beforeEach(() => {
      PeerCursor.myCursor = Object.assign(new PeerCursor('me'), { role: PeerRole.GameMaster });
      table = new GameTable();
      table.width = 12;
      table.height = 12;
      table.gridSize = 50;
      table.initialize();
    });

    function pieceNamed(name: string, owner = ''): GameCharacter {
      const character = GameCharacter.create(name, 1, '');
      character.location = { name: 'table', x: 100, y: 100 };
      character.owner = owner;
      return character;
    }

    function sharingButton(): HTMLButtonElement {
      return fixture.nativeElement.querySelector('[data-testid="first-person-share"]') as HTMLButtonElement;
    }

    function choices(): HTMLElement[] {
      return Array.from(fixture.nativeElement.querySelectorAll('[data-testid="first-person-share-choice"]'));
    }

    function stopEntry(): HTMLElement | null {
      return fixture.nativeElement.querySelector('[data-testid="first-person-share-stop"]');
    }

    it('lists the pieces on the table, saying which a player holds', () => {
      pieceNamed('冒険者', 'player-1');
      pieceNamed('門番');
      fixture.detectChanges();

      sharingButton().click();
      fixture.detectChanges();

      const listed = choices();
      expect(listed.map((entry) => entry.querySelector('span')?.textContent)).toEqual(['冒険者', '門番']);
      expect(listed[0].textContent).toContain('PL');
      expect(listed[1].textContent).not.toContain('PL');
    });

    it('puts everyone in the piece that was chosen', () => {
      const piece = pieceNamed('斥候', 'player-1');
      fixture.detectChanges();

      sharingButton().click();
      fixture.detectChanges();
      choices()[0].click();
      fixture.detectChanges();

      expect(table.sharedViewPiece).toBe(piece.identifier);
      expect(choices()).toHaveLength(0);
    });

    it('offers no way out while nobody has been put anywhere', () => {
      pieceNamed('門番');
      fixture.detectChanges();

      sharingButton().click();
      fixture.detectChanges();

      expect(stopEntry()).toBeNull();
    });

    it('lets everyone go from the top of the list', () => {
      const piece = pieceNamed('斥候');
      table.sharedViewPiece = piece.identifier;
      fixture.detectChanges();

      sharingButton().click();
      fixture.detectChanges();
      stopEntry()!.click();

      expect(table.sharedViewPiece).toBe('');
    });

    it('lets everyone go at a press once the piece named has left the table, as the button says', () => {
      table.sharedViewPiece = 'gone';
      fixture.detectChanges();

      expect(sharingButton().getAttribute('aria-label')).toContain('押すと解除');

      sharingButton().click();
      fixture.detectChanges();

      expect(table.sharedViewPiece).toBe('');
      expect(stopEntry()).toBeNull();
    });
  });
});
