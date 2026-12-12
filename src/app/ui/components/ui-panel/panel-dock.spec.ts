import { ChangeDetectionStrategy, Component, ComponentRef, inject, viewChild, ViewContainerRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { TabletopDisplayService } from '@axe/application/tabletop/tabletop-display.service';
import {
  type ContextMenuAction,
  type ContextMenuOpenOptions,
  ContextMenuService,
} from '@axe/application/ui/context-menu.service';
import { PANEL_FRAME_COMPONENT } from '@axe/application/ui/overlay-components';
import { OverlayLayers } from '@axe/application/ui/overlay-layers';
import { PanelBox, PanelService } from '@axe/application/ui/panel.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import {
  DOCK_FOLDED_PX,
  DOCK_ISLAND_GAP_PX,
  DOCK_SLOT_LEAST_PX,
  DOCK_STOWED_PX,
  dockMarkBox,
  pulledOffCorner,
} from '@axe/domain/ui/panel-dock';
import { DOCKING_PROVIDERS, dockingAtHand, dockStandIns } from '@axe/testing/docked-stand-ins';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { PanelDocker, STOWED_ATTRIBUTE } from '@axe/ui/components/panel-dock-layer/panel-docker';
import { UIPanelComponent } from '@axe/ui/components/ui-panel/ui-panel.component';
import { ResizableDirective } from '@axe/ui/directives/resizable.directive';
import { TableToolSpread } from '@axe/ui/table-tool-spread';
import { TOOLBAR_ATTRIBUTE } from '@axe/ui/tool-spread-marks';
import { Z_FILLED_PANEL } from '@axe/ui/z-layers';

@Component({
  selector: 'docked-panel-probe',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<span class="probe"></span>',
})
class DockedPanelProbeComponent {
  readonly panel = inject(PanelService);
}

@Component({
  selector: 'panel-dock-test-host',
  changeDetection: ChangeDetectionStrategy.Eager,
  template: '<ng-template #layer></ng-template>',
  providers: [{ provide: PANEL_FRAME_COMPONENT, useValue: UIPanelComponent }],
})
class PanelDockTestHostComponent {
  readonly layer = viewChild.required('layer', { read: ViewContainerRef });
}

/** What the frame does as its bar is taken hold of, carried and let go of. */
interface Carried {
  onFrameDragStart(event: MouseEvent): void;
  onFrameDragMove(event: MouseEvent): void;
  onFrameDragEnd(): void;
  onTabGrabbed(index: number): void;
  onTabDragged(at: { x: number; y: number }): void;
  onTabTakenOut(taken: { index: number; x: number; y: number }): void;
}

const SCREEN = { width: 1280, height: 800 };
const FLOATING: PanelBox = { left: 400, top: 120, width: 360, height: 420 };

/** How far the island of each edge stands in from the edge of the screen. */
const GAP = DOCK_ISLAND_GAP_PX;

/** How high the island of a column is, from the top of the screen to its foot. */
const ISLAND_HEIGHT = SCREEN.height - 2 * GAP;

/** Where a panel is drawn in the left column, from and to these heights down its island, as wide as it floated. */
function inLeftColumn(from: number, to: number): PanelBox {
  return { left: GAP, top: GAP + from, width: FLOATING.width, height: to - from };
}

/** Where a panel docked alone at the left is drawn: down the whole of its island. */
const DOCKED_LEFT = inLeftColumn(0, ISLAND_HEIGHT);

