import { ChangeDetectionStrategy, Component, signal, type TemplateRef, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import {
  type ContextMenuAction,
  type ContextMenuOpenOptions,
  ContextMenuService,
} from '@axe/application/ui/context-menu.service';
import { OverlayModeService } from '@axe/application/ui/overlay-mode.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import type { DockToolFold } from '@axe/application/ui/panel-dock-driver';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { WidgetLayoutService } from '@axe/application/ui/widget-layout.service';
import { DOCK_COLUMN_LEAST_PX, DOCK_ISLAND_GAP_PX, DOCK_SLOT_LEAST_PX, dockMarkBox } from '@axe/domain/ui/panel-dock';
import { DOCKING_PROVIDERS, dockingAtHand, dockStandIns } from '@axe/testing/docked-stand-ins';
import { PanelDocker } from '@axe/ui/components/panel-dock-layer/panel-docker';
import { DraggableDirective } from '@axe/ui/directives/draggable.directive';
import {
  DOCK_FOLDED_ATTRIBUTE,
  DOCK_HEAD_ATTRIBUTE,
  DOCKED_TOOL_ATTRIBUTE,
  type DockToolHead,
  type DockToolSpread,
  ToolDockDirective,
} from '@axe/ui/directives/tool-dock.directive';
import { WidgetPlaceDirective } from '@axe/ui/directives/widget-place.directive';
import { Z_DOCKED_TOOL_FORWARD } from '@axe/ui/z-layers';

const SCREEN = { width: 1280, height: 800 };
const TOOL = { width: 64, height: 44 };
const FLOATING = { left: 300, top: 60 };

/** How far the island of each edge stands in from the edge of the screen. */
const GAP = DOCK_ISLAND_GAP_PX;

@Component({
  imports: [DraggableDirective, WidgetPlaceDirective, ToolDockDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (shown()) {
      <div
        class="fixed top-0 left-0"
        style="z-index: 100"
        appDraggable
        [attr.data-window-stack]="stacked() ? '' : null"
        [appWidgetPlace]="'probe'"
        [widgetFallback]="fallback"
        appToolDock="probe"
        [toolDock.enabled]="enabled()"
        [toolDock.ownMenu]="ownMenu()"
        [toolDock.head]="head()"
        [toolDock.fold]="fold()"
        [toolDock.spread]="spread()"
      >
        <ng-template #foot><span data-testid="own-foot">1 2 3</span></ng-template>
        <button type="button">control</button>
        <input type="text" />
      </div>
    }
  `,
})
class HostComponent {
  readonly shown = signal(true);
  readonly stacked = signal(false);
  readonly enabled = signal(true);
  readonly ownMenu = signal(false);
  readonly head = signal<DockToolHead | null>(null);
  readonly fold = signal<DockToolFold | null>(null);
  readonly spread = signal<DockToolSpread | null>(null);
  readonly foot = viewChild<TemplateRef<unknown>>('foot');
  readonly fallback = () => FLOATING;
}

/** A tool whose name is bound, so it is written only as the screen is first drawn and not as it is made. */
@Component({
  imports: [DraggableDirective, ToolDockDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div appDraggable [appToolDock]="name"></div>`,
})
class BoundNameHostComponent {
  readonly name = 'bound';
}

/** What a docked tool's right click and the menu of its head offer at the left: the other edges, and the way back. */
const DOCKED_LEFT_ENTRIES = ['ui.panel.dockRight', 'ui.panel.dockTop', 'ui.panel.dockBottom', 'ui.panel.undock'];

describe('ToolDockDirective', () => {
  const compact = signal(false);
  let fixture: ComponentFixture<HostComponent>;
  let dock: PanelDockService;
  let opened: ContextMenuAction[] | null;
  let openedAt: unknown;
  let openedFor: ContextMenuOpenOptions | null;
  let primed: { x: number; y: number } | null;

  beforeEach(async () => {
    localStorage.removeItem('ui-widget-layout');
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(SCREEN.width);
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(SCREEN.height);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(TOOL.width);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(TOOL.height);
    opened = null;
    openedAt = null;
    openedFor = null;
    primed = null;
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [
        ...DOCKING_PROVIDERS,
        { provide: TRANSLATE_FN, useValue: (key: string) => key },
        { provide: ViewportService, useValue: { isCompact: compact } },
        { provide: OverlayModeService, useValue: { active: signal(false) } },
        {
          provide: ContextMenuService,
          useValue: {
            open: (at: unknown, actions: ContextMenuAction[], _title?: string, options?: ContextMenuOpenOptions) => {
              opened = actions;
              openedAt = at;
              openedFor = options ?? null;
            },
          },
        },
        {
          provide: PointerDeviceService,
          useValue: {
            isAllowedToOpenContextMenu: true,
            pointers: [{ x: 0, y: 0, z: 0, identifier: -1 }],
            primeForContextMenu: (x: number, y: number) => (primed = { x, y }),
          },
        },
      ],
    });
    dock = TestBed.inject(PanelDockService);
    await dockingAtHand();
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    compact.set(false);
    localStorage.removeItem('ui-widget-layout');
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  function tool(): HTMLElement {
    return fixture.nativeElement.querySelector('[appToolDock]');
  }

  function directives(): { drag: DraggableDirective; toolDock: ToolDockDirective } {
    const found = fixture.debugElement.query(By.directive(ToolDockDirective));
    return { drag: found.injector.get(DraggableDirective), toolDock: found.injector.get(ToolDockDirective) };
  }

  function at(x: number, y: number): MouseEvent {
    return new MouseEvent('mousemove', { clientX: x, clientY: y });
  }

  /** Takes hold of the tool at one point, carries it through the others, and lets go of it at the last. */
  async function carry(from: { x: number; y: number }, ...through: { x: number; y: number }[]): Promise<void> {
    const { drag } = directives();
    drag.onstart.emit(at(from.x, from.y));
    for (const point of through) drag.onmove.emit(at(point.x, point.y));
    const last = through.at(-1) ?? from;
    drag.onend.emit(at(last.x, last.y));
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function dockedAt(point: { x: number; y: number }): Promise<void> {
    await carry({ x: FLOATING.left + 10, y: FLOATING.top + 10 }, point);
  }

  it('joins the tools that may be docked only once the name it is told by is written', () => {
    const named = () => dock.tools().map((tool) => tool.toolName());
    const bound = TestBed.createComponent(BoundNameHostComponent);

    expect(named()).toEqual(['probe']);

    bound.detectChanges();

    expect(named()).toEqual(['probe', 'bound']);

    bound.destroy();

    expect(named()).toEqual(['probe']);
  });

  it('docks the tool in a column of its own as wide as it is, on its island, behind the panels that float', async () => {
    await dockedAt({ x: 4, y: 400 });

    expect(dock.columns()).toEqual({ left: TOOL.width, right: 0, top: 0, bottom: 0 });
    expect(tool().style.left).toBe(`${GAP}px`);
    expect(tool().style.top).toBe(`${GAP}px`);
    expect(tool().style.width).toBe(`${TOOL.width}px`);
    expect(tool().getAttribute(DOCKED_TOOL_ATTRIBUTE)).toBe('left');
    expect(tool().style.getPropertyValue('--axe-tool-layer')).toBe('100');
  });

  it('keeps for a tool stacked with the panels the layer over every one of them to come forward at, not its number among them', async () => {
    fixture.componentInstance.stacked.set(true);
    TestBed.tick();

    await dockedAt({ x: 4, y: 400 });

    expect(tool().getAttribute(DOCKED_TOOL_ATTRIBUTE)).toBe('left');
    expect(tool().style.getPropertyValue('--axe-tool-layer')).toBe(`${Z_DOCKED_TOOL_FORWARD}`);
  });

  it('moves a tool nudged where it was taken up in the mark at the middle of the top, as a toolbar at home there is, and docks one carried into it', async () => {
    const top = dockMarkBox('top', SCREEN);
    const inMark = { x: top.left + top.width / 2, y: top.top + top.height / 2 };

    await carry(inMark, { x: inMark.x + 6, y: inMark.y + 2 });
    expect(directives().toolDock.docking()).toBeNull();

    await carry({ x: FLOATING.left + 10, y: FLOATING.top + 10 }, inMark);
    expect(directives().toolDock.docking()?.spot.side).toBe('top');
  });

  it('docks the tool in a band as high as it is laid out, at its own width from the left', async () => {
    await dockedAt({ x: 640, y: SCREEN.height - 4 });

    expect(dock.columns()).toEqual({ left: 0, right: 0, top: 0, bottom: TOOL.height });
    expect(tool().style.top).toBe(`${SCREEN.height - GAP - TOOL.height}px`);
    expect(tool().style.left).toBe(`${GAP}px`);
    expect(tool().style.width).toBe('');
  });

  it('spreads a tool that asks for it over the width its band has to spare, up to the most it makes use of', async () => {
    fixture.componentInstance.spread.set({ least: 500, most: 900 });
    await dockedAt({ x: 640, y: SCREEN.height - 4 });
    const { toolDock } = directives();

    expect([toolDock.toolWidth(), toolDock.spreadsTo()]).toEqual([500, 900]);
    expect(tool().style.width).toBe('900px');

    fixture.componentInstance.spread.set({ least: 500, most: 5000 });
    fixture.detectChanges();
    TestBed.tick();
    expect(tool().style.width).toBe(`${SCREEN.width - 2 * GAP}px`);
    // However wide it is drawn, it asks the band for no more than its least: it would never give any back.
    expect(toolDock.toolWidth()).toBe(500);
  });

  it('spreads no tool down a column, nor one folded away to its head', async () => {
    fixture.componentInstance.spread.set({ least: 500, most: 900 });
    fixture.componentInstance.head.set({ icon: 'schedule', label: 'app.fab.clock' });
    fixture.detectChanges();
    await dockedAt({ x: 640, y: SCREEN.height - 4 });
    const { toolDock } = directives();
    expect(tool().style.width).toBe(`${900 - 124}px`);

    toolDock.foldToHead(true);
    fixture.detectChanges();
    TestBed.tick();
    expect(toolDock.spreadsTo()).toBeNull();
    expect(tool().style.width).toBe('');

    toolDock.undock();
    fixture.detectChanges();
    await dockedAt({ x: 4, y: 400 });
    expect(toolDock.spreadsTo()).toBeNull();
  });

  it('stands the tool at its own width in the row of tools along the foot of a band holding a panel, the band as high as the panel and the row', async () => {
    dockStandIns({ bottom: 200 });
    await dockedAt({ x: 100, y: SCREEN.height - 4 });

    expect(dock.columns().bottom).toBe(200 + TOOL.height);
    expect(tool().style.left).toBe(`${GAP}px`);
    expect(tool().style.top).toBe(`${SCREEN.height - GAP - TOOL.height}px`);
    expect(tool().style.width).toBe('');
  });

  it('stands the tool beside a panel in its column as high as it is laid out, the column as wide as the panel', async () => {
    dockStandIns({ left: 300 });
    await dockedAt({ x: 4, y: 700 });

    expect(dock.columns().left).toBe(300);
    expect(tool().style.top).toBe(`${SCREEN.height - GAP - TOOL.height}px`);
    expect(tool().style.width).toBe('300px');
  });

  it('opens a column for a panel beside a tool as wide as a panel at the least', async () => {
    await dockedAt({ x: 4, y: 400 });
    dockStandIns({ left: 120 });

    expect(dock.columns().left).toBe(DOCK_COLUMN_LEAST_PX);
  });

  it('docks a tool beside the panels at an edge with no room left for it, running the edge on to be scrolled, and never into a panel as a tab', async () => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(SCREEN.height - DOCK_SLOT_LEAST_PX + 1);
    dockStandIns({ left: 300 });
    await dockedAt({ x: 4, y: 400 });
    directives().toolDock.redraw();

    expect(directives().toolDock.docking()?.spot.side).toBe('left');
    expect(dock.columns().left).toBe(300);
    expect(dock.dockedFrames().filter(({ spot }) => spot.side === 'left')).toHaveLength(2);
    expect(TestBed.inject(PanelDocker).scrolls().left.most).toBeGreaterThan(0);
  });

  it('pulls the tool off once it is dragged far enough, back at the size it floated at and on its own layer', async () => {
    await dockedAt({ x: 4, y: 400 });
    await carry({ x: 10, y: 10 }, { x: 12, y: 10 });

    expect(directives().toolDock.docking()).not.toBeNull();
    expect(tool().style.left).toBe(`${GAP}px`);

    await carry({ x: 10, y: 10 }, { x: 60, y: 10 });

    expect(directives().toolDock.docking()).toBeNull();
    expect(dock.columns().left).toBe(0);
    expect(tool().style.width).toBe('');
    expect(tool().hasAttribute(DOCKED_TOOL_ATTRIBUTE)).toBe(false);
    expect(tool().style.getPropertyValue('--axe-tool-layer')).toBe('');
  });

  it('offers the other edges and the way back from a right click on the bare ground of a docked tool, to a guest too', async () => {
    const floated = { left: tool().style.left, top: tool().style.top };
    await dockedAt({ x: 4, y: 400 });
    tool().dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));

    expect(opened?.map((entry) => entry.name)).toEqual(DOCKED_LEFT_ENTRIES);
    expect(openedFor).toEqual({ forGuests: true });

    opened?.[3].action?.();
    fixture.detectChanges();

    expect(directives().toolDock.docking()).toBeNull();
    expect({ left: tool().style.left, top: tool().style.top }).toEqual(floated);
  });

  it('moves a docked tool to another edge chosen from its right click, and back from there to where it floated', async () => {
    const floated = { left: tool().style.left, top: tool().style.top };
    await dockedAt({ x: 4, y: 400 });
    tool().dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    opened?.[0].action?.();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(directives().toolDock.docking()?.spot.side).toBe('right');
    expect(dock.columns()).toEqual({ left: 0, right: TOOL.width, top: 0, bottom: 0 });

    directives().toolDock.undock();
    fixture.detectChanges();

    expect({ left: tool().style.left, top: tool().style.top }).toEqual(floated);
  });

  it('leaves a right click on a control in a tool to that control and the browser', async () => {
    await dockedAt({ x: 4, y: 400 });

    for (const control of [tool().querySelector('button')!, tool().querySelector('input')!]) {
      const asked = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
      control.dispatchEvent(asked);
      expect(asked.defaultPrevented).toBe(false);
    }
    expect(opened).toBeNull();
  });

  it('leaves a right click to a tool with a menu of its own, which offers the way back itself', async () => {
    fixture.componentInstance.ownMenu.set(true);
    fixture.detectChanges();
    await dockedAt({ x: 4, y: 400 });
    tool().dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));

    expect(opened).toBeNull();
    expect(
      directives()
        .toolDock.menuEntries()
        .map((entry) => entry.name)
    ).toEqual(DOCKED_LEFT_ENTRIES);
  });

  it('offers every edge from a right click on a tool that floats, and docks it at the one chosen without carrying it', async () => {
    tool().dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));

    expect(opened?.map((entry) => entry.name)).toEqual([
      'ui.panel.dockLeft',
      'ui.panel.dockRight',
      'ui.panel.dockTop',
      'ui.panel.dockBottom',
    ]);

    opened?.[2].action?.();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(directives().toolDock.side()).toBe('top');
    expect(dock.columns()).toEqual({ left: 0, right: 0, top: TOOL.height, bottom: 0 });
  });

  it("offers the edges to a menu of the tool's own while it floats", () => {
    expect(
      directives()
        .toolDock.menuEntries()
        .map((entry) => entry.name)
    ).toEqual(['ui.panel.dockLeft', 'ui.panel.dockRight', 'ui.panel.dockTop', 'ui.panel.dockBottom']);
  });

  it('offers nothing from a right click on a tool that floats where it may not be docked', () => {
    compact.set(true);
    fixture.detectChanges();
    tool().dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));

    expect(opened).toBeNull();
    expect(directives().toolDock.menuEntries()).toEqual([]);
  });

  it('leaves its edge as it goes, and comes again where it floated', async () => {
    const floated = { left: tool().style.left, top: tool().style.top };
    await dockedAt({ x: 4, y: 400 });
    fixture.componentInstance.shown.set(false);
    fixture.detectChanges();

    expect(dock.columns().left).toBe(0);

    fixture.componentInstance.shown.set(true);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(directives().toolDock.docking()).toBeNull();
    expect({ left: tool().style.left, top: tool().style.top }).toEqual(floated);
  });

  it('comes off its edge where it was floating once it may not be docked any more', async () => {
    const floated = { left: tool().style.left, top: tool().style.top };
    await dockedAt({ x: 4, y: 400 });
    fixture.componentInstance.enabled.set(false);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(directives().toolDock.docking()).toBeNull();
    expect({ left: tool().style.left, top: tool().style.top }).toEqual(floated);
  });

  it('floats back inside a window narrowed past where it floated before it was docked', async () => {
    await dockedAt({ x: 4, y: 400 });
    const narrowed = 240;
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(narrowed);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const left = parseFloat(this.style.left) || 0;
      const top = parseFloat(this.style.top) || 0;
      return {
        left,
        top,
        right: left + TOOL.width,
        bottom: top + TOOL.height,
        width: TOOL.width,
        height: TOOL.height,
      } as DOMRect;
    });

    compact.set(true);
    fixture.detectChanges();
    await fixture.whenStable();

    expect({ left: tool().style.left, top: tool().style.top }).toEqual({
      left: `${narrowed - TOOL.width}px`,
      top: `${FLOATING.top}px`,
    });
  });

  it('floats where it was on a narrow screen, and stands docked again once the screen is wide', async () => {
    const floated = { left: tool().style.left, top: tool().style.top };
    await dockedAt({ x: 4, y: 400 });
    compact.set(true);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(directives().toolDock.docking()).not.toBeNull();
    expect({ left: tool().style.left, top: tool().style.top }).toEqual(floated);
    expect(tool().style.width).toBe('');
    expect(tool().hasAttribute(DOCKED_TOOL_ATTRIBUTE)).toBe(false);

    compact.set(false);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(tool().style.left).toBe(`${GAP}px`);
    expect(tool().getAttribute(DOCKED_TOOL_ATTRIBUTE)).toBe('left');
  });

  it('makes a column of tools alone as wide as the tool is laid out, following it as it changes', async () => {
    await dockedAt({ x: SCREEN.width - 4, y: 400 });

    expect(dock.columns().right).toBe(TOOL.width);
    expect(tool().style.left).toBe(`${SCREEN.width - GAP - TOOL.width}px`);

    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(56);
    directives().toolDock.redraw();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(dock.columns().right).toBe(56);
    expect(tool().style.left).toBe(`${SCREEN.width - GAP - 56}px`);
  });

  it('makes the tool as wide as its column, as wide as a panel beside it, and as wide as the tool once the panel goes', async () => {
    await dockedAt({ x: 4, y: 400 });
    dockStandIns({ left: 300 });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(tool().style.width).toBe('300px');

    dockStandIns({});
    fixture.detectChanges();
    await fixture.whenStable();

    expect(tool().style.width).toBe(`${TOOL.width}px`);
  });

  it('folds a tool with a fold of its own away for room by that fold, and unfolds it by that fold once it floats', async () => {
    const folded = signal(false);
    const forRoom = signal(false);
    fixture.componentInstance.fold.set({
      folded: () => folded() || forRoom(),
      foldedForRoom: () => forRoom() && !folded(),
      foldForRoom: (fold: boolean) => forRoom.set(fold),
    });
    fixture.detectChanges();
    const { toolDock } = directives();

    expect(toolDock.mayFoldForRoom()).toBe(false);
    await dockedAt({ x: 640, y: 4 });
    expect(toolDock.mayFoldForRoom()).toBe(true);

    toolDock.foldForRoom();

    expect(forRoom()).toBe(true);
    expect(toolDock.isFoldedForRoom()).toBe(true);
    expect(toolDock.mayFoldForRoom()).toBe(false);
    expect(toolDock.lengthBeforeRoom()).toBe(TOOL.width);

    toolDock.undock();
    fixture.detectChanges();

    expect(forRoom()).toBe(false);
  });

  it('leaves a tool whose own fold a hand folded as it is, unfolding nothing for room', async () => {
    const folded = signal(true);
    const foldForRoom = vi.fn();
    fixture.componentInstance.fold.set({ folded, foldedForRoom: () => false, foldForRoom });
    fixture.detectChanges();
    const { toolDock } = directives();
    await dockedAt({ x: 640, y: 4 });

    expect(toolDock.mayFoldForRoom()).toBe(false);
    toolDock.foldForRoom();
    toolDock.foldToHead(false);

    expect(foldForRoom).not.toHaveBeenCalled();
  });

  it('writes down no place for a widget let go of to be docked, nor moves it while it is docked', async () => {
    const layout = TestBed.inject(WidgetLayoutService);
    const before = layout.spotOf('probe');
    await dockedAt({ x: 4, y: 400 });

    expect(layout.spotOf('probe')).toEqual(before);

    dockStandIns({ right: 300 });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(tool().style.left).toBe(`${GAP}px`);
  });

  describe('drawn with a head', () => {
    let hidden: number;

    beforeEach(() => {
      hidden = 0;
      fixture.componentInstance.head.set({ icon: 'schedule', label: 'app.fab.clock', hide: () => hidden++ });
      fixture.detectChanges();
    });

    function head(): HTMLElement | null {
      return tool().querySelector('docked-tool-head');
    }

    function press(testId: 'docked-tool-fold' | 'docked-tool-menu'): void {
      head()!.querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`)!.click();
      fixture.detectChanges();
    }

    it('stands the head over the tool in a column, in room made before what it shows, and takes it away once it floats', async () => {
      expect(head()).toBeNull();

      await dockedAt({ x: 4, y: 400 });

      expect(tool().firstElementChild).toBe(head());
      expect(tool().getAttribute(DOCK_HEAD_ATTRIBUTE)).toBe('column');
      expect(tool().style.paddingTop).toBe('30px');
      expect(head()!.querySelector('[data-testid="docked-tool-head-name"]')!.textContent!.trim()).toBe('時計');

      directives().toolDock.undock();
      fixture.detectChanges();

      expect(head()).toBeNull();
      expect(tool().hasAttribute(DOCK_HEAD_ATTRIBUTE)).toBe(false);
      expect(tool().style.paddingTop).toBe('');
    });

    it('stands the head at the left of the tool in a band', async () => {
      await dockedAt({ x: 640, y: SCREEN.height - 4 });

      expect(tool().getAttribute(DOCK_HEAD_ATTRIBUTE)).toBe('band');
      expect(tool().style.paddingLeft).toBe('124px');
      expect(tool().style.paddingTop).toBe('');
    });

    it('puts the buttons and the row a tool has for its head in a band there, as wide as they ask, and not in a column', async () => {
      let pressed = 0;
      const locked = signal(false);
      const controls = () => [
        { icon: locked() ? 'lock' : 'lock_open', label: '固定', active: locked(), press: () => pressed++ },
      ];
      const band = { width: 160, controls, foot: () => fixture.componentInstance.foot() };
      fixture.componentInstance.head.set({ icon: 'apps', label: 'app.fab.clock', band });
      await dockedAt({ x: 640, y: SCREEN.height - 4 });
      fixture.detectChanges();
      const own = () => head()!.querySelector('[data-testid="own-foot"]');
      const button = () => head()!.querySelector<HTMLButtonElement>('[aria-label="固定"]')!;

      expect(tool().style.paddingLeft).toBe('160px');
      expect(own()).not.toBeNull();
      button().click();
      expect(pressed).toBe(1);
      locked.set(true);
      TestBed.tick();
      expect(button().textContent?.trim()).toBe('lock');

      directives().toolDock.undock();
      fixture.detectChanges();
      await dockedAt({ x: 4, y: 400 });
      expect(own()).toBeNull();
      expect(button()).toBeNull();
    });

    it('folds the tool away to its head and back, as is remembered, and unfolds it once it floats', async () => {
      const { toolDock } = directives();
      await dockedAt({ x: 4, y: 400 });
      press('docked-tool-fold');

      expect(tool().getAttribute(DOCK_FOLDED_ATTRIBUTE)).toBe('column');
      expect(toolDock.isHeadFolded()).toBe(true);
      expect(head()!.querySelector('[data-testid="docked-tool-fold"]')!.getAttribute('aria-expanded')).toBe('false');

      press('docked-tool-fold');

      expect(tool().hasAttribute(DOCK_FOLDED_ATTRIBUTE)).toBe(false);
      expect(toolDock.isHeadFolded()).toBe(false);

      toolDock.foldToHead(true);
      toolDock.undock();
      fixture.detectChanges();

      expect(tool().hasAttribute(DOCK_FOLDED_ATTRIBUTE)).toBe(false);
      expect(toolDock.isHeadFolded()).toBe(false);
    });

    it('is laid out as it is drawn only once it is measured after it is docked, folded or unfolded', async () => {
      const { toolDock } = directives();
      await fixture.whenStable();
      expect(toolDock.isLaidOutAsDrawn()).toBe(true);

      await dockedAt({ x: 4, y: 400 });
      expect(toolDock.isLaidOutAsDrawn()).toBe(true);

      toolDock.foldToHead(true);
      expect(toolDock.isLaidOutAsDrawn()).toBe(false);

      fixture.detectChanges();
      await fixture.whenStable();
      expect(toolDock.isLaidOutAsDrawn()).toBe(true);

      toolDock.foldToHead(false);
      expect(toolDock.isLaidOutAsDrawn()).toBe(false);

      fixture.detectChanges();
      await fixture.whenStable();
      expect(toolDock.isLaidOutAsDrawn()).toBe(true);
    });

    it('folds the tool away to its head for room, as is not remembered, and unfolds it for a hand that folds it', async () => {
      const { toolDock } = directives();
      expect(toolDock.mayFoldForRoom()).toBe(false);
      await dockedAt({ x: 4, y: 400 });
      expect(toolDock.mayFoldForRoom()).toBe(true);

      toolDock.foldForRoom();
      fixture.detectChanges();

      expect(tool().getAttribute(DOCK_FOLDED_ATTRIBUTE)).toBe('column');
      expect(toolDock.isFoldedForRoom()).toBe(true);
      expect(toolDock.isHeadFolded()).toBe(false);
      expect(toolDock.mayFoldForRoom()).toBe(false);
      expect(toolDock.lengthBeforeRoom()).toBe(TOOL.height);

      press('docked-tool-fold');

      expect(tool().hasAttribute(DOCK_FOLDED_ATTRIBUTE)).toBe(false);
      expect(toolDock.isFoldedForRoom()).toBe(false);

      press('docked-tool-fold');

      expect(toolDock.isFoldedForRoom()).toBe(false);
      expect(toolDock.isHeadFolded()).toBe(true);
      expect(toolDock.mayFoldForRoom()).toBe(false);
    });

    it('unfolds a tool folded for room as the room is freed, and once it floats', async () => {
      const { toolDock } = directives();
      await dockedAt({ x: 4, y: 400 });
      toolDock.foldForRoom();
      toolDock.foldToHead(false);
      fixture.detectChanges();

      expect(tool().hasAttribute(DOCK_FOLDED_ATTRIBUTE)).toBe(false);
      expect(toolDock.isFoldedForRoom()).toBe(false);

      toolDock.foldForRoom();
      toolDock.undock();
      fixture.detectChanges();

      expect(tool().hasAttribute(DOCK_FOLDED_ATTRIBUTE)).toBe(false);
      expect(toolDock.isFoldedForRoom()).toBe(false);
    });

    it('never tells a tool that comes unfolded anew folded, so it is not remembered so', async () => {
      fixture.componentInstance.head.set({ icon: 'how_to_vote', label: 'feature.vote.vote', unfoldsAnew: true });
      fixture.detectChanges();
      await dockedAt({ x: 4, y: 400 });
      press('docked-tool-fold');

      expect(tool().getAttribute(DOCK_FOLDED_ATTRIBUTE)).toBe('column');
      expect(directives().toolDock.isHeadFolded()).toBe(false);
    });

    it('offers the other edges, the way back and hiding from the menu of its head, hung from its button', async () => {
      await dockedAt({ x: 4, y: 400 });
      press('docked-tool-menu');

      expect(opened?.map((entry) => entry.name)).toEqual([...DOCKED_LEFT_ENTRIES, 'ui.panel.hideTool']);
      expect(openedAt).toEqual({ x: 0, y: 0 });
      expect(openedFor).toEqual({ forGuests: true });

      opened?.[4].action?.();

      expect(hidden).toBe(1);
    });

    it("opens the tool's own menu from its head where it has one, as a right click held still at the button", async () => {
      fixture.componentInstance.ownMenu.set(true);
      fixture.detectChanges();
      await dockedAt({ x: 4, y: 400 });
      const asked: MouseEvent[] = [];
      tool().addEventListener('contextmenu', (event) => asked.push(event));
      press('docked-tool-menu');

      expect(asked).toHaveLength(1);
      expect(asked[0].target).toBe(tool());
      expect(primed).toEqual({ x: 0, y: 0 });
      expect(opened).toBeNull();
    });

    it('takes no part of the room made for a head once the tool has none', async () => {
      await dockedAt({ x: 4, y: 400 });
      fixture.componentInstance.head.set(null);
      fixture.detectChanges();

      expect(head()).toBeNull();
      expect(tool().style.paddingTop).toBe('');
    });
  });
});
