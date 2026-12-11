import { WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { RoomFilesService } from '@axe/application/file/room-files.service';
import { HotbarFillService } from '@axe/application/hotbar/hotbar-fill.service';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { ButtonGuideService } from '@axe/application/ui/button-guide.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { FeatureGuideService } from '@axe/application/ui/feature-guide.service';
import { MenuLayoutService } from '@axe/application/ui/menu-layout.service';
import { MenuStateService } from '@axe/application/ui/menu-state.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { PlaceSpotlightService } from '@axe/application/ui/place-spotlight.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { MENU_SURFACES, menuCommandOf } from '@axe/domain/ui/menu-command';
import { parseMenuLayout } from '@axe/domain/ui/menu-layout';
import { ButtonGuideEventHandlerService } from '@axe/features/button-guide/button-guide-event-handler.service';
import { FabDrawerComponent } from '@axe/features/menu/fab-drawer/fab-drawer.component';
import { MenuCommandService } from '@axe/features/menu/menu-command.service';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { dockStandIns } from '@axe/testing/docked-stand-ins';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { TOOL_LIST_ATTRIBUTE } from '@axe/ui/directives/hang-to-room.directive';
import { TableToolDirective } from '@axe/ui/directives/table-tool.directive';
import { ToolDockDirective } from '@axe/ui/directives/tool-dock.directive';
import { TABLE_ANCHOR_ATTRIBUTE } from '@axe/ui/tool-spread-marks';
import type { MockInstance } from 'vitest';

describe('FabDrawerComponent', () => {
  // The menu stands the way the seat last left it. These are about the narrow column of marks, out
  // as it always used to start; the sheet that names everything has its own block below.
  beforeEach(() => {
    localStorage.setItem(STORAGE_KEYS.menuState, JSON.stringify({ open: true, narrow: true, pinned: false }));
    localStorage.removeItem(STORAGE_KEYS.menuRecent);
  });

  // A drawer brings the room's own objects into being as it is drawn, which the next spec file in
  // this worker would otherwise inherit.
  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    PeerCursor.myCursor = null!;
    localStorage.removeItem(STORAGE_KEYS.menuState);
    localStorage.removeItem(STORAGE_KEYS.menuRecent);
  });

  describe('the way back into the menus', () => {
    let fixture: ComponentFixture<FabDrawerComponent>;

    /** Empties every menu, which is what somebody arranging one can do to themselves. */
    function emptyEveryMenu(): void {
      const layouts = TestBed.inject(MenuLayoutService);
      for (const surface of MENU_SURFACES) layouts.save(surface, { nodes: [] });
    }

    beforeEach(async () => {
      await TestBed.configureTestingModule({
        imports: [FabDrawerComponent],
        providers: [...TEST_PROVIDERS],
      }).compileComponents();
      PeerCursor.createMyCursor().role = PeerRole.GameMaster;
      // A menu may not open where the pointer has moved since it was pressed, which is false
      // until something presses. Nothing here presses, so it is said outright.
      vi.spyOn(TestBed.inject(PointerDeviceService), 'isAllowedToOpenContextMenu', 'get').mockReturnValue(true);
      fixture = TestBed.createComponent(FabDrawerComponent);
      fixture.detectChanges();
    });

    afterEach(() => {
      for (const surface of MENU_SURFACES) TestBed.inject(MenuLayoutService).reset(surface);
      vi.restoreAllMocks();
    });

    it('is on the drawer button, which is no part of any arrangement', () => {
      emptyEveryMenu();
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('[data-testid="fab-toggle"]')).toBeTruthy();
      expect(fixture.nativeElement.querySelectorAll('[data-testid^="fab-entry-"]').length).toBe(0);
    });

    it('offers the editor and a way to put every menu back, with nothing left on any of them', async () => {
      emptyEveryMenu();
      fixture.detectChanges();
      const offered: string[] = [];
      vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(((
        _point: unknown,
        actions: { name: string }[]
      ) => {
        offered.push(...actions.map((action) => action.name));
      }) as never);

      const button: HTMLElement = fixture.nativeElement.querySelector('[data-testid="fab-toggle"]');
      button.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));

      await vi.waitFor(() => expect(offered).not.toEqual([]));
      expect(offered).toEqual([
        'メニューの編集',
        'すべてのメニューを初期配置に戻す',
        '機能ガイド',
        'ボタンの名前をすべて表示（? キー）',
        '広げる（名前つきのメニュー）',
      ]);
    });

    it('opens the guide to the features from there, whatever the arrangement says', async () => {
      emptyEveryMenu();
      fixture.detectChanges();
      const opened: string[] = [];
      vi.spyOn(TestBed.inject(RoomPanelService), 'open').mockImplementation(((name: string) => {
        opened.push(name);
      }) as never);
      vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(((
        _point: unknown,
        actions: { name: string; action?: () => void }[]
      ) => {
        actions.find((action) => action.name === '機能ガイド')?.action?.();
      }) as never);

      const button: HTMLElement = fixture.nativeElement.querySelector('[data-testid="fab-toggle"]');
      button.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));

      await vi.waitFor(() => expect(opened).toEqual(['featureGuide']));
    });

    it('opens the editor from there, whatever the arrangement says', async () => {
      emptyEveryMenu();
      fixture.detectChanges();
      const opened: string[] = [];
      vi.spyOn(TestBed.inject(RoomPanelService), 'open').mockImplementation(((name: string) => {
        opened.push(name);
      }) as never);
      vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(((
        _point: unknown,
        actions: { action?: () => void }[]
      ) => {
        actions[0].action?.();
      }) as never);

      const button: HTMLElement = fixture.nativeElement.querySelector('[data-testid="fab-toggle"]');
      button.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));

      await vi.waitFor(() => expect(opened).toEqual(['menuEditor']));
    });

    describe('an entry of the drawer, right-clicked', () => {
      let offered: { name: string; action?: () => void }[];
      let fill: MockInstance<HotbarFillService['fill']>;

      beforeEach(() => {
        offered = [];
        vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(((
          _point: unknown,
          actions: { name: string; action?: () => void }[]
        ) => {
          offered.push(...actions);
        }) as never);
        fill = vi.spyOn(TestBed.inject(HotbarFillService), 'fill').mockReturnValue(null);
      });

      function rightClick(testId: string): void {
        const target: HTMLElement = fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
        target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
      }

      const menuSlot = (command: string) =>
        expect.objectContaining({ kind: 'menu', value: '', payload: { kind: 'menu', command } });

      it('offers to put an entry standing in the drawer itself on the hotbar', () => {
        rightClick('fab-entry-chat');

        expect(offered.map((action) => action.name)).toEqual(['ホットバーに入れる']);
        offered[0].action?.();
        expect(fill).toHaveBeenCalledWith(menuSlot('chat'));
      });

      it('offers one more of a panel that may stand several at a time, beside the one standing', () => {
        const press = vi.spyOn(TestBed.inject(RoomPanelService), 'press').mockImplementation(() => undefined);
        (fixture.nativeElement.querySelector('[data-testid="fab-entry-display"]') as HTMLElement).click();
        fixture.detectChanges();
        rightClick('seat-skin');

        offered[0].action?.();

        expect(press).toHaveBeenCalledWith('skin', { another: true });
      });

      it('offers the same for an entry inside a small menu', () => {
        (fixture.nativeElement.querySelector('[data-testid="fab-entry-display"]') as HTMLElement).click();
        fixture.detectChanges();

        rightClick('seat-skin');

        expect(offered.map((action) => action.name)).toEqual(['もう1枚開く（Shift＋クリック）', 'ホットバーに入れる']);
        offered[1].action?.();
        expect(fill).toHaveBeenCalledWith(menuSlot('skin'));
      });

      it('offers nothing for a small menu itself', () => {
        rightClick('fab-entry-display');

        expect(offered).toEqual([]);
      });
    });

    it('puts every menu back from there, once it is confirmed', async () => {
      emptyEveryMenu();
      fixture.detectChanges();
      const layouts = TestBed.inject(MenuLayoutService);
      expect(layouts.isArranged('fab')).toBe(true);
      vi.spyOn(TestBed.inject(ConfirmService), 'ask').mockResolvedValue(true);
      vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(((
        _point: unknown,
        actions: { action?: () => void }[]
      ) => {
        actions[1].action?.();
      }) as never);

      const button: HTMLElement = fixture.nativeElement.querySelector('[data-testid="fab-toggle"]');
      button.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
      await fixture.whenStable();

      for (const surface of MENU_SURFACES) expect(layouts.isArranged(surface)).toBe(false);
    });
  });

  describe('a small menu of the drawer', () => {
    let fixture: ComponentFixture<FabDrawerComponent>;

    beforeEach(async () => {
      await TestBed.configureTestingModule({
        imports: [FabDrawerComponent],
        providers: [...TEST_PROVIDERS],
      }).compileComponents();
      PeerCursor.createMyCursor().role = PeerRole.Player;
      fixture = TestBed.createComponent(FabDrawerComponent);
      fixture.detectChanges();
    });

    afterEach(() => vi.restoreAllMocks());

    function press(testId: string): void {
      (fixture.nativeElement.querySelector(`[data-testid="${testId}"]`) as HTMLElement).click();
      fixture.detectChanges();
    }

    const display = () => fixture.nativeElement.querySelector('[data-testid="fab-submenu-display"]');

    it('stays open while a setting of this seat is pressed in turn through its choices', () => {
      press('fab-entry-display');
      for (let turn = 0; turn < 3; turn++) {
        press('seat-theme');
        expect(display()).toBeTruthy();
      }
    });

    it('lays a small menu too tall for the window out in columns, and moves it in as far as it runs off the window', async () => {
      const drawnTop = -100;
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        const wrapper = display()?.closest(`[${TOOL_LIST_ATTRIBUTE}]`);
        if (this === wrapper) return { top: drawnTop, height: window.innerHeight + 100, left: 0, width: 50 } as DOMRect;
        const buttons = [...(wrapper?.querySelectorAll('ui-fab-submenu-button > button') ?? [])];
        return { top: drawnTop + buttons.indexOf(this) * 34, height: 32, left: 0, width: 32 } as DOMRect;
      });

      press('fab-entry-display');
      await fixture.whenStable();

      const rows = Number(display().getAttribute('data-rows'));
      expect(rows).toBeGreaterThan(0);
      expect(rows).toBeLessThan(display().querySelectorAll('[data-label]').length);
      expect(display().closest(`[${TOOL_LIST_ATTRIBUTE}]`).style.top).toBe(`${8 - drawnTop}px`);
    });

    it('closes behind a panel opened from it', () => {
      const open = vi.spyOn(TestBed.inject(RoomPanelService), 'open').mockImplementation(() => {});
      press('fab-entry-display');

      press('seat-skin');

      expect(open).toHaveBeenCalledWith('skin');
      expect(display()).toBeNull();
    });

    it('gathers a player’s six kinds of media in a small menu of its own, saying it is open and marking it as a list the menu has out', () => {
      const root = fixture.nativeElement as HTMLElement;
      expect(root.querySelector('[data-testid="fab-entry-jukebox"]')).toBeNull();

      press('fab-entry-media');

      const media = root.querySelector('[data-testid="fab-submenu-media"]')!;
      expect([...media.querySelectorAll('[data-label]')].map((entry) => entry.getAttribute('data-testid'))).toEqual([
        'fab-entry-images',
        'fab-entry-models',
        'fab-entry-jukebox',
        'fab-entry-cutIn',
        'fab-entry-effectLibrary',
        'fab-entry-battleCutIn',
      ]);
      expect(root.querySelector('[data-testid="fab-entry-media"]')!.getAttribute('aria-expanded')).toBe('true');
      expect(media.closest(`[${TOOL_LIST_ATTRIBUTE}]`)).not.toBeNull();
    });

    it('marks the entries of a small menu by what pressing each leaves standing, and lights none of them for it', () => {
      vi.spyOn(TestBed.inject(RoomPanelService), 'isStanding').mockImplementation((name) => name === 'skin');
      press('fab-entry-display');
      const entry = (testId: string) => display().querySelector(`[data-testid="${testId}"]`) as HTMLElement;
      const mark = (testId: string) =>
        entry(testId).querySelector('[data-command-mark]')?.getAttribute('data-command-mark');

      expect(mark('seat-skin')).toBe('open');
      expect(mark('fab-panel-layouts')).toBeUndefined();
      expect(mark('seat-dense-layout')).toMatch(/^(on|off)$/);
      expect(mark('seat-theme')).toBeUndefined();
      expect(entry('seat-dense-layout').classList.contains('bg-ui-accent-bg')).toBe(false);
    });

    it('names the theme a seat is on, with its mark, in this screen’s settings', () => {
      press('fab-entry-display');

      const theme = display().querySelector('[data-testid="seat-theme"]') as HTMLElement;
      expect(theme.getAttribute('data-label')).toBe('テーマ: 自動');
      expect(theme.querySelector('i.material-icons')!.textContent!.trim()).toBe('brightness_auto');
    });

    it('swaps one small menu for another pressed with it open, and shuts it on a second press', () => {
      const root = fixture.nativeElement as HTMLElement;
      const widgets = () => root.querySelector('[data-testid="fab-submenu-widgets"]');
      const expanded = (testId: string) =>
        root.querySelector(`[data-testid="${testId}"]`)!.getAttribute('aria-expanded');
      press('fab-entry-display');

      press('fab-entry-widgets');

      expect(display()).toBeNull();
      expect(widgets()).toBeTruthy();
      expect(expanded('fab-entry-widgets')).toBe('true');
      expect(expanded('fab-entry-display')).toBe('false');

      press('fab-entry-widgets');
      expect(widgets()).toBeNull();
    });
  });

  describe('the drawer opened and shut from its button', () => {
    let fixture: ComponentFixture<FabDrawerComponent>;

    beforeEach(async () => {
      await TestBed.configureTestingModule({
        imports: [FabDrawerComponent],
        providers: [...TEST_PROVIDERS],
      }).compileComponents();
      PeerCursor.createMyCursor().role = PeerRole.Player;
      fixture = TestBed.createComponent(FabDrawerComponent);
      fixture.detectChanges();
    });

    afterEach(() => vi.restoreAllMocks());

    it('marks an entry of the column by what pressing it leaves standing, a small menu by nothing', () => {
      vi.spyOn(TestBed.inject(RoomPanelService), 'isStanding').mockImplementation((name) => name === 'featureGuide');
      fixture.componentInstance.fabOpen.set(true);
      fixture.detectChanges();
      const nav = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="fab-menu"] nav')!;
      const mark = (testId: string) =>
        nav.querySelector(`[data-testid="${testId}"] [data-command-mark]`)?.getAttribute('data-command-mark');

      expect(mark('fab-feature-guide')).toBe('open');
      expect(mark('fab-entry-media')).toBeUndefined();
    });

    it('leaves its entries where they are, out of the pointer’s way, while it is shut, and says which it is', () => {
      const root = fixture.nativeElement as HTMLElement;
      const toggle = root.querySelector('[data-testid="fab-toggle"]') as HTMLButtonElement;
      const drawer = root.querySelector('[data-testid="fab-menu"]')!;
      const nav = drawer.querySelector('nav')!;
      fixture.componentInstance.fabOpen.set(true);
      fixture.detectChanges();
      expect(drawer.classList).toContain('open');
      expect(toggle.getAttribute('aria-expanded')).toBe('true');
      expect(toggle.getAttribute('aria-label')).toBe('メニューを閉じる');

      toggle.click();
      fixture.detectChanges();

      expect(drawer.classList).not.toContain('open');
      expect(nav.classList).toContain('pointer-events-none');
      expect(nav.classList).toContain('group-[.open]:pointer-events-auto');
      expect(nav.querySelector('[data-testid="fab-entry-media"]')).toBeTruthy();
      expect(toggle.getAttribute('aria-expanded')).toBe('false');
      expect(toggle.getAttribute('aria-label')).toBe('メニューを開く');
    });

    it('stands at the edge of the screen while it is left out, lasting through the choices made in it as its button always does', () => {
      const drawer = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="fab-menu"]')!;
      const nav = drawer.querySelector('nav')!;
      fixture.componentInstance.fabOpen.set(true);
      fixture.detectChanges();
      expect(nav.getAttribute('data-screen-edge')).toBe('');
      expect(drawer.getAttribute('data-screen-edge')).toBe('');

      fixture.componentInstance.fabOpen.set(false);
      fixture.detectChanges();

      expect(nav.hasAttribute('data-screen-edge')).toBe(false);
      expect(drawer.hasAttribute('data-screen-edge')).toBe(true);
    });

    it('stands at the edge of the screen only in passing while it is out for the guide to the buttons alone', () => {
      const nav = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="fab-menu"] nav')!;
      fixture.componentInstance.fabOpen.set(false);
      TestBed.inject(ButtonGuideService).show();
      fixture.detectChanges();

      expect(nav.getAttribute('data-screen-edge')).toBe('passing');
    });
  });

  describe('the drawer floating over a band docked below it', () => {
    let fixture: ComponentFixture<FabDrawerComponent>;
    let root: HTMLElement;

    const list = () => root.querySelector<HTMLElement>('[data-testid="fab-menu"] nav ul')!;

    /** Lets what a change asks the drawer to read again be read, and drawn. */
    async function settle(): Promise<void> {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    }

    /** Draws the drawer out on a screen of 1280 by 800, its items each a square of 44px, its button at the top left. */
    beforeEach(async () => {
      vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1280);
      vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800);
      vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(44);
      await TestBed.configureTestingModule({
        imports: [FabDrawerComponent],
        providers: [...TEST_PROVIDERS],
      }).compileComponents();
      PeerCursor.createMyCursor().role = PeerRole.GameMaster;
      fixture = TestBed.createComponent(FabDrawerComponent);
      root = fixture.nativeElement as HTMLElement;
      fixture.detectChanges();
      root.querySelector<HTMLElement>('[data-testid="fab-menu"]')!.getBoundingClientRect = () =>
        ({ top: 12, left: 12, width: 56, height: 48 }) as DOMRect;
      window.dispatchEvent(new Event('resize'));
      await settle();
    });

    afterEach(() => {
      dockStandIns({});
      vi.restoreAllMocks();
    });

    it('lays its items out in two columns where the band leaves too little room for one, and in one once the band goes', async () => {
      expect(list().classList).not.toContain('[column-count:2]');

      dockStandIns({ bottom: 400 });
      await settle();

      expect(list().classList).toContain('[column-count:2]');
      expect(root.querySelector('[data-testid="fab-menu"] nav')!.classList).toContain('w-28!');

      dockStandIns({});
      await settle();

      expect(list().classList).not.toContain('[column-count:2]');
    });

    it('keeps to one column while every name is written out, its items drawn lower instead', async () => {
      dockStandIns({ bottom: 400 });
      TestBed.inject(ButtonGuideService).show();
      await settle();

      expect(list().classList).not.toContain('[column-count:2]');
      expect(list().querySelector('li')!.classList).toContain('h-7!');
      TestBed.inject(ButtonGuideService).hide();
    });
  });

  describe('the drawer docked at an edge of the screen', () => {
    let fixture: ComponentFixture<FabDrawerComponent>;
    let root: HTMLElement;

    const drawer = () => root.querySelector<HTMLElement>('[data-testid="fab-menu"]')!;
    const nav = () => drawer().querySelector('nav')!;
    const toggle = () => root.querySelector<HTMLButtonElement>('[data-testid="fab-toggle"]')!;

    beforeEach(async () => {
      localStorage.setItem(STORAGE_KEYS.menuState, JSON.stringify({ open: false, narrow: false, pinned: false }));
      await TestBed.configureTestingModule({
        imports: [FabDrawerComponent],
        providers: [...TEST_PROVIDERS],
      }).compileComponents();
      PeerCursor.createMyCursor().role = PeerRole.Player;
      fixture = TestBed.createComponent(FabDrawerComponent);
      root = fixture.nativeElement as HTMLElement;
      fixture.detectChanges();
      await fixture.whenStable();
    });

    afterEach(() => vi.restoreAllMocks());

    /** Stands the drawer docked at a side, as docking it there does. */
    async function dockAt(side: 'left' | 'right' | 'top' | 'bottom'): Promise<void> {
      const toolDock = fixture.debugElement.query(By.directive(ToolDockDirective)).injector.get(ToolDockDirective);
      toolDock.docking.set({ spot: { side, order: 0 }, before: { left: 40, top: 40, width: 56, height: 56 } });
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    }

    it('stands out as the column of marks down a column, under its button, whichever way the seat has it', async () => {
      await dockAt('left');

      expect(drawer().classList).toContain('open');
      expect(drawer().classList).toContain('flex-col-reverse');
      expect(nav().classList).toContain('static!');
      expect(nav().classList).not.toContain('invisible');
      expect(root.querySelector('[data-testid="menu-sheet"]')).toBeNull();
    });

    it('stays out when its button is pressed, which opens what a right click on it offers, the way off its edge among it', async () => {
      const offered: string[] = [];
      vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(((
        _point: unknown,
        actions: { name: string }[]
      ) => {
        offered.push(...actions.map((action) => action.name));
      }) as never);
      await dockAt('right');
      toggle().click();
      fixture.detectChanges();

      expect(drawer().classList).toContain('open');
      expect(toggle().getAttribute('aria-expanded')).toBe('true');
      expect(toggle().getAttribute('aria-label')).toBe('メニュー（押すか右クリックで編集・ドッキング解除）');
      expect(offered).toContain('メニューの編集');
      expect(offered.at(-1)).toBe('ドッキング解除');
      expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.menuState)!)).toMatchObject({ open: false });
    });

    it('stands its button at the head of the list as a row down a column and a handle across a band, named', async () => {
      await dockAt('left');

      expect(drawer().classList).not.toContain('border-ui-border-panel');
      expect(nav().classList).toContain('border-0!');
      expect(nav().classList).toContain('bg-transparent!');
      expect(toggle().classList).toContain('w-full!');
      expect(toggle().querySelector('[data-testid="fab-docked-head-name"]')?.textContent?.trim()).toBe('メニュー');

      await dockAt('bottom');

      expect(toggle().classList).toContain('flex-col!');
      expect(toggle().classList).toContain('border-r!');
      expect(toggle().querySelector('[data-testid="fab-docked-head-name"]')?.textContent?.trim()).toBe('メニュー');
    });

    it('lays its items out across a band, each mark with its name written under it', async () => {
      await dockAt('top');
      const items = [...nav().querySelectorAll<HTMLElement>('li[data-fab-node]')];

      expect(drawer().classList).toContain('flex-row-reverse');
      expect(nav().querySelector('ul')!.classList).toContain('flex');
      expect(items.length).toBeGreaterThan(0);
      for (const item of items) {
        expect(item.classList).toContain('flex-col');
        expect(item.classList).toContain('after:hidden');
        expect(item.querySelector('[data-testid="fab-docked-name"]')?.textContent?.trim()).toBe(
          item.getAttribute('aria-label')
        );
      }
    });

    it('lays its items out down a column as rows of a mark and its name, as wide as the column', async () => {
      await dockAt('right');
      const items = [...nav().querySelectorAll<HTMLElement>('li[data-fab-node]')];

      expect(drawer().classList).toContain('items-stretch');
      expect(nav().classList).toContain('w-full!');
      expect(items.length).toBeGreaterThan(0);
      for (const item of items) {
        expect(item.classList).toContain('w-full!');
        expect(item.classList).toContain('justify-start!');
        expect(item.classList).toContain('after:hidden');
        expect(item.querySelector('[data-testid="fab-docked-name"]')?.textContent?.trim()).toBe(
          item.getAttribute('aria-label')
        );
      }
    });

    it('writes no names beside its marks while it floats, which show as the pointer rests on them', async () => {
      await dockAt('left');
      fixture.debugElement.query(By.directive(ToolDockDirective)).injector.get(ToolDockDirective).docking.set(null);
      fixture.detectChanges();
      await fixture.whenStable();

      expect(nav().querySelector('[data-testid="fab-docked-name"]')).toBeNull();
      expect(toggle().querySelector('[data-testid="fab-docked-head-name"]')).toBeNull();
      expect(drawer().classList).not.toContain('border-ui-border-panel');
      expect(toggle().classList).toContain('rounded-full');
      expect(toggle().classList).not.toContain('w-full!');
      expect(nav().querySelector('li[data-fab-node]')!.classList).not.toContain('after:hidden');
    });

    it('offers the way off its edge from its button, among what the button offers', async () => {
      vi.spyOn(TestBed.inject(PointerDeviceService), 'isAllowedToOpenContextMenu', 'get').mockReturnValue(true);
      const offered: string[] = [];
      vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(((
        _point: unknown,
        actions: { name: string }[]
      ) => {
        offered.push(...actions.map((action) => action.name));
      }) as never);
      await dockAt('left');

      toggle().dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));

      expect(offered.at(-1)).toBe('ドッキング解除');
    });

    it('goes back to the way the seat has it once it floats again', async () => {
      await dockAt('bottom');
      fixture.debugElement.query(By.directive(ToolDockDirective)).injector.get(ToolDockDirective).docking.set(null);
      fixture.detectChanges();
      await fixture.whenStable();

      expect(drawer().classList).not.toContain('open');
      expect(nav().classList).not.toContain('static!');
      expect(toggle().getAttribute('aria-label')).toBe('メニューを開く');
    });
  });

  describe('the drawer asked where one of its entries is', () => {
    let fixture: ComponentFixture<FabDrawerComponent>;
    let spotlight: PlaceSpotlightService;
    let root: HTMLElement;

    beforeEach(async () => {
      await TestBed.configureTestingModule({
        imports: [FabDrawerComponent],
        providers: [...TEST_PROVIDERS],
      }).compileComponents();
      PeerCursor.createMyCursor().role = PeerRole.Player;
      spotlight = TestBed.inject(PlaceSpotlightService);
      fixture = TestBed.createComponent(FabDrawerComponent);
      root = fixture.nativeElement as HTMLElement;
      fixture.componentInstance.fabOpen.set(false);
      fixture.detectChanges();
    });

    afterEach(() => {
      spotlight.clear();
      vi.restoreAllMocks();
    });

    it('opens, with the small menu the entry is in open beside it, and marks the entry for the light', () => {
      spotlight.show({ surface: 'fab', item: 'jukebox', group: 'media' });
      fixture.detectChanges();

      expect(root.querySelector('[data-testid="fab-menu"]')!.classList).toContain('open');
      const lit = root.querySelector('[data-spot="fab:jukebox"]');
      expect(lit?.closest('[data-testid="fab-submenu-media"]')).toBeTruthy();
      expect(lit?.getAttribute('data-spot-side')).toBe('beside');
    });

    it('opens with no small menu for an entry that stands in the drawer itself', () => {
      fixture.componentInstance.fabOpen.set(true);
      fixture.detectChanges();
      (root.querySelector('[data-testid="fab-entry-media"]') as HTMLElement).click();
      fixture.detectChanges();
      expect(root.querySelector('[data-testid="fab-submenu-media"]')).toBeTruthy();

      spotlight.show({ surface: 'fab', item: 'peerMenu', group: null });
      fixture.detectChanges();

      expect(root.querySelector('[data-testid="fab-submenu-media"]')).toBeNull();
      expect(root.querySelector('[data-spot="fab:peerMenu"]')).toBeTruthy();
    });

    it('puts the names written out for every button away first, as they hide the small menus', () => {
      const guide = TestBed.inject(ButtonGuideService);
      guide.show();
      fixture.detectChanges();

      spotlight.show({ surface: 'fab', item: 'jukebox', group: 'media' });
      fixture.detectChanges();

      expect(guide.shown()).toBe(false);
      expect(root.querySelector('[data-spot="fab:jukebox"]')).toBeTruthy();
    });

    it('stays as it is for a place on another part of the screen', () => {
      spotlight.show({ surface: 'plToolbar', item: 'ruler', group: null });
      fixture.detectChanges();

      expect(root.querySelector('[data-testid="fab-menu"]')!.classList).not.toContain('open');
    });

    it('marks its own button, lit in place of an entry it does not hold', () => {
      expect(root.querySelector('[data-testid="fab-toggle"]')!.getAttribute('data-spot')).toBe('fab');
    });
  });

  describe('the menu as the sheet that names everything', () => {
    let fixture: ComponentFixture<FabDrawerComponent>;
    let root: HTMLElement;
    let commands: MenuCommandService;

    const sheet = () => root.querySelector<HTMLElement>('[data-testid="menu-sheet"]');
    const within = (testId: string) => sheet()?.querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`) ?? null;
    const toggle = () => root.querySelector<HTMLButtonElement>('[data-testid="fab-toggle"]')!;

    /** Draws the drawer as a seat left it, having `before` set up what it reads first. */
    async function drawn(standing: object | null, role = PeerRole.Player, before = () => {}): Promise<void> {
      if (standing) localStorage.setItem(STORAGE_KEYS.menuState, JSON.stringify(standing));
      else localStorage.removeItem(STORAGE_KEYS.menuState);
      await TestBed.configureTestingModule({
        imports: [FabDrawerComponent],
        providers: [...TEST_PROVIDERS],
      }).compileComponents();
      PeerCursor.createMyCursor().role = role;
      commands = TestBed.inject(MenuCommandService);
      before();
      fixture = TestBed.createComponent(FabDrawerComponent);
      root = fixture.nativeElement as HTMLElement;
      await settle();
    }

    /** Lets the sheet, which is fetched the first time it is wanted, arrive and draw. */
    async function settle(): Promise<void> {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    }

    afterEach(() => vi.restoreAllMocks());

    it('stands out as the sheet pinned beside the button in a browser that has kept nothing, and is put away from the button', async () => {
      await drawn(null);
      expect(toggle().getAttribute('aria-expanded')).toBe('true');
      expect(sheet()).not.toBeNull();
      expect(root.querySelector('nav')!.classList).toContain('invisible');
      expect(sheet()!.closest('menu-sheet')!.hasAttribute(TABLE_ANCHOR_ATTRIBUTE)).toBe(true);

      toggle().click();
      await settle();

      expect(sheet()).toBeNull();
      expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.menuState)!)).toMatchObject({ open: false });
    });

    it('starts out the way it was left', async () => {
      await drawn({ open: true, narrow: false, pinned: false });

      expect(sheet()).not.toBeNull();
    });

    it('lists the menu this seat has arranged by name, an entry pressed in one press as in the column', async () => {
      await drawn({ open: true, narrow: false, pinned: false });
      const run = vi.spyOn(commands, 'run').mockReturnValue('done');

      expect(within('fab-entry-media')?.textContent).toContain('メディア');
      const entry = sheet()!.querySelector<HTMLButtonElement>('[data-spot="fab:peerMenu"]')!;
      expect(entry.textContent).toContain('接続');
      entry.click();
      await settle();

      expect(run.mock.calls[0][0].key).toBe('peerMenu');
      expect(sheet()).toBeNull();
    });

    it('marks an entry by what pressing it leaves standing at its mark, the row lit for none of it', async () => {
      await drawn({ open: true, narrow: false, pinned: false }, PeerRole.Player, () =>
        vi.spyOn(TestBed.inject(RoomPanelService), 'isStanding').mockImplementation((name) => name === 'peerMenu')
      );

      const entry = sheet()!.querySelector<HTMLButtonElement>('[data-spot="fab:peerMenu"]')!;
      const mark = entry.querySelector('[data-command-mark]')!;
      expect(mark.getAttribute('data-command-mark')).toBe('open');
      const box = mark.closest('.isolate')!;
      expect(box).not.toBe(entry);
      expect(box.querySelector('i')).not.toBeNull();
      expect(entry.classList.contains('bg-ui-accent-bg')).toBe(false);
    });

    it('opens a small menu out in place, one at a time, and runs what is in it', async () => {
      await drawn({ open: true, narrow: false, pinned: false });
      const run = vi.spyOn(commands, 'run').mockReturnValue('done');

      within('fab-entry-media')!.click();
      await settle();
      expect(within('fab-submenu-media')).not.toBeNull();
      expect(within('fab-entry-media')!.getAttribute('aria-expanded')).toBe('true');

      within('fab-entry-display')!.click();
      await settle();
      expect(within('fab-submenu-media')).toBeNull();
      expect(within('fab-submenu-display')).not.toBeNull();

      within('fab-entry-media')!.click();
      await settle();
      sheet()!.querySelector<HTMLButtonElement>('[data-spot="fab:jukebox"]')!.click();

      expect(run.mock.calls.at(-1)![0].key).toBe('jukebox');
    });

    it('stays out after a press while it is set to, and after a switch pressed through its choices', async () => {
      await drawn({ open: true, narrow: false, pinned: false });
      vi.spyOn(commands, 'run').mockReturnValue('done');

      within('fab-entry-display')!.click();
      await settle();
      sheet()!.querySelector<HTMLButtonElement>('[data-spot="fab:theme"]')!.click();
      await settle();
      expect(sheet()).not.toBeNull();

      within('menu-sheet-pin')!.click();
      await settle();
      expect(within('menu-sheet-pin')!.getAttribute('aria-pressed')).toBe('true');
      sheet()!.querySelector<HTMLButtonElement>('[data-spot="fab:peerMenu"]')!.click();
      await settle();

      expect(sheet()).not.toBeNull();
      expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.menuState)!)).toMatchObject({ pinned: true });
    });

    it('lists what was used last at its top, from wherever it was run, and runs it again', async () => {
      await drawn({ open: true, narrow: false, pinned: true });
      vi.spyOn(TestBed.inject(RoomPanelService), 'open').mockImplementation(() => undefined as never);
      expect(within('menu-sheet-recent')).toBeNull();

      commands.run(menuCommandOf('jukebox')!);
      commands.run(menuCommandOf('inventory')!);
      commands.run(menuCommandOf('theme')!);
      await settle();

      const listed = [...sheet()!.querySelectorAll('[data-testid^="menu-sheet-recent-"]')].map((held) =>
        (held as HTMLElement).dataset['testid']!.replace('menu-sheet-recent-', '')
      );
      expect(listed).toEqual(['inventory', 'jukebox']);
    });

    it('leaves out of what was used last what this seat is not offered', async () => {
      localStorage.setItem(STORAGE_KEYS.menuRecent, JSON.stringify(['mapEditor', 'jukebox', 'gone']));
      await drawn({ open: true, narrow: false, pinned: false });

      const listed = [...sheet()!.querySelectorAll('[data-testid^="menu-sheet-recent-"]')].map((held) =>
        (held as HTMLElement).dataset['testid']!.replace('menu-sheet-recent-', '')
      );
      expect(listed).toEqual(['jukebox']);
    });

    it('brings out the search for a feature, and opens the guide narrowed to a scene', async () => {
      await drawn({ open: true, narrow: false, pinned: true });
      const guide = TestBed.inject(FeatureGuideService);
      const open = vi.spyOn(TestBed.inject(RoomPanelService), 'open').mockImplementation(() => undefined as never);

      within('menu-sheet-search')!.click();
      expect(guide.searching()).toBe(true);
      guide.closeSearch();

      within('menu-sheet-section-chat')!.click();

      expect(guide.section()?.id).toBe('chat');
      expect(open).toHaveBeenCalledWith('featureGuide');
    });

    it('leaves the focus to go back to the page when the search takes the sheet away, so the table’s keys still answer', async () => {
      await drawn({ open: true, narrow: false, pinned: false });
      const guide = TestBed.inject(FeatureGuideService);
      within('menu-sheet-search')!.focus();

      within('menu-sheet-search')!.click();
      await settle();

      expect(guide.searching()).toBe(true);
      expect(sheet()).toBeNull();
      expect(document.activeElement).not.toBe(toggle());
      expect(root.contains(document.activeElement)).toBe(false);
      guide.closeSearch();
    });

    it('reads where the button stands again when a drag of it is given up', async () => {
      await drawn({ open: true, narrow: false, pinned: true });
      const menu = fixture.debugElement.query(By.css('[data-testid="fab-menu"]'));
      (menu.nativeElement as HTMLElement).getBoundingClientRect = () =>
        ({ top: 240, left: 16, width: 56, height: 48 }) as DOMRect;

      menu.triggerEventHandler('draggable.cancelled');
      await settle();

      expect(sheet()!.style.maxHeight).toBe(`${window.innerHeight - 240 - 12}px`);
    });

    it('reads where the button stands after a change of the window has pushed it back in', async () => {
      await drawn({ open: true, narrow: false, pinned: true });
      const menu = root.querySelector<HTMLElement>('[data-testid="fab-menu"]')!;
      menu.getBoundingClientRect = () => ({ top: 20, left: 16, width: 56, height: 48 }) as DOMRect;
      window.dispatchEvent(new Event('resize'));
      await settle();

      menu.getBoundingClientRect = () => ({ top: 900, left: 16, width: 56, height: 48 }) as DOMRect;
      window.dispatchEvent(new Event('resize'));
      menu.getBoundingClientRect = () => ({ top: 200, left: 16, width: 56, height: 48 }) as DOMRect;
      await settle();

      expect(sheet()!.style.maxHeight).toBe(`${window.innerHeight - 200 - 12}px`);
    });

    it('is no taller than the window has room for on the side of the button it hangs on', async () => {
      await drawn({ open: true, narrow: false, pinned: false });
      const menu = root.querySelector<HTMLElement>('[data-testid="fab-menu"]')!;
      const standsAt = (top: number) => {
        menu.getBoundingClientRect = () => ({ top, left: 16, width: 56, height: 48 }) as DOMRect;
        window.dispatchEvent(new Event('resize'));
      };

      standsAt(300);
      await settle();
      expect(sheet()!.style.maxHeight).toBe(`${window.innerHeight - 300 - 12}px`);

      standsAt(window.innerHeight - 60);
      await settle();
      expect(sheet()!.style.maxHeight).toBe(`${window.innerHeight - 60 + 48 - 12}px`);
    });

    it('stops short of a band docked below the button it hangs down from', async () => {
      await drawn({ open: true, narrow: false, pinned: true });
      const menu = root.querySelector<HTMLElement>('[data-testid="fab-menu"]')!;
      menu.getBoundingClientRect = () => ({ top: 100, left: 16, width: 56, height: 48 }) as DOMRect;

      dockStandIns({ bottom: 200 });
      await settle();

      const bottom = TestBed.inject(PanelDockService).tableRange().bottom;
      expect(bottom).toBeLessThan(window.innerHeight);
      expect(sheet()!.style.maxHeight).toBe(`${bottom - 100 - 12}px`);
      dockStandIns({});
    });

    it('stands at the edge of the screen while it is out, rather than the column it keeps out of sight, in passing till it is pinned', async () => {
      await drawn({ open: true, narrow: false, pinned: false });

      expect(sheet()!.closest('menu-sheet')!.getAttribute('data-screen-edge')).toBe('passing');
      expect(root.querySelector('nav')!.hasAttribute('data-screen-edge')).toBe(false);

      TestBed.inject(MenuStateService).setPinned(true);
      await settle();

      expect(sheet()!.closest('menu-sheet')!.getAttribute('data-screen-edge')).toBe('');
    });

    it('is made the narrow column of marks and back, kept for the next time', async () => {
      await drawn({ open: true, narrow: false, pinned: false });

      within('menu-sheet-narrow')!.click();
      await settle();

      expect(sheet()).toBeNull();
      expect(root.querySelector('nav')!.classList).not.toContain('invisible');
      expect(root.querySelector('[data-testid="fab-menu"]')!.classList).toContain('open');
      expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.menuState)!)).toMatchObject({ narrow: true });
    });

    it('gives way to the column while every name is written out, which is written beside the column', async () => {
      await drawn({ open: true, narrow: false, pinned: false });

      TestBed.inject(ButtonGuideService).show();
      await settle();

      expect(sheet()).toBeNull();
      expect(root.querySelector('nav')!.classList).not.toContain('invisible');
      TestBed.inject(ButtonGuideService).hide();
    });

    it('opens on the small menu an entry is in when somebody is shown where the entry is', async () => {
      await drawn({ open: false, narrow: false, pinned: false });

      TestBed.inject(PlaceSpotlightService).show({ surface: 'fab', item: 'jukebox', group: 'media' });
      await settle();

      expect(sheet()!.querySelector('[data-spot="fab:jukebox"]')).not.toBeNull();
      TestBed.inject(PlaceSpotlightService).clear();
    });
  });

  describe('the drawer from the keyboard', () => {
    let fixture: ComponentFixture<FabDrawerComponent>;

    beforeEach(async () => {
      await TestBed.configureTestingModule({
        imports: [FabDrawerComponent],
        providers: [...TEST_PROVIDERS],
      }).compileComponents();
      PeerCursor.createMyCursor().role = PeerRole.Player;
      fixture = TestBed.createComponent(FabDrawerComponent);
      fixture.detectChanges();
    });

    afterEach(() => {
      TestBed.inject(ButtonGuideService).hide();
      vi.restoreAllMocks();
    });

    const gameResources = () =>
      fixture.nativeElement.querySelector('[data-testid="fab-entry-gameResources"]') as HTMLElement;
    const submenu = () => fixture.nativeElement.querySelector('[data-testid="fab-submenu-gameResources"]');

    function pressKey(target: HTMLElement, key: string): void {
      target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      fixture.detectChanges();
    }

    it('keeps its entries out of the tab order while it is shut', () => {
      fixture.componentInstance.fabOpen.set(false);
      fixture.detectChanges();

      expect(gameResources().getAttribute('tabindex')).toBe('-1');
    });

    it('lets Tab reach a named entry once it is open', () => {
      fixture.componentInstance.fabOpen.set(true);
      fixture.detectChanges();

      expect(gameResources().getAttribute('tabindex')).toBe('0');
      expect(gameResources().getAttribute('role')).toBe('button');
      expect(gameResources().getAttribute('aria-label')).toBe('ゲームリソース');
    });

    it('opens a small menu from Enter and from Space', () => {
      fixture.componentInstance.fabOpen.set(true);
      fixture.detectChanges();

      pressKey(gameResources(), 'Enter');
      expect(submenu()).toBeTruthy();

      pressKey(gameResources(), ' ');
      expect(submenu()).toBeNull();
    });

    it('is a tool of the table, which gives the focus back to the page once the pointer has pressed it', () => {
      const tool = fixture.debugElement.query(By.directive(TableToolDirective));

      expect((tool.nativeElement as HTMLElement).dataset['testid']).toBe('fab-menu');
    });
  });

  describe('the drawer while every name is written out', () => {
    let fixture: ComponentFixture<FabDrawerComponent>;
    let guide: ButtonGuideService;

    beforeEach(async () => {
      await TestBed.configureTestingModule({
        imports: [FabDrawerComponent],
        providers: [...TEST_PROVIDERS],
      }).compileComponents();
      PeerCursor.createMyCursor().role = PeerRole.Player;
      fixture = TestBed.createComponent(FabDrawerComponent);
      fixture.detectChanges();
      guide = TestBed.inject(ButtonGuideService);
    });

    afterEach(() => {
      guide.hide();
      vi.restoreAllMocks();
    });

    function names(within = '[data-testid="fab-menu"]'): string[] {
      return Array.from<HTMLElement>(
        fixture.nativeElement.querySelectorAll(`${within} [data-testid="button-guide-label"]`)
      ).map((label) => label.textContent?.trim() ?? '');
    }

    const character = () =>
      fixture.nativeElement.querySelector('[data-testid="fab-entry-gameResources"]') as HTMLElement;
    const characterMenu = () => fixture.nativeElement.querySelector('[data-testid="fab-submenu-gameResources"]');

    it('writes nothing out until the guide is asked for', () => {
      expect(names()).toEqual([]);
    });

    it('opens the drawer and names what is in sight, leaving what a small menu holds to the menu', () => {
      fixture.componentInstance.fabOpen.set(false);
      guide.show();
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('[data-testid="fab-menu"]').classList).toContain('open');
      expect(names()).toContain('チャット');
      expect(names()).toContain('ゲームリソース');
      expect(names()).not.toContain('インベントリ');
    });

    it('opens a small menu with the guide still out, naming its buttons, and puts the guide away once one is pressed', () => {
      const open = vi.spyOn(TestBed.inject(RoomPanelService), 'open').mockImplementation(() => {});
      guide.show();
      fixture.detectChanges();

      character().click();
      fixture.detectChanges();

      expect(guide.shown()).toBe(true);
      expect(names('[data-testid="fab-submenu-gameResources"]')).toContain('インベントリ');
      const list: HTMLElement = fixture.nativeElement.querySelector('[data-tool-list]');
      expect(list.hasAttribute('data-shortcut-sheet-avoid')).toBe(true);

      (characterMenu().querySelector('[data-testid="fab-entry-inventory"]') as HTMLElement).click();

      expect(open).toHaveBeenCalledWith('inventory');
      expect(guide.shown()).toBe(false);
    });

    it('leaves a small menu opened under the guide open once the guide is put away, without the names', () => {
      guide.show();
      fixture.detectChanges();
      character().click();
      fixture.detectChanges();

      guide.hide();
      TestBed.tick();
      fixture.detectChanges();

      expect(characterMenu()).toBeTruthy();
      expect(names('[data-testid="fab-submenu-gameResources"]')).toEqual([]);
    });

    it('closes a small menu left open when the guide comes out, as the drawer is laid out anew for it', () => {
      character().click();
      fixture.detectChanges();
      expect(characterMenu()).toBeTruthy();

      guide.show();
      TestBed.tick();
      fixture.detectChanges();

      expect(characterMenu()).toBeNull();
    });

    it('closes a small menu left open as a save runs, and lets one be opened again', () => {
      const entry = () => fixture.nativeElement.querySelector('[data-testid="fab-entry-gameResources"]') as HTMLElement;
      const submenu = () => fixture.nativeElement.querySelector('[data-testid="fab-submenu-gameResources"]');
      const saving = (TestBed.inject(RoomFilesService) as unknown as { saving: WritableSignal<boolean> }).saving;
      entry().click();
      fixture.detectChanges();
      expect(submenu()).toBeTruthy();

      saving.set(true);
      fixture.detectChanges();
      expect(submenu()).toBeNull();

      saving.set(false);
      fixture.detectChanges();
      expect(submenu()).toBeNull();
      entry().click();
      fixture.detectChanges();
      expect(submenu()).toBeTruthy();
    });

    describe('once somebody has arranged the drawer', () => {
      afterEach(() => TestBed.inject(MenuLayoutService).reset('fab'));

      function arrange(nodes: unknown[]): void {
        TestBed.inject(MenuLayoutService).save('fab', parseMenuLayout(JSON.stringify(nodes))!);
        fixture.detectChanges();
      }

      it('is still brought out by the key and from the drawer button, with the entry taken off', async () => {
        arrange([{ id: 'chat', command: 'chat' }]);
        expect(fixture.nativeElement.querySelector('[data-testid="fab-entry-buttonGuide"]')).toBeNull();
        // The key is heard by the guide's own handler, which the app starts beside the drawer.
        TestBed.inject(ButtonGuideEventHandlerService);

        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true, cancelable: true }));
        expect(guide.shown()).toBe(true);

        guide.hide();
        vi.spyOn(TestBed.inject(PointerDeviceService), 'isAllowedToOpenContextMenu', 'get').mockReturnValue(true);
        vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(((
          _point: unknown,
          actions: { name: string; action?: () => void }[]
        ) => {
          actions.find((offered) => offered.name === 'ボタンの名前をすべて表示（? キー）')?.action?.();
        }) as never);
        const button: HTMLElement = fixture.nativeElement.querySelector('[data-testid="fab-toggle"]');
        button.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));

        await vi.waitFor(() => expect(guide.shown()).toBe(true));
      });

      it('brings the guide out from inside a small menu it was moved into, under the name it was given', () => {
        arrange([
          {
            id: 'tools',
            icon: 'folder',
            label: '道具',
            items: [
              { id: 'buttonGuide', command: 'buttonGuide', label: '名前を見る' },
              { id: 'inventory', command: 'inventory', label: '持ち物' },
            ],
          },
        ]);

        (fixture.nativeElement.querySelector('[data-testid="fab-entry-tools"]') as HTMLElement).click();
        fixture.detectChanges();
        const menu: HTMLElement = fixture.nativeElement.querySelector('[data-testid="fab-submenu-tools"]');
        (menu.querySelector('[data-testid="fab-entry-buttonGuide"]') as HTMLElement).click();
        TestBed.tick();
        fixture.detectChanges();

        expect(guide.shown()).toBe(true);
        expect(fixture.nativeElement.querySelector('[data-testid="fab-submenu-tools"]')).toBeNull();
        expect(names()).toEqual(['道具']);

        (fixture.nativeElement.querySelector('[data-testid="fab-entry-tools"]') as HTMLElement).click();
        fixture.detectChanges();
        expect(names('[data-testid="fab-submenu-tools"]')).toEqual(['名前を見る', '持ち物']);
      });

      it('keeps the guide out when its own entry is pressed in a small menu opened under it', () => {
        arrange([
          { id: 'tools', icon: 'folder', label: '道具', items: [{ id: 'buttonGuide', command: 'buttonGuide' }] },
        ]);
        guide.show();
        fixture.detectChanges();
        (fixture.nativeElement.querySelector('[data-testid="fab-entry-tools"]') as HTMLElement).click();
        fixture.detectChanges();

        (
          fixture.nativeElement.querySelector(
            '[data-testid="fab-submenu-tools"] [data-testid="fab-entry-buttonGuide"]'
          ) as HTMLElement
        ).click();

        expect(guide.shown()).toBe(true);
      });
    });
  });

  describe('the file picker', () => {
    beforeEach(async () => {
      await TestBed.configureTestingModule({
        imports: [FabDrawerComponent],
        providers: [...TEST_PROVIDERS],
      }).compileComponents();
    });

    it('is handed to the menus while the drawer is drawn, and taken back once it goes', () => {
      const fixture = TestBed.createComponent(FabDrawerComponent);
      fixture.detectChanges();
      const picker = fixture.nativeElement.querySelector('[data-testid="fab-zip-input"]') as HTMLInputElement;
      const chosen = vi.spyOn(picker, 'click').mockImplementation(() => undefined);
      const commands = TestBed.inject(MenuCommandService);

      expect(commands.run(menuCommandOf('zipLoad')!)).toBe('done');
      expect(chosen).toHaveBeenCalledOnce();

      fixture.destroy();

      expect(commands.run(menuCommandOf('zipLoad')!)).toBe('noHost');
    });
  });
});