describe('a panel docked at a side of the screen', () => {
  let host: ComponentFixture<PanelDockTestHostComponent>;
  let layer: ViewContainerRef;
  let dock: PanelDockService;

  beforeEach(async () => {
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(SCREEN.width);
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(SCREEN.height);
    await TestBed.configureTestingModule({
      imports: [PanelDockTestHostComponent, UIPanelComponent],
      providers: [...TEST_PROVIDERS, ...DOCKING_PROVIDERS],
    }).compileComponents();

    host = TestBed.createComponent(PanelDockTestHostComponent);
    host.detectChanges();
    layer = host.componentInstance.layer();
    TestBed.inject(OverlayLayers).main = layer;
    dock = TestBed.inject(PanelDockService);
    await dockingAtHand();
  });

  afterEach(() => {
    host.destroy();
    vi.restoreAllMocks();
  });

  function openFrame(title: string, box: PanelBox = FLOATING) {
    const frame = layer.createComponent(UIPanelComponent, { index: layer.length, injector: layer.injector });
    const panel = frame.injector.get(PanelService);
    frame.instance.claimSelf(frame);
    frame.instance.openTab(DockedPanelProbeComponent, panel);
    panel.attachTo(frame.instance);
    frame.setInput('title', title);
    frame.setInput('left', box.left);
    frame.setInput('top', box.top);
    frame.setInput('width', box.width);
    frame.setInput('height', box.height);
    settle();
    return { frame, panel };
  }

  function settle(): void {
    host.detectChanges();
    TestBed.tick();
  }

  function element(frame: ComponentRef<UIPanelComponent>): HTMLElement {
    return frame.location.nativeElement.querySelector('[data-testid="ui-panel"]') as HTMLElement;
  }

  function barOf(frame: ComponentRef<UIPanelComponent>): HTMLElement {
    return frame.location.nativeElement.querySelector('[data-testid="panel-titlebar"]') as HTMLElement;
  }

  function drawnAt(frame: ComponentRef<UIPanelComponent>): PanelBox {
    const style = element(frame).style;
    return {
      left: parseFloat(style.left),
      top: parseFloat(style.top),
      width: parseFloat(style.width),
      height: parseFloat(style.height),
    };
  }

  /** How large what a frame shrunk to its content holds is laid out, where its width or height is left to the content. */
  const CONTENT = { width: 220, height: 240 };

  /**
   * Has the frame's element measure as large as it is written, as a page laid out would, and as large
   * as `CONTENT` where it is left to its content.
   */
  function laidOut(frame: ComponentRef<UIPanelComponent>): void {
    const drawn = element(frame);
    const measured = (written: string, content: number) =>
      Number.isFinite(parseFloat(written)) ? parseFloat(written) : content;
    Object.defineProperty(drawn, 'offsetWidth', {
      configurable: true,
      get: () => measured(drawn.style.width, CONTENT.width),
    });
    Object.defineProperty(drawn, 'offsetHeight', {
      configurable: true,
      get: () => measured(drawn.style.height, CONTENT.height),
    });
    Object.defineProperty(drawn, 'offsetLeft', { configurable: true, get: () => parseFloat(drawn.style.left) || 0 });
    Object.defineProperty(drawn, 'offsetTop', { configurable: true, get: () => parseFloat(drawn.style.top) || 0 });
  }

  function zOf(frame: ComponentRef<UIPanelComponent>): string {
    return element(frame).style.zIndex;
  }

  /** Takes a frame by what is given, its bar where nothing is, carries it along a path and lets go. */
  function carry(
    frame: ComponentRef<UIPanelComponent>,
    path: readonly { x: number; y: number }[],
    from: { x: number; y: number; on?: Element } = { x: 500, y: 130 }
  ): void {
    const carried = frame.instance as unknown as Carried;
    carried.onFrameDragStart({
      target: from.on ?? barOf(frame),
      clientX: from.x,
      clientY: from.y,
    } as unknown as MouseEvent);
    for (const at of path) carried.onFrameDragMove({ clientX: at.x, clientY: at.y } as MouseEvent);
    carried.onFrameDragEnd();
    settle();
  }

  /** Takes a docked frame off its edge from the menu the button on its head opens, as a hand does. */
  function undockFromHead(frame: ComponentRef<UIPanelComponent>): void {
    let entries: ContextMenuAction[] = [];
    vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(((
      _at: unknown,
      actions: ContextMenuAction[]
    ) => {
      entries = actions;
    }) as never);
    (frame.location.nativeElement.querySelector('[data-testid="docked-tool-menu"]') as HTMLElement).click();
    entries.find((entry) => entry.name === TestBed.inject(TRANSLATE_FN)('ui.panel.undock'))?.action?.();
  }

  function dockedLeft(): ReturnType<typeof openFrame> {
    const opened = openFrame('Chat');
    carry(opened.frame, [{ x: 8, y: 300 }]);
    return opened;
  }

  describe('docking', () => {
    it('docks a panel whose bar is let go of near the left edge, down the whole height, as wide as it floated', () => {
      const { frame } = dockedLeft();

      expect(frame.instance.docking()?.spot.side).toBe('left');
      expect(dock.columns()).toEqual({ left: FLOATING.width, right: 0, top: 0, bottom: 0 });
      expect(drawnAt(frame)).toEqual(DOCKED_LEFT);
    });

    it('docks panels at both sides at once, the table between them', () => {
      dockedLeft();
      const right = openFrame('Sheet', { ...FLOATING, width: 300 });

      carry(right.frame, [{ x: SCREEN.width - 4, y: 300 }]);

      expect(dock.columns()).toEqual({ left: FLOATING.width, right: 300, top: 0, bottom: 0 });
      expect(dock.tableRange()).toEqual(
        expect.objectContaining({ left: FLOATING.width + 2 * GAP, width: 1280 - 360 - 300 - 4 * GAP })
      );
      expect(drawnAt(right.frame).left).toBe(SCREEN.width - GAP - 300);
    });

    it('moves a panel taken by its middle, or let go of short of the edge, as it always has', () => {
      const byMiddle = openFrame('Chat');
      const short = openFrame('Sheet');
      const middle = byMiddle.frame.location.nativeElement.querySelector('.probe') as Element;

      carry(byMiddle.frame, [{ x: 4, y: 300 }], { x: 500, y: 300, on: middle });
      carry(short.frame, [{ x: 40, y: 300 }]);

      expect(byMiddle.frame.instance.docking()).toBeNull();
      expect(short.frame.instance.docking()).toBeNull();
      expect(dock.docked()).toBe(false);
    });

    it('moves a panel nudged where its bar was taken up in the mark at the middle of the top, and docks one carried into it', () => {
      const top = dockMarkBox('top', SCREEN);
      const inMark = { x: top.left + top.width / 2, y: top.top + top.height / 2 };
      const nudged = openFrame('Chat');
      const leftAndBack = openFrame('Roster');
      const carried = openFrame('Sheet');

      carry(nudged.frame, [{ x: inMark.x + 6, y: inMark.y + 2 }], inMark);
      expect(nudged.frame.instance.docking()).toBeNull();

      carry(leftAndBack.frame, [{ x: inMark.x, y: 300 }, inMark], inMark);
      carry(carried.frame, [{ x: inMark.x, y: 300 }, inMark]);
      expect([leftAndBack.frame.instance.docking()?.spot.side, carried.frame.instance.docking()?.spot.side]).toEqual([
        'top',
        'top',
      ]);
    });

    it('folds a panel let go of on a bar at the edge into that frame, rather than docking it', () => {
      const landing = openFrame('Chat', { left: 0, top: 0, width: 360, height: 420 });
      const carried = openFrame('Sheet');
      barOf(landing.frame).getBoundingClientRect = () => new DOMRect(0, 0, 360, 28);
      element(landing.frame).style.zIndex = '1';

      carry(carried.frame, [{ x: 8, y: 14 }]);

      expect(landing.frame.instance.tabCount()).toBe(2);
      expect(landing.frame.instance.docking()).toBeNull();
      expect(dock.docked()).toBe(false);
    });

    it('docks no panel that may not be docked, as one turned see-through', () => {
      const { frame, panel } = openFrame('Inventory');
      panel.isGhost.set(true);
      settle();

      carry(frame, [{ x: 4, y: 300 }]);
      expect(frame.instance.dockAt('left')).toBe(false);
      settle();

      expect(frame.instance.docking()).toBeNull();
      expect(dock.docked()).toBe(false);
    });

    it('docks no panel standing in a window of its own, carried or from its menu, as the columns are the main window’s', () => {
      const { frame, panel } = openFrame('Chat');
      panel.windowed.set(true);
      settle();

      carry(frame, [{ x: 4, y: 300 }]);
      expect(frame.instance.mayDock()).toBe(false);
      expect(frame.instance.dockAt('left')).toBe(false);
      settle();

      expect(frame.instance.docking()).toBeNull();
      expect(dock.docked()).toBe(false);
      expect(dock.columns()).toEqual({ left: 0, right: 0, top: 0, bottom: 0 });
    });

    it('docks a name pulled out of a row and let go of near an edge, at the size it had in the row', () => {
      const first = openFrame('Chat');
      const second = openFrame('Sheet', { ...FLOATING, width: 280 });
      barOf(first.frame).getBoundingClientRect = () => new DOMRect(400, 120, 360, 28);
      element(first.frame).style.zIndex = '1';
      carry(second.frame, [{ x: 500, y: 130 }]);
      expect(first.frame.instance.tabCount()).toBe(2);
      const row = first.frame.instance as unknown as Carried;

      row.onTabGrabbed(1);
      row.onTabDragged({ x: SCREEN.width - 2, y: 300 });
      row.onTabTakenOut({ index: 1, x: SCREEN.width - 2, y: 300 });
      settle();

      expect(first.frame.instance.tabCount()).toBe(1);
      expect(second.panel.standingFrame?.docking()?.spot.side).toBe('right');
      expect(dock.columns().right).toBe(280);
    });

    describe('from the menu its bar opens to a right click', () => {
      let offered: ContextMenuAction[] | null;
      let offeredFor: ContextMenuOpenOptions | undefined;

      beforeEach(() => {
        offered = null;
        offeredFor = undefined;
        vi.spyOn(TestBed.inject(PointerDeviceService), 'isAllowedToOpenContextMenu', 'get').mockReturnValue(true);
        vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(((
          _at: unknown,
          actions: ContextMenuAction[],
          _title?: string,
          options?: ContextMenuOpenOptions
        ) => {
          offered = actions;
          offeredFor = options;
        }) as never);
      });

      function rightClick(frame: ComponentRef<UIPanelComponent>): ContextMenuAction[] | null {
        offered = null;
        barOf(frame).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
        return offered;
      }

      it('docks the panel at the edge chosen without carrying it, as wide as it floated, and takes it off again, a guest offered it too', () => {
        const { frame } = openFrame('Chat');
        const t = TestBed.inject(TRANSLATE_FN);

        const floating = rightClick(frame);
        expect(floating?.map((entry) => entry.name)).toEqual(
          ['ui.panel.dockLeft', 'ui.panel.dockRight', 'ui.panel.dockTop', 'ui.panel.dockBottom'].map((key) => t(key))
        );
        expect(offeredFor).toEqual({ forGuests: true });
        floating?.[1].action?.();
        settle();

        expect(frame.instance.docking()?.spot.side).toBe('right');
        expect(drawnAt(frame)).toEqual({ ...DOCKED_LEFT, left: SCREEN.width - GAP - FLOATING.width });

        const docked = rightClick(frame);
        expect(docked?.map((entry) => entry.name)).toEqual([
          frame.instance.fullScreenTitle,
          '',
          ...['ui.panel.dockLeft', 'ui.panel.dockTop', 'ui.panel.dockBottom', 'ui.panel.undock'].map((key) => t(key)),
        ]);
        docked?.at(-1)?.action?.();
        settle();

        expect(frame.instance.docking()).toBeNull();
        expect(drawnAt(frame)).toEqual(FLOATING);
      });

      it('offers nothing for a panel standing in a window of its own', () => {
        const { frame, panel } = openFrame('Chat');
        panel.windowed.set(true);
        settle();

        expect(rightClick(frame)).toBeNull();
      });

      it('offers nothing for a panel that may not be docked, as one turned see-through', () => {
        const { frame, panel } = openFrame('Inventory');
        panel.isGhost.set(true);
        settle();

        expect(rightClick(frame)).toBeNull();
      });
    });
  });

  describe('coming off its side', () => {
    it('stays docked while its bar is only pressed, or drawn short of the pull', () => {
      const { frame } = dockedLeft();

      carry(frame, [], { x: 100, y: 10 });
      carry(frame, [{ x: 103, y: 13 }], { x: 100, y: 10 });

      expect(frame.instance.docking()).not.toBeNull();
      expect(drawnAt(frame)).toEqual(DOCKED_LEFT);
    });

    it('comes off at the size it floated at, under the pointer, once its bar is drawn far enough, and takes its column with it', () => {
      const { frame } = dockedLeft();
      dock.setColumnWidth('left', 480);
      settle();

      carry(frame, [{ x: 600, y: 300 }], { x: GAP + 240, y: GAP + 10 });

      expect(frame.instance.docking()).toBeNull();
      expect(drawnAt(frame)).toEqual({ left: 600 - 180, top: 290, width: FLOATING.width, height: FLOATING.height });
      expect(dock.docked()).toBe(false);
    });

    it('comes off shrunk to its content with the point of its bar it was pulled by under the pointer, as it is drawn', () => {
      const { frame, panel } = openFrame('Inventory');
      laidOut(frame);
      panel.shrinkRequest$.emit(true);
      settle();
      carry(frame, [{ x: 8, y: 300 }]);
      const docked = DOCKED_LEFT;
      const grip = { x: 340, y: 10 };
      const pointer = { x: 640, y: 420 };

      carry(frame, [pointer], grip);

      const drawn = { width: element(frame).offsetWidth, height: element(frame).offsetHeight };
      expect(frame.instance.contentMinimized).toBe(true);
      expect(drawn.width).toBeLessThan(FLOATING.width);
      const { left, top } = drawnAt(frame);
      expect({ left, top }).toEqual(pulledOffCorner(grip, pointer, docked, drawn));
      expect(pointer.x).toBeGreaterThanOrEqual(left);
      expect(pointer.x).toBeLessThanOrEqual(left + drawn.width);
    });

    it('docks at the other side, pulled off and let go of near its edge, coming back from there to where it floated before', () => {
      const { frame } = dockedLeft();

      carry(
        frame,
        [
          { x: 300, y: 200 },
          { x: SCREEN.width - 2, y: 300 },
        ],
        { x: 100, y: 10 }
      );
      frame.instance.undock();
      settle();

      expect(dock.columns()).toEqual({ left: 0, right: 0, top: 0, bottom: 0 });
      expect(drawnAt(frame)).toEqual(FLOATING);
    });

    it('goes back from the menu its head opens to where it floated before it was docked, at that size, its bar drawn again', () => {
      const { frame } = dockedLeft();
      const head = () => frame.location.nativeElement.querySelector('[data-testid="docked-tool-head"]');

      undockFromHead(frame);
      settle();

      expect(frame.instance.docking()).toBeNull();
      expect(drawnAt(frame)).toEqual(FLOATING);
      expect(dock.docked()).toBe(false);
      expect(head()).toBeNull();
      expect(frame.location.nativeElement.querySelector('[data-testid="panel-controls"]')).not.toBeNull();
    });

    it("moves to another edge from the menu its head opens, and offers there what the bar's buttons did", () => {
      const { frame } = dockedLeft();
      let entries: ContextMenuAction[] = [];
      vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(((
        _at: unknown,
        actions: ContextMenuAction[]
      ) => {
        entries = actions;
      }) as never);
      const t = TestBed.inject(TRANSLATE_FN);

      (frame.location.nativeElement.querySelector('[data-testid="docked-tool-menu"]') as HTMLElement).click();
      expect(entries.map((entry) => entry.name)).toEqual([
        frame.instance.fullScreenTitle,
        '',
        ...['ui.panel.dockRight', 'ui.panel.dockTop', 'ui.panel.dockBottom', 'ui.panel.undock'].map((key) => t(key)),
      ]);
      entries.find((entry) => entry.name === t('ui.panel.dockRight'))?.action?.();
      settle();

      expect(frame.instance.docking()?.spot.side).toBe('right');
    });

    it('takes its column with it as it is closed', () => {
      const { frame } = dockedLeft();

      (frame.location.nativeElement.querySelector('[data-testid="panel-close"]') as HTMLElement).click();
      settle();

      expect(dock.docked()).toBe(false);
      expect(dock.tableRange().width).toBe(SCREEN.width);
    });

    it('comes off its column for an arrangement of panels to stand it elsewhere', () => {
      const { frame } = dockedLeft();

      frame.instance.standAt({ left: 50, top: 60, width: 300, height: 200 }, false);
      settle();

      expect(frame.instance.docking()).toBeNull();
      expect(dock.docked()).toBe(false);
      expect(drawnAt(frame)).toEqual({ left: 50, top: 60, width: 300, height: 200 });
    });
  });

  describe('while docked', () => {
    it('is drawn with a head as a docked tool is, and alone in its column offers no fold, no fade and no turn, no edge to be resized by, and is drawn whole', () => {
      TestBed.inject(TabletopDisplayService).set({ panelRotationEnabled: true });
      const { frame, panel } = dockedLeft();
      frame.instance.setTransparency(80);
      settle();
      const icons = [...frame.location.nativeElement.querySelectorAll('.material-icons')].map((icon) =>
        (icon as HTMLElement).textContent?.trim()
      );
      const resizable = host.debugElement.query(By.directive(ResizableDirective)).injector.get(ResizableDirective);

      expect(frame.location.nativeElement.querySelector('[data-testid="docked-tool-head"]')).not.toBeNull();
      expect(frame.location.nativeElement.querySelector('[data-testid="docked-tool-fold"]')).toBeNull();
      expect(icons).not.toContain('rotate_right');
      expect(icons).toEqual(expect.arrayContaining(['more_horiz', 'close']));
      expect(frame.location.nativeElement.querySelector('[data-testid="panel-transparency"]')).toBeNull();
      expect(resizable.isDisable()).toBe(true);
      expect(element(frame).style.opacity).toBe('');
      frame.instance.toggleMinimize();
      frame.instance.rotatePanelClockwise();
      expect(panel.isMinimized()).toBe(false);
      expect(frame.instance.rotationDegrees()).toBe(0);
    });

    it('fills the screen and comes back to its place in its column', () => {
      const { frame } = dockedLeft();

      frame.instance.toggleFullScreen();
      settle();
      expect(drawnAt(frame)).toEqual({ left: 0, top: 0, width: SCREEN.width, height: SCREEN.height });
      expect(dock.columns().left).toBe(FLOATING.width);

      frame.instance.toggleFullScreen();
      settle();
      expect(drawnAt(frame)).toEqual(DOCKED_LEFT);
    });

    it('fills the screen over the panels that float, under one opened or brought forward meanwhile, and stands on the layer of docked panels again once it comes back', () => {
      const docked = dockedLeft();
      const floating = openFrame('Sheet');

      docked.frame.instance.toggleFullScreen();
      settle();
      expect(Number(zOf(docked.frame))).toBeGreaterThanOrEqual(Z_FILLED_PANEL);
      expect(Number(zOf(floating.frame))).toBeLessThan(Number(zOf(docked.frame)));
      floating.panel.bringForward();
      const opened = openFrame('Note');
      expect(Number(zOf(floating.frame))).toBeGreaterThan(Number(zOf(docked.frame)));
      expect(Number(zOf(opened.frame))).toBeGreaterThan(Number(zOf(floating.frame)));
      docked.frame.instance.toggleFullScreen();
      settle();

      expect(zOf(docked.frame)).toBe('0');
      expect(element(docked.frame).getAttribute('data-z-layer')).toBe('0');
      expect([zOf(floating.frame), zOf(opened.frame)]).toEqual(['1', '2']);
    });

    it('stands under every panel that floats, and in front of them once it comes off', () => {
      const docked = dockedLeft();
      const floating = openFrame('Sheet');

      docked.panel.bringForward();
      expect(element(docked.frame).getAttribute('data-z-layer')).toBe('0');
      expect(Number(element(floating.frame).style.zIndex)).toBeGreaterThan(Number(element(docked.frame).style.zIndex));

      docked.frame.instance.undock();
      expect(element(docked.frame).hasAttribute('data-z-layer')).toBe(false);
      expect(Number(element(docked.frame).style.zIndex)).toBeGreaterThan(Number(element(floating.frame).style.zIndex));
    });

    it('takes a panel dropped on its bar in as a tab, and lets one pulled out of its row float on its own', () => {
      const docked = dockedLeft();
      const carried = openFrame('Sheet', { ...FLOATING, width: 280 });
      barOf(docked.frame).getBoundingClientRect = () => new DOMRect(GAP, GAP, 360, 28);

      carry(carried.frame, [{ x: 100, y: 14 }]);
      expect(docked.frame.instance.tabCount()).toBe(2);
      const row = docked.frame.instance as unknown as Carried;
      row.onTabGrabbed(1);
      row.onTabDragged({ x: 700, y: 300 });
      row.onTabTakenOut({ index: 1, x: 700, y: 300 });
      settle();

      expect(docked.frame.instance.docking()).not.toBeNull();
      expect(carried.panel.standingFrame?.docking()).toBeNull();
      expect(carried.panel.standingFrame?.frameSize().width).toBe(280);
    });

    it('shows its content shrunk where the content asks, in the place its column gives it, and grows to nothing', () => {
      const { frame, panel } = dockedLeft();

      panel.shrinkRequest$.emit(true);
      panel.resizeRequest$.emit({ width: 900, height: 700 });
      settle();

      expect(panel.isShrunk()).toBe(true);
      expect(frame.instance.contentMinimized).toBe(false);
      expect(drawnAt(frame)).toEqual(DOCKED_LEFT);
    });

    it('comes off its column, back to where it floated, once its panel is turned see-through', () => {
      const { frame, panel } = dockedLeft();

      panel.isGhost.set(true);
      settle();

      expect(frame.instance.docking()).toBeNull();
      expect(dock.docked()).toBe(false);
      expect(drawnAt(frame)).toEqual(FLOATING);
    });

    it('follows the screen as it is resized', () => {
      const { frame } = dockedLeft();

      vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(600);
      window.dispatchEvent(new Event('resize'));
      settle();

      expect(drawnAt(frame).height).toBe(600 - 2 * GAP);
    });

    it('stays docked on a narrow screen, drawn there as every panel is, and stands in its column again on a wide one', () => {
      const { frame } = dockedLeft();
      const compact = (TestBed.inject(ViewportService) as unknown as { _isCompact: { set(value: boolean): void } })
        ._isCompact;

      compact.set(true);
      settle();
      expect(dock.docked()).toBe(false);
      expect(element(frame).classList.contains('inset-0!')).toBe(true);
      expect(frame.instance.docking()).not.toBeNull();

      compact.set(false);
      settle();
      expect(dock.columns().left).toBe(FLOATING.width);
      expect(drawnAt(frame)).toEqual(DOCKED_LEFT);
    });
  });

  describe('put away with its column', () => {
    it('stands out of sight where it stood, and is shown there again as its column is brought out', () => {
      const { frame } = dockedLeft();
      const stood = drawnAt(frame);

      dock.stow('left');
      settle();

      expect(element(frame).hasAttribute(STOWED_ATTRIBUTE)).toBe(true);
      expect(drawnAt(frame)).toEqual(stood);
      expect(dock.tableRange().left).toBe(DOCK_STOWED_PX + 2 * GAP);

      dock.unstow('left');
      settle();

      expect(element(frame).hasAttribute(STOWED_ATTRIBUTE)).toBe(false);
      expect(drawnAt(frame)).toEqual(stood);
    });

    it('takes in no panel let go of where its bar stood while it is out of sight', () => {
      const docked = dockedLeft();
      barOf(docked.frame).getBoundingClientRect = () => new DOMRect(GAP, GAP, 360, 28);
      dock.stow('left');
      settle();

      carry(openFrame('Sheet', { ...FLOATING, width: 280 }).frame, [{ x: 200, y: 14 }]);

      expect(docked.frame.instance.tabCount()).toBe(1);
    });

    it('brings its column out as a panel it holds is asked to be seen', () => {
      const { panel } = dockedLeft();
      dock.stow('left');
      settle();

      panel.bringForward();
      settle();

      expect(dock.isStowed('left')).toBe(false);
    });

    it('names the panels it holds, in the order of their tabs, for the strip its column is put away to', () => {
      const docked = dockedLeft();
      barOf(docked.frame).getBoundingClientRect = () => new DOMRect(GAP, GAP, 360, 28);
      carry(openFrame('Sheet', { ...FLOATING, width: 280 }).frame, [{ x: 100, y: 14 }]);

      expect(docked.frame.instance.panelNames()).toEqual(['Chat', 'Sheet']);
    });
  });

  describe('two panels in one column', () => {
    /** Whether the frame's head offers to fold it. */
    function folds(frame: ComponentRef<UIPanelComponent>): boolean {
      return frame.location.nativeElement.querySelector('[data-testid="docked-tool-fold"]') !== null;
    }

    /** Chat docked at the left, and the sheet docked over or under it, let go of at that height. */
    function sharedLeft(y: number) {
      const chat = dockedLeft();
      const sheet = openFrame('Sheet', { ...FLOATING, width: 280 });
      carry(sheet.frame, [{ x: 8, y }]);
      return { chat, sheet };
    }

    it('docks a second panel in the half of the column it is let go of in, the two sharing it evenly, as wide as the first', () => {
      const over = sharedLeft(100);
      expect(drawnAt(over.sheet.frame)).toEqual(inLeftColumn(0, ISLAND_HEIGHT / 2));
      expect(drawnAt(over.chat.frame)).toEqual(inLeftColumn(ISLAND_HEIGHT / 2, ISLAND_HEIGHT));
      over.sheet.frame.instance.undock();
      over.chat.frame.instance.undock();
      settle();

      const under = sharedLeft(700);
      expect(drawnAt(under.chat.frame)).toEqual(inLeftColumn(0, ISLAND_HEIGHT / 2));
      expect(drawnAt(under.sheet.frame)).toEqual(inLeftColumn(ISLAND_HEIGHT / 2, ISLAND_HEIGHT));
      expect(dock.columns().left).toBe(FLOATING.width);
    });

    it('docks a third panel let go of between the two at the place nearest the pointer, the three sharing the column evenly', () => {
      const { chat, sheet } = sharedLeft(700);
      const note = openFrame('Note');

      carry(note.frame, [{ x: 8, y: 400 }]);

      const third = Math.round(ISLAND_HEIGHT / 3);
      const twoThirds = Math.round((ISLAND_HEIGHT * 2) / 3);

      expect(drawnAt(chat.frame)).toEqual(inLeftColumn(0, third));
      expect(drawnAt(note.frame)).toEqual(inLeftColumn(third, twoThirds));
      expect(drawnAt(sheet.frame)).toEqual(inLeftColumn(twoThirds, ISLAND_HEIGHT));
      expect(dock.dockedFrames()).toHaveLength(3);
    });

    it('gathers a panel let go of beside a column with no room left for it into the panel under the pointer, as a tab, rather than docking it', () => {
      const { chat, sheet } = sharedLeft(700);
      vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(300);
      window.dispatchEvent(new Event('resize'));
      settle();
      const note = openFrame('Note');

      carry(note.frame, [{ x: 8, y: 200 }]);

      expect(sheet.frame.instance.tabCount()).toBe(2);
      expect(note.panel.standingFrame).toBe(sheet.frame.instance);
      expect(chat.frame.instance.tabCount()).toBe(1);
      expect(dock.dockedFrames()).toHaveLength(2);
    });

    it('leaves the whole column to the panel left as the other is undocked, closed or turned see-through', () => {
      const undocked = sharedLeft(700);
      undockFromHead(undocked.sheet.frame);
      settle();
      expect(drawnAt(undocked.chat.frame)).toEqual(DOCKED_LEFT);
      undocked.chat.frame.instance.undock();

      const closed = sharedLeft(700);
      (closed.chat.frame.location.nativeElement.querySelector('[data-testid="panel-close"]') as HTMLElement).click();
      settle();
      expect(drawnAt(closed.sheet.frame)).toEqual(DOCKED_LEFT);
      closed.sheet.frame.instance.undock();

      const ghost = sharedLeft(700);
      ghost.sheet.panel.isGhost.set(true);
      settle();
      expect(ghost.sheet.frame.instance.docking()).toBeNull();
      expect(drawnAt(ghost.chat.frame)).toEqual(DOCKED_LEFT);
    });

    it('offers the fold only to a panel sharing its column with one that is not folded, and gives that one the rest', () => {
      const alone = dockedLeft();
      expect(folds(alone.frame)).toBe(false);
      const sheet = openFrame('Sheet');
      carry(sheet.frame, [{ x: 8, y: 700 }]);
      expect(folds(alone.frame)).toBe(true);
      expect(folds(sheet.frame)).toBe(true);

      alone.frame.instance.toggleMinimize();
      settle();

      expect(alone.frame.instance.isFolded()).toBe(true);
      expect(drawnAt(alone.frame)).toEqual(inLeftColumn(0, DOCK_FOLDED_PX));
      expect(drawnAt(sheet.frame)).toEqual(inLeftColumn(DOCK_FOLDED_PX, ISLAND_HEIGHT));
      expect(folds(sheet.frame)).toBe(false);
      sheet.frame.instance.toggleMinimize();
      expect(sheet.frame.instance.isFolded()).toBe(false);
    });

    it('unfolds a folded panel to fill the column once the one beside it goes', () => {
      const { chat, sheet } = sharedLeft(700);
      chat.frame.instance.toggleMinimize();
      settle();

      sheet.frame.instance.undock();
      settle();

      expect(chat.frame.instance.isFolded()).toBe(false);
      expect(drawnAt(chat.frame)).toEqual(DOCKED_LEFT);
      expect(folds(chat.frame)).toBe(false);
    });

    it('has every panel it holds say it is unfolded as it unfolds to fill the column, however the one beside it goes', () => {
      const leaving: readonly ((other: ReturnType<typeof openFrame>) => void)[] = [
        ({ frame }) => frame.instance.undock(),
        ({ frame }) => frame.instance.close(),
        ({ panel }) => panel.isGhost.set(true),
        ({ frame }) => frame.instance.standAt({ left: 50, top: 60, width: 300, height: 200 }, false),
      ];
      for (const leave of leaving) {
        const { chat, sheet } = sharedLeft(700);
        const note = openFrame('Note');
        barOf(chat.frame).getBoundingClientRect = () => new DOMRect(GAP, GAP, 360, 28);
        carry(note.frame, [{ x: 100, y: 14 }]);
        expect(chat.frame.instance.heldPanels()).toEqual([chat.panel, note.panel]);
        chat.frame.instance.toggleMinimize();
        settle();
        expect([chat.panel.isMinimized(), note.panel.isMinimized()]).toEqual([true, true]);

        leave(sheet);
        settle();

        expect(chat.frame.instance.isFolded()).toBe(false);
        expect([chat.panel.isMinimized(), note.panel.isMinimized()]).toEqual([false, false]);
        chat.frame.instance.close();
        sheet.frame.instance.close();
        settle();
      }
    });

    it('comes off folded, as it is, where it floated before', () => {
      const { chat } = sharedLeft(700);
      chat.frame.instance.toggleMinimize();
      settle();

      chat.frame.instance.undock();
      settle();
      expect(chat.frame.instance.isFolded()).toBe(true);
      expect(drawnAt(chat.frame)).toEqual(expect.objectContaining({ left: FLOATING.left, top: FLOATING.top }));

      chat.frame.instance.toggleMinimize();
      settle();
      expect(drawnAt(chat.frame).height).toBe(FLOATING.height);
    });

    it('fills the screen and comes back to its own half', () => {
      const { sheet } = sharedLeft(700);

      sheet.frame.instance.toggleFullScreen();
      settle();
      expect(drawnAt(sheet.frame)).toEqual({ left: 0, top: 0, width: SCREEN.width, height: SCREEN.height });

      sheet.frame.instance.toggleFullScreen();
      settle();
      expect(drawnAt(sheet.frame)).toEqual(inLeftColumn(ISLAND_HEIGHT / 2, ISLAND_HEIGHT));
    });

    it('keeps the share of each half as the screen is made lower, until a half is at its least', () => {
      const { chat, sheet } = sharedLeft(700);
      TestBed.inject(PanelDocker).dragSplitTo('left', 0, 8, 200);

      vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(400);
      window.dispatchEvent(new Event('resize'));
      settle();

      expect(drawnAt(chat.frame).height).toBe(DOCK_SLOT_LEAST_PX);
      expect(drawnAt(sheet.frame)).toEqual(inLeftColumn(DOCK_SLOT_LEAST_PX, 400 - 2 * GAP));
    });

    it('takes a panel dropped on the bar of either in as a tab, and lets one pulled out of its row float', () => {
      const { chat, sheet } = sharedLeft(700);
      const carried = openFrame('Note', { ...FLOATING, width: 280 });
      barOf(sheet.frame).getBoundingClientRect = () => new DOMRect(GAP, GAP + ISLAND_HEIGHT / 2, 360, 28);

      carry(carried.frame, [{ x: 100, y: 414 }]);
      expect(sheet.frame.instance.tabCount()).toBe(2);
      const row = sheet.frame.instance as unknown as Carried;
      row.onTabGrabbed(1);
      row.onTabDragged({ x: 700, y: 300 });
      row.onTabTakenOut({ index: 1, x: 700, y: 300 });
      settle();

      expect(carried.panel.standingFrame?.docking()).toBeNull();
      expect(drawnAt(chat.frame).height).toBe(ISLAND_HEIGHT / 2);
      expect(drawnAt(sheet.frame)).toEqual(inLeftColumn(ISLAND_HEIGHT / 2, ISLAND_HEIGHT));
    });

    it('docks a name pulled out of the row of a panel docked alone in the half it is let go of in', () => {
      const docked = dockedLeft();
      const carried = openFrame('Sheet', { ...FLOATING, width: 280 });
      barOf(docked.frame).getBoundingClientRect = () => new DOMRect(GAP, GAP, 360, 28);
      carry(carried.frame, [{ x: 100, y: 14 }]);
      const row = docked.frame.instance as unknown as Carried;

      row.onTabGrabbed(1);
      row.onTabDragged({ x: 4, y: 100 });
      row.onTabTakenOut({ index: 1, x: 4, y: 100 });
      settle();

      expect(carried.panel.standingFrame).not.toBe(docked.frame.instance);
      expect(carried.panel.standingFrame?.docking()?.spot.side).toBe('left');
      expect(drawnAt(docked.frame)).toEqual(inLeftColumn(ISLAND_HEIGHT / 2, ISLAND_HEIGHT));
    });
  });

  describe('what a frame keeps of its own, however it is docked and however it comes off', () => {
    /** How a frame is drawn, as far as what it keeps of its own shows. */
    interface Look {
      readonly rotate: string;
      readonly opacity: string;
      readonly shrunk: boolean;
    }

    const UPRIGHT: Look = { rotate: '0deg', opacity: '', shrunk: false };

    /** Something a frame keeps of its own, set on it as it floats, and how it is drawn with it then. */
    interface Kept {
      readonly name: string;
      readonly set: (opened: ReturnType<typeof openFrame>) => void;
      readonly floating: Look;
      /** Whether the frame is at rest with it, which an arrangement stands elsewhere: a frame that is not, it leaves alone. */
      readonly atRest: boolean;
    }

    const turned = (quarters: number): Kept => ({
      name: `${quarters * 90}° of turn`,
      set: ({ frame }) => {
        for (let turn = 0; turn < quarters; turn += 1) frame.instance.rotatePanelClockwise();
      },
      floating: { ...UPRIGHT, rotate: `${quarters * 90}deg` },
      atRest: true,
    });

    const KEPT: readonly Kept[] = [
      turned(1),
      turned(2),
      turned(3),
      {
        name: 'a fade',
        set: ({ frame }) => frame.instance.setTransparency(100),
        floating: { ...UPRIGHT, opacity: '0.25' },
        atRest: true,
      },
      {
        name: 'a shrink to its content',
        set: ({ panel }) => panel.shrinkRequest$.emit(true),
        floating: { ...UPRIGHT, shrunk: true },
        atRest: false,
      },
      {
        name: 'a shrink to its content and a quarter of turn',
        set: (opened) => {
          turned(1).set(opened);
          opened.panel.shrinkRequest$.emit(true);
        },
        floating: { ...UPRIGHT, rotate: '90deg', shrunk: true },
        atRest: false,
      },
    ];

    /** A way a floating frame comes to be docked at the left, having floated at `FLOATING`. */
    interface Entry {
      readonly name: string;
      readonly dock: (opened: ReturnType<typeof openFrame>) => void;
    }

    const ENTRIES: readonly Entry[] = [
      { name: 'carried by its bar to the edge', dock: ({ frame }) => carry(frame, [{ x: 8, y: 300 }]) },
      {
        name: 'docked by an arrangement',
        dock: ({ frame }) => frame.instance.dockAt({ side: 'left', place: 0 }, FLOATING),
      },
    ];

    const GRIP = { x: 100, y: 10 };
    const PULLED_TO = { x: 640, y: 420 };
    const ARRANGED: PanelBox = { left: 50, top: 60, width: 300, height: 200 };

    /**
     * A way a docked frame comes off its column, and the corner it stands at then, turned as it keeps
     * and laid out at the size it is drawn at.
     */
    interface Exit {
      readonly name: string;
      readonly undock: (opened: ReturnType<typeof openFrame>) => void;
      readonly corner: (turn: number, drawn: { width: number; height: number }) => { left: number; top: number };
      /** Whether only a frame at rest comes off this way. */
      readonly atRestOnly?: boolean;
    }

    const EXITS: readonly Exit[] = [
      {
        name: 'pulled off by its bar',
        undock: ({ frame }) => carry(frame, [PULLED_TO], GRIP),
        corner: (turn, drawn) => pulledOffCorner(GRIP, PULLED_TO, DOCKED_LEFT, drawn, turn),
      },
      {
        name: 'undocked from the menu its head opens',
        undock: ({ frame }) => undockFromHead(frame),
        corner: () => ({ left: FLOATING.left, top: FLOATING.top }),
      },
      {
        name: 'turned see-through',
        undock: ({ panel }) => panel.isGhost.set(true),
        corner: () => ({ left: FLOATING.left, top: FLOATING.top }),
      },
      {
        name: 'stood floating by an arrangement',
        undock: ({ frame }) => frame.instance.standAt(ARRANGED, false),
        corner: () => ({ left: ARRANGED.left, top: ARRANGED.top }),
        atRestOnly: true,
      },
    ];

    function looks(frame: ComponentRef<UIPanelComponent>): Look {
      return {
        rotate: element(frame).style.rotate,
        opacity: element(frame).style.opacity,
        shrunk: frame.instance.contentMinimized,
      };
    }

    for (const kept of KEPT) {
      for (const entry of ENTRIES) {
        for (const exit of EXITS.filter((each) => kept.atRest || !each.atRestOnly)) {
          it(`stands upright and whole in its column with ${kept.name}, ${entry.name}, and keeps it once ${exit.name}`, () => {
            const opened = openFrame('Chat');
            laidOut(opened.frame);
            kept.set(opened);
            settle();
            expect(looks(opened.frame)).toEqual(kept.floating);

            entry.dock(opened);
            settle();
            expect(opened.frame.instance.docking()?.spot.side).toBe('left');
            expect(looks(opened.frame)).toEqual(UPRIGHT);
            expect(drawnAt(opened.frame)).toEqual(DOCKED_LEFT);

            exit.undock(opened);
            settle();
            const { left, top } = drawnAt(opened.frame);
            expect(opened.frame.instance.docking()).toBeNull();
            expect(dock.docked()).toBe(false);
            expect(looks(opened.frame)).toEqual(kept.floating);
            const drawn = { width: element(opened.frame).offsetWidth, height: element(opened.frame).offsetHeight };
            expect({ left, top }).toEqual(exit.corner(opened.frame.instance.rotationDegrees(), drawn));
          });
        }
      }
    }

    it('says how it stands floating however it shows itself: at the box it floats at, folded or not, and turned as it keeps', () => {
      const opened = openFrame('Chat');
      laidOut(opened.frame);
      turned(1).set(opened);
      settle();
      const floating = { box: FLOATING, folded: false, rotation: 90 };
      expect(opened.frame.instance.pose()).toEqual(floating);

      opened.frame.instance.toggleFullScreen();
      settle();
      expect(opened.frame.instance.pose()).toEqual(floating);
      opened.frame.instance.toggleFullScreen();
      settle();

      carry(opened.frame, [{ x: 8, y: 300 }]);
      expect(opened.frame.instance.docking()).not.toBeNull();
      expect(opened.frame.instance.pose()).toEqual(floating);
      opened.frame.instance.undock();
      settle();

      opened.frame.instance.toggleMinimize();
      settle();
      expect(opened.frame.instance.pose()).toEqual({ ...floating, folded: true });
    });

    it('fills the screen upright from its column, turned as it floated, and stands upright in its column again', () => {
      const opened = openFrame('Chat');
      turned(1).set(opened);
      carry(opened.frame, [{ x: 8, y: 300 }]);

      opened.frame.instance.toggleFullScreen();
      settle();
      expect(looks(opened.frame)).toEqual(UPRIGHT);
      expect(drawnAt(opened.frame)).toEqual({ left: 0, top: 0, width: SCREEN.width, height: SCREEN.height });

      opened.frame.instance.toggleFullScreen();
      settle();
      expect(looks(opened.frame)).toEqual(UPRIGHT);
      expect(drawnAt(opened.frame)).toEqual(DOCKED_LEFT);
    });

    it('leaves a frame not at rest docked where an arrangement would stand it floating, as it leaves one that floats', () => {
      const opened = openFrame('Inventory');
      laidOut(opened.frame);
      opened.panel.shrinkRequest$.emit(true);
      carry(opened.frame, [{ x: 8, y: 300 }]);

      opened.frame.instance.standAt(ARRANGED, false);
      settle();

      expect(opened.frame.instance.docking()?.spot.side).toBe('left');
      expect(drawnAt(opened.frame)).toEqual(DOCKED_LEFT);
    });
  });

  describe('a frame floating beside what is docked', () => {
    it('opens where it is asked in the table’s part of the screen, drawn in off a column docked there', () => {
      dockStandIns({ left: 300 });
      settle();

      const { frame } = openFrame('memo', { left: 80, top: 100, width: 360, height: 420 });

      expect(dock.tableRange().left).toBe(300 + 2 * GAP);
      expect(drawnAt(frame)).toEqual({ left: 300 + 2 * GAP, top: 100, width: 360, height: 420 });
    });

    it('is drawn in as a column is docked over where it stands, and back there once the column goes', () => {
      const { frame } = openFrame('memo');

      dockStandIns({ right: 600 });
      settle();

      const range = dock.tableRange();
      expect(drawnAt(frame).left).toBe(range.right - FLOATING.width);

      dockStandIns({});
      settle();

      expect(drawnAt(frame)).toEqual(FLOATING);
    });

    it('grows toward the room as its content widens it, keeping the edge it stands by, and back as it narrows again', () => {
      const box = { left: 800, top: 120, width: 360, height: 420 };
      const { frame, panel } = openFrame('memo', box);
      laidOut(frame);

      panel.widenRequest$.emit(760);
      settle();
      expect(drawnAt(frame)).toEqual({ left: 400, top: 120, width: 760, height: 420 });

      panel.widenRequest$.emit(null);
      settle();
      expect(drawnAt(frame)).toEqual(box);
    });

    it('is drawn in as its content widens it past the screen’s edge with no room left to grow into, and back as it narrows', () => {
      const box = { left: 100, top: 120, width: 1000, height: 420 };
      const { frame, panel } = openFrame('memo', box);
      laidOut(frame);

      panel.widenRequest$.emit(1200);
      settle();
      expect(drawnAt(frame)).toEqual({ left: SCREEN.width - 1200, top: 120, width: 1200, height: 420 });

      panel.widenRequest$.emit(null);
      settle();
      expect(drawnAt(frame)).toEqual(box);
    });

    it('stays where something has moved it while its content had it wide, as it narrows again', () => {
      const { frame, panel } = openFrame('memo', { left: 800, top: 120, width: 360, height: 420 });
      laidOut(frame);
      panel.widenRequest$.emit(760);
      settle();
      const wide = drawnAt(frame);
      frame.instance.applyPanelBox(element(frame), wide.left - 100, wide.top + 100, wide.width, wide.height);

      panel.widenRequest$.emit(null);
      settle();

      expect(drawnAt(frame)).toEqual({ left: wide.left - 100, top: wide.top + 100, width: 360, height: 420 });
    });

    it('stays where something has moved it since it was drawn in, once the column goes', () => {
      const { frame } = openFrame('memo');
      dockStandIns({ right: 600 });
      settle();
      const moved = { ...FLOATING, left: 240 };
      frame.instance.applyPanelBox(element(frame), moved.left, moved.top, moved.width, moved.height);

      dockStandIns({});
      settle();

      expect(drawnAt(frame)).toEqual(moved);
    });

    /** Stands a toolbar floating over the table in this box, spread with the other tools; answers how to take it away. */
    function floatToolbar(box: DOMRect): () => void {
      const spread = TestBed.inject(TableToolSpread);
      const bar = document.createElement('div');
      bar.setAttribute(TOOLBAR_ATTRIBUTE, '');
      Object.defineProperty(bar, 'offsetWidth', { value: box.width });
      Object.defineProperty(bar, 'offsetHeight', { value: box.height });
      vi.spyOn(bar, 'getBoundingClientRect').mockReturnValue(box);
      document.body.append(bar);
      const letGo = spread.register(bar);
      spread.spread();
      settle();
      return () => {
        letGo();
        bar.remove();
        spread.spread();
        settle();
      };
    }

    it('is drawn down below a toolbar floating over its bar, and back up once the toolbar is gone', () => {
      const { frame } = openFrame('memo', { left: 400, top: 100, width: 360, height: 420 });

      const takeAway = floatToolbar(new DOMRect(300, 80, 600, 46));

      expect(drawnAt(frame).top).toBe(80 + 46 + 8);

      takeAway();

      expect(drawnAt(frame).top).toBe(100);
    });

    it('is left where a hand carries it while a toolbar comes to float over where it stood, and stays where it is let go of', () => {
      const { frame } = openFrame('memo', { left: 400, top: 100, width: 360, height: 420 });
      const carried = frame.instance as unknown as Carried;
      carried.onFrameDragStart({ target: barOf(frame), clientX: 500, clientY: 110 } as unknown as MouseEvent);
      element(frame).style.top = '300px';

      const takeAway = floatToolbar(new DOMRect(300, 80, 600, 46));

      expect(drawnAt(frame).top).toBe(300);

      carried.onFrameDragEnd();
      settle();

      expect(drawnAt(frame).top).toBe(300);
      takeAway();
    });

    it('is drawn down below a toolbar floating over its bar from where a hand lets go of it', () => {
      const { frame } = openFrame('memo', { left: 400, top: 300, width: 360, height: 420 });
      const takeAway = floatToolbar(new DOMRect(300, 80, 600, 46));
      const carried = frame.instance as unknown as Carried;
      carried.onFrameDragStart({ target: barOf(frame), clientX: 500, clientY: 310 } as unknown as MouseEvent);
      element(frame).style.top = '90px';

      carried.onFrameDragEnd();
      settle();

      expect(drawnAt(frame).top).toBe(80 + 46 + 8);
      takeAway();
    });

    it('is drawn as tall as the table’s part of the screen where it is taller, its bar at the top of it', () => {
      dockStandIns({ top: 200, bottom: 200 });
      settle();

      const { frame } = openFrame('memo', { left: 400, top: 20, width: 360, height: 700 });

      expect(drawnAt(frame).top).toBe(dock.tableRange().top);
      expect(drawnAt(frame).height).toBe(dock.tableRange().height);
    });

    describe('larger than the room the table leaves it', () => {
      const WIDE: PanelBox = { left: 100, top: 120, width: 900, height: 420 };

      function openWide() {
        const { frame } = openFrame('memo', WIDE);
        laidOut(frame);
        dockStandIns({ right: 600 });
        settle();
        return frame;
      }

      it('is drawn as wide as the room, keeping the size it was left, and as large again once the column goes', () => {
        const frame = openWide();
        const range = dock.tableRange();

        expect(drawnAt(frame)).toEqual({ ...WIDE, left: range.left, width: range.width });
        expect(frame.instance.restingBox().width).toBe(WIDE.width);

        dockStandIns({});
        settle();

        expect(drawnAt(frame)).toEqual(WIDE);
      });

      it('unfolds to the height it was left rather than the one the room draws it at', () => {
        const tall: PanelBox = { left: 400, top: 20, width: 360, height: 700 };
        const { frame } = openFrame('memo', tall);
        laidOut(frame);
        dockStandIns({ top: 200, bottom: 200 });
        settle();

        frame.instance.toggleMinimize();
        settle();
        frame.instance.toggleMinimize();
        settle();

        expect(frame.instance.restingBox().height).toBe(tall.height);
        expect(drawnAt(frame).height).toBe(dock.tableRange().height);
      });

      it('comes back from filling the screen to the size it was left', () => {
        const frame = openWide();

        frame.instance.toggleFullScreen();
        settle();
        frame.instance.toggleFullScreen();
        settle();

        expect(frame.instance.restingBox().width).toBe(WIDE.width);
        expect(drawnAt(frame).width).toBe(dock.tableRange().width);
      });

      it('keeps the size it was left on the side a resize did not drag', () => {
        const frame = openWide();

        element(frame).style.height = '300px';
        frame.instance.onPanelResizeEnd();
        settle();

        expect(frame.instance.restingBox()).toMatchObject({ width: WIDE.width, height: 300 });
      });
    });
  });

  describe('where a frame stands among the panels as it fills the screen and comes back', () => {
    function compact(narrow: boolean): void {
      (TestBed.inject(ViewportService) as unknown as { _isCompact: { set(value: boolean): void } })._isCompact.set(
        narrow
      );
      settle();
    }

    it('comes back from filling the screen where it stood among the panels that float, over the docked ones', () => {
      const docked = dockedLeft();
      const behind = openFrame('Sheet');
      const front = openFrame('Note');
      front.panel.bringForward();
      const before = Number(zOf(front.frame));
      expect(before).toBeGreaterThan(Number(zOf(behind.frame)));

      front.frame.instance.toggleFullScreen();
      settle();
      expect(zOf(front.frame)).toBe('201');
      front.frame.instance.toggleFullScreen();
      settle();

      expect(Number(zOf(front.frame))).toBe(before);
      expect(Number(zOf(front.frame))).toBeGreaterThan(Number(zOf(behind.frame)));
      expect(zOf(docked.frame)).toBe('0');
    });

    it('keeps the panels where they stood among each other, and the docked ones on their layer, through a narrow screen', () => {
      const docked = dockedLeft();
      const first = openFrame('Sheet');
      const second = openFrame('Note');
      first.panel.bringForward();
      const order = [zOf(docked.frame), zOf(first.frame), zOf(second.frame)];
      expect(Number(order[1])).toBeGreaterThan(Number(order[2]));

      compact(true);
      for (const frame of [docked.frame, first.frame, second.frame]) {
        expect(Number(zOf(frame))).toBeGreaterThanOrEqual(Z_FILLED_PANEL);
      }
      compact(false);

      expect([zOf(docked.frame), zOf(first.frame), zOf(second.frame)]).toEqual(order);
      expect(element(docked.frame).getAttribute('data-z-layer')).toBe('0');
    });

    it('stands over the toolbars and the menu while it fills the screen, and numbers the panels that float from one again as they stand once it stops', () => {
      const docked = dockedLeft();
      const first = openFrame('Sheet');
      const second = openFrame('Note');
      const third = openFrame('Dice');

      first.frame.instance.toggleFullScreen();
      settle();
      third.panel.bringForward();
      second.panel.bringForward();
      expect(Number(zOf(first.frame))).toBeGreaterThanOrEqual(Z_FILLED_PANEL);
      expect(Number(zOf(third.frame))).toBeGreaterThan(Number(zOf(first.frame)));
      expect(Number(zOf(second.frame))).toBeGreaterThan(Number(zOf(third.frame)));
      first.frame.instance.toggleFullScreen();
      settle();

      expect([zOf(first.frame), zOf(third.frame), zOf(second.frame)]).toEqual(['1', '2', '3']);
      expect(zOf(docked.frame)).toBe('0');
    });

    it('numbers the panels that float from one again as a frame filling the screen is closed', () => {
      const first = openFrame('Sheet');
      const second = openFrame('Note');
      first.frame.instance.toggleFullScreen();
      settle();
      second.panel.bringForward();
      expect(Number(zOf(second.frame))).toBeGreaterThan(Z_FILLED_PANEL);

      first.frame.destroy();
      settle();

      expect(zOf(second.frame)).toBe('1');
    });

    it('comes back from filling the screen in front of the panels that float once it came off its column meanwhile', () => {
      const docked = dockedLeft();
      const floating = openFrame('Sheet');
      docked.frame.instance.toggleFullScreen();
      settle();

      docked.frame.instance.undock();
      settle();
      docked.frame.instance.toggleFullScreen();
      settle();

      expect(element(docked.frame).hasAttribute('data-z-layer')).toBe(false);
      expect([zOf(floating.frame), zOf(docked.frame)]).toEqual(['1', '2']);
    });
  });

  describe('a panel that stands one at a time, opened again', () => {
    it('stays docked and is brought forward in its column, which keeps its width', () => {
      const panels = TestBed.inject(PanelService);
      panels.open(DockedPanelProbeComponent, { ...FLOATING, title: 'Roster', single: 'roster' });
      settle();
      const first = panels.standingPanels().at(-1)!;
      const frame = first.standingFrame!;
      frame.dockAt('left');
      dock.setColumnWidth('left', 420);
      settle();

      panels.open(DockedPanelProbeComponent, { ...FLOATING, title: 'Roster', single: 'roster' });
      settle();
      const again = panels.standingPanels().at(-1)!;

      expect(again).not.toBe(first);
      expect(first.isShow).toBe(false);
      expect(again.standingFrame).toBe(frame);
      expect(frame.frontPanel()).toBe(again);
      expect(frame.heldPanels()).toEqual([again]);
      expect(frame.docking()?.spot.side).toBe('left');
      expect(dock.columns().left).toBe(420);
      again.close();
      settle();
    });

    it('stays in the half of the column it stands in', () => {
      const chat = dockedLeft();
      const panels = TestBed.inject(PanelService);
      panels.open(DockedPanelProbeComponent, { ...FLOATING, title: 'Roster', single: 'roster' });
      settle();
      const frame = panels.standingPanels().at(-1)!.standingFrame!;
      frame.dockAt({ side: 'left', place: 1 });
      settle();

      panels.open(DockedPanelProbeComponent, { ...FLOATING, title: 'Roster', single: 'roster' });
      settle();

      expect(panels.standingPanels().at(-1)!.standingFrame).toBe(frame);
      expect(drawnAt(chat.frame)).toEqual(inLeftColumn(0, ISLAND_HEIGHT / 2));
      expect(frame.restingBox()).toEqual(inLeftColumn(ISLAND_HEIGHT / 2, ISLAND_HEIGHT));
      panels.standingPanels().at(-1)!.close();
      settle();
    });
  });
});
