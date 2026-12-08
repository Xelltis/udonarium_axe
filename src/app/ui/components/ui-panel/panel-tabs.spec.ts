import {
  ChangeDetectionStrategy,
  Component,
  ComponentRef,
  DebugElement,
  DestroyRef,
  getDebugNode,
  inject,
  viewChild,
  ViewContainerRef,
  WritableSignal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { PANEL_FRAME_COMPONENT } from '@axe/application/ui/overlay-components';
import { OverlayLayers } from '@axe/application/ui/overlay-layers';
import { PanelService } from '@axe/application/ui/panel.service';
import { PanelDragService } from '@axe/application/ui/panel-drag.service';
import { PanelTransparencyService } from '@axe/application/ui/panel-transparency.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { UIPanelComponent } from '@axe/ui/components/ui-panel/ui-panel.component';
import { DraggableDirective } from '@axe/ui/directives/draggable.directive';

@Component({
  standalone: true,
  selector: 'tabbed-panel-probe',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<span class="probe"></span>',
})
class TabbedPanelProbeComponent {
  readonly panel = inject(PanelService);
  gone = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.gone = true));
  }
}

@Component({
  standalone: true,
  selector: 'panel-tabs-test-host',
  changeDetection: ChangeDetectionStrategy.Eager,
  template: '<ng-template #layer></ng-template>',
  providers: [{ provide: PANEL_FRAME_COMPONENT, useValue: UIPanelComponent }],
})
class PanelTabsTestHostComponent {
  readonly layer = viewChild.required('layer', { read: ViewContainerRef });
}

describe('a frame holding more than one panel', () => {
  let host: ComponentFixture<PanelTabsTestHostComponent>;
  let layer: ViewContainerRef;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PanelTabsTestHostComponent, UIPanelComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();

    host = TestBed.createComponent(PanelTabsTestHostComponent);
    host.detectChanges();
    layer = host.componentInstance.layer();
    TestBed.inject(OverlayLayers).main = layer;
  });

  afterEach(() => {
    host.destroy();
  });

  function openFrame(title: string): {
    frame: ComponentRef<UIPanelComponent>;
    panel: PanelService;
    body: ComponentRef<TabbedPanelProbeComponent>;
  } {
    const frame = layer.createComponent(UIPanelComponent, { index: layer.length, injector: layer.injector });
    const panel = frame.injector.get(PanelService);
    frame.instance.claimSelf(frame);
    const body = frame.instance.openTab(TabbedPanelProbeComponent, panel);
    panel.attachTo(frame.instance);
    frame.setInput('title', title);
    host.detectChanges();
    return { frame, panel, body };
  }

  /** Folds the second panel into the first, the way dropping one bar on another will. */
  function fold(
    into: ComponentRef<UIPanelComponent>,
    from: { frame: ComponentRef<UIPanelComponent>; panel: PanelService }
  ): void {
    into.instance.adoptTab(from.frame.instance.releaseTab(from.panel)!);
    from.frame.destroy();
    host.detectChanges();
  }

  function grounds(frame: ComponentRef<UIPanelComponent>): HTMLElement[] {
    return [...frame.location.nativeElement.querySelectorAll('panel-tab-slot > div')] as HTMLElement[];
  }

  function barOf(frame: ComponentRef<UIPanelComponent>): HTMLElement {
    return frame.location.nativeElement.querySelector('.bg-ui-titlebar') as HTMLElement;
  }

  /** Puts a frame's bar somewhere on the screen, which happy-dom does not lay out on its own. */
  function place(frame: ComponentRef<UIPanelComponent>, left: number, top: number): void {
    barOf(frame).getBoundingClientRect = () =>
      ({ left, top, right: left + 300, bottom: top + 28 }) as unknown as DOMRect;
  }

  /** Takes a frame by its bar, carries it to a point, and lets go. */
  function dragBar(frame: ComponentRef<UIPanelComponent>, to: { x: number; y: number }): void {
    const drag = frame.instance as unknown as {
      onFrameDragStart(event: MouseEvent): void;
      onFrameDragMove(event: MouseEvent): void;
      onFrameDragEnd(): void;
    };
    drag.onFrameDragStart({ target: barOf(frame) } as unknown as MouseEvent);
    drag.onFrameDragMove({ clientX: to.x, clientY: to.y } as MouseEvent);
    drag.onFrameDragEnd();
    host.detectChanges();
  }

  it('takes in a panel whose bar is dropped on it', () => {
    const first = openFrame('Chat');
    const second = openFrame('Sheet');
    place(first.frame, 0, 0);
    place(second.frame, 400, 0);

    dragBar(second.frame, { x: 20, y: 14 });

    expect(first.frame.instance.tabCount()).toBe(2);
    expect(second.body.instance.gone).toBe(false);
    expect(first.frame.location.nativeElement.textContent).toContain('Sheet');
  });

  it('lands a panel nowhere when the drag of its bar is given up over another, and forgets the drag', () => {
    const first = openFrame('Chat');
    const second = openFrame('Sheet');
    place(first.frame, 0, 0);
    place(second.frame, 400, 0);
    const drag = second.frame.instance as unknown as {
      onFrameDragStart(event: MouseEvent): void;
      onFrameDragMove(event: MouseEvent): void;
      onFrameDragEnd(): void;
    };
    drag.onFrameDragStart({ target: barOf(second.frame) } as unknown as MouseEvent);
    drag.onFrameDragMove({ clientX: 20, clientY: 14 } as MouseEvent);

    (getDebugNode(second.frame.location.nativeElement) as DebugElement)
      .query(By.directive(DraggableDirective))
      .triggerEventHandler('draggable.cancelled');
    drag.onFrameDragEnd();
    host.detectChanges();

    expect(TestBed.inject(PanelDragService).held()).toBeNull();
    expect(first.frame.instance.tabCount()).toBe(1);
    expect(second.frame.instance.tabCount()).toBe(1);
  });

  it('leaves a panel where it was let go of away from any bar', () => {
    const first = openFrame('Chat');
    const second = openFrame('Sheet');
    place(first.frame, 0, 0);
    place(second.frame, 400, 0);

    dragBar(second.frame, { x: 20, y: 400 });

    expect(first.frame.instance.tabCount()).toBe(1);
    expect(second.frame.instance.tabCount()).toBe(1);
  });

  it('takes in every panel a frame was holding', () => {
    const first = openFrame('Chat');
    const second = openFrame('Sheet');
    const third = openFrame('Palette');
    place(first.frame, 0, 0);
    place(second.frame, 400, 0);
    place(third.frame, 800, 0);
    dragBar(third.frame, { x: 420, y: 14 });

    place(second.frame, 400, 0);
    dragBar(second.frame, { x: 20, y: 14 });

    expect(first.frame.instance.tabCount()).toBe(3);
  });

  it('wears the name of the panel it is showing', () => {
    const first = openFrame('Chat');
    const second = openFrame('Sheet');

    fold(first.frame, second);
    expect(first.frame.location.nativeElement.textContent).toContain('Sheet');

    first.frame.instance.selectTab(0);
    host.detectChanges();

    expect(first.frame.location.nativeElement.textContent).toContain('Chat');
  });

  it('keeps the panel it is not showing standing, out of sight', () => {
    const first = openFrame('Chat');
    const second = openFrame('Sheet');

    fold(first.frame, second);

    expect(first.frame.instance.tabCount()).toBe(2);
    expect(first.body.instance.gone).toBe(false);
    expect(grounds(first.frame).map((ground) => ground.style.display)).toEqual(['none', '']);
  });

  it('shrinks every panel it holds along with itself', () => {
    const first = openFrame('Chat');
    const second = openFrame('Sheet');
    fold(first.frame, second);

    first.frame.instance.toggleMinimize();

    expect(first.panel.isMinimized()).toBe(true);
    expect(second.panel.isMinimized()).toBe(true);
  });

  it('puts one panel away without touching the rest', () => {
    const first = openFrame('Chat');
    const second = openFrame('Sheet');
    fold(first.frame, second);

    second.panel.close();
    host.detectChanges();

    expect(second.body.instance.gone).toBe(true);
    expect(first.body.instance.gone).toBe(false);
    expect(first.frame.instance.tabCount()).toBe(1);
  });

  it('goes with the last panel it held', () => {
    const first = openFrame('Chat');
    const second = openFrame('Sheet');
    fold(first.frame, second);
    let framesLeft = 2;
    first.frame.onDestroy(() => (framesLeft -= 1));

    second.panel.close();
    expect(framesLeft).toBe(2);

    first.panel.close();

    expect(framesLeft).toBe(1);
  });

  it('hands a panel out without taking it down', () => {
    const first = openFrame('Chat');
    const second = openFrame('Sheet');
    fold(first.frame, second);

    const handed = first.frame.instance.releaseTab(second.panel);

    expect(handed?.panel).toBe(second.panel);
    expect(second.body.instance.gone).toBe(false);
    expect(first.frame.instance.tabCount()).toBe(1);
  });

  it('names every panel it holds once it holds more than one', () => {
    const first = openFrame('Chat');
    const second = openFrame('Sheet');
    expect(first.frame.location.nativeElement.querySelector('[role="tablist"]')).toBeNull();

    fold(first.frame, second);

    const names = [...first.frame.location.nativeElement.querySelectorAll('[role="tab"] [data-panel-tab-name]')].map(
      (pill) => (pill as HTMLElement).textContent
    );
    expect(names).toEqual(['Chat', 'Sheet']);
  });

  it('moves the bodies down to make room for the names', () => {
    const first = openFrame('Chat');
    const second = openFrame('Sheet');

    fold(first.frame, second);

    // The bar's own height plus the row of names, rather than the sum written down as one number.
    expect(grounds(first.frame).map((ground) => ground.style.top)).toEqual(['calc(28px + 28px)', 'calc(28px + 28px)']);
  });

  it('shows the panel whose name was pressed', () => {
    const first = openFrame('Chat');
    const second = openFrame('Sheet');
    fold(first.frame, second);

    const pill = first.frame.location.nativeElement.querySelector('[data-testid="panel-tab-0"]') as HTMLElement;
    pill.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    host.detectChanges();

    expect(first.frame.instance.activeIndex()).toBe(0);
  });

  it('has a panel behind another tab seen when the panel asks to be brought forward', () => {
    const first = openFrame('Chat');
    const second = openFrame('Sheet');
    fold(first.frame, second);
    expect(first.frame.instance.activeIndex()).toBe(1);

    first.panel.bringForward();
    host.detectChanges();

    expect(first.frame.instance.activeIndex()).toBe(0);
  });

  it('unfolds a frame folded to its bar when a panel in it asks to be brought forward', () => {
    const only = openFrame('Chat');
    only.frame.instance.toggleMinimize();
    host.detectChanges();
    expect(only.frame.instance.isMinimized()).toBe(true);

    only.panel.bringForward();
    host.detectChanges();

    expect(only.frame.instance.isMinimized()).toBe(false);
  });

  it('stands over the frames opened after it once a panel in it asks to be brought forward', () => {
    const first = openFrame('Chat');
    const second = openFrame('Sheet');
    const zOf = (frame: ComponentRef<UIPanelComponent>) =>
      Number((frame.location.nativeElement.querySelector('[data-testid="ui-panel"]') as HTMLElement).style.zIndex);
    expect(zOf(second.frame)).toBeGreaterThan(zOf(first.frame));

    first.panel.bringForward();

    expect(zOf(first.frame)).toBeGreaterThan(zOf(second.frame));
  });

  it('puts away the panel whose name was cleared', () => {
    const first = openFrame('Chat');
    const second = openFrame('Sheet');
    fold(first.frame, second);

    const clear = first.frame.location.nativeElement.querySelector('[data-testid="panel-tab-clear-1"]') as HTMLElement;
    clear.click();
    host.detectChanges();

    expect(second.body.instance.gone).toBe(true);
    expect(first.frame.instance.tabCount()).toBe(1);
  });

  /** Carries a name out of the row and lets go of it somewhere on the screen. */
  function dragTabOut(frame: ComponentRef<UIPanelComponent>, index: number, to: { x: number; y: number }): void {
    const strip = frame.instance as unknown as {
      onTabGrabbed(): void;
      onTabDragged(at: { x: number; y: number }): void;
      onTabTakenOut(taken: { index: number; x: number; y: number }): void;
    };
    strip.onTabGrabbed();
    strip.onTabDragged(to);
    strip.onTabTakenOut({ index, ...to });
    host.detectChanges();
  }

  it('stands a panel dragged out of the row in a frame of its own', () => {
    const first = openFrame('Chat');
    const second = openFrame('Sheet');
    place(first.frame, 0, 0);
    place(second.frame, 400, 0);
    dragBar(second.frame, { x: 20, y: 14 });

    dragTabOut(first.frame, 1, { x: 600, y: 300 });

    expect(first.frame.instance.tabCount()).toBe(1);
    expect(second.body.instance.gone).toBe(false);
    expect(second.panel.isShow).toBe(true);
  });

  it('stands a panel pulled out of the row of a turned frame in a frame turned as that one, its bar under the pointer', () => {
    const first = openFrame('Chat');
    const second = openFrame('Sheet');
    second.frame.setInput('width', 300);
    second.frame.setInput('height', 200);
    host.detectChanges();
    place(first.frame, 0, 0);
    place(second.frame, 400, 0);
    dragBar(second.frame, { x: 20, y: 14 });
    first.frame.instance.rotatePanelClockwise();
    host.detectChanges();

    dragTabOut(first.frame, 1, { x: 600, y: 300 });

    const frame = second.panel.standingFrame!;
    expect(frame).not.toBe(first.frame.instance);
    expect(frame.pose().rotation).toBe(90);
    expect(frame.pose().box).toEqual({ left: 364, top: 200, width: 300, height: 200 });
  });

  it('keeps a panel in a window of its own in the frame it stands in there, offering nothing to land on', () => {
    const first = openFrame('Chat');
    const second = openFrame('Sheet');
    place(first.frame, 0, 0);
    place(second.frame, 400, 0);
    dragBar(second.frame, { x: 20, y: 14 });
    first.panel.windowed.set(true);
    second.panel.windowed.set(true);
    const third = openFrame('Notes');
    place(third.frame, 700, 0);
    const standing = layer.length;
    const strip = first.frame.instance as unknown as {
      onTabGrabbed(index: number): void;
      onTabDragged(at: { x: number; y: number }): void;
      onTabTakenOut(taken: { index: number; x: number; y: number }): void;
    };

    strip.onTabGrabbed(1);
    expect(TestBed.inject(PanelDragService).held()).toBeNull();
    strip.onTabDragged({ x: 720, y: 14 });
    strip.onTabTakenOut({ index: 1, x: 720, y: 14 });
    host.detectChanges();

    expect(first.frame.instance.tabCount()).toBe(2);
    expect(third.frame.instance.tabCount()).toBe(1);
    expect(layer.length).toBe(standing);
  });

  it('gives a panel back the size it had before it was folded in', () => {
    const first = openFrame('Chat');
    const second = openFrame('Sheet');
    // Both the input and where it lands, so the size holds whenever the frame's effect runs.
    second.frame.setInput('width', 760);
    second.frame.setInput('height', 500);
    second.panel.width = 760;
    second.panel.height = 500;
    place(first.frame, 0, 0);
    place(second.frame, 400, 0);
    dragBar(second.frame, { x: 20, y: 14 });

    const handed = first.frame.instance.releaseTab(second.panel);

    expect(handed?.box).toEqual({ width: 760, height: 500 });
  });

  it('takes the emptied frame away when its last panel is pulled out', () => {
    const first = openFrame('Chat');
    const second = openFrame('Sheet');
    place(first.frame, 0, 0);
    place(second.frame, 400, 0);
    dragBar(second.frame, { x: 20, y: 14 });
    let standing = 1;
    first.frame.onDestroy(() => (standing -= 1));

    dragTabOut(first.frame, 0, { x: 600, y: 300 });
    dragTabOut(first.frame, 0, { x: 700, y: 300 });

    expect(standing).toBe(0);
  });

  it('puts a name back in the order it was dropped in', () => {
    const first = openFrame('Chat');
    const second = openFrame('Sheet');
    place(first.frame, 0, 0);
    place(second.frame, 400, 0);
    dragBar(second.frame, { x: 20, y: 14 });
    const strip = first.frame.instance as unknown as { onTabMoved(move: { from: number; to: number }): void };

    strip.onTabMoved({ from: 1, to: 0 });
    host.detectChanges();

    const names = [...first.frame.location.nativeElement.querySelectorAll('[role="tab"] [data-panel-tab-name]')].map(
      (pill) => (pill as HTMLElement).textContent
    );
    expect(names).toEqual(['Sheet', 'Chat']);
    expect(first.frame.instance.activeIndex()).toBe(0);
  });

  it('fades by the kind of the panel it is showing, and writes it back there', () => {
    const first = openFrame('Chat');
    const second = openFrame('Sheet');
    first.panel.panelKind.set('chat-window');
    second.panel.panelKind.set('character-sheet');
    fold(first.frame, second);
    const transparency = TestBed.inject(PanelTransparencyService);

    first.frame.instance.selectTab(1);
    host.detectChanges();
    first.frame.instance.setTransparency(40);

    expect(transparency.valueOf('character-sheet')).toBe(40);
    expect(transparency.valueOf('chat-window')).toBe(0);
    expect(first.frame.instance.transparency()).toBe(40);

    first.frame.instance.selectTab(0);
    host.detectChanges();

    expect(first.frame.instance.transparency()).toBe(0);
  });

  it('folds every panel it holds away, not only the one in front', () => {
    const first = openFrame('Chat');
    const second = openFrame('Sheet');
    fold(first.frame, second);

    first.frame.instance.toggleMinimize();
    host.detectChanges();

    expect(grounds(first.frame).map((ground) => ground.style.display)).toEqual(['none', 'none']);

    first.frame.instance.selectTab(1);
    host.detectChanges();

    expect(grounds(first.frame).map((ground) => ground.style.display)).toEqual(['none', 'none']);
  });

  it('keeps the names up on a narrow screen, which is the only way to the panels behind', () => {
    const first = openFrame('Chat');
    const second = openFrame('Sheet');
    fold(first.frame, second);
    const viewport = TestBed.inject(ViewportService) as unknown as { _isCompact: WritableSignal<boolean> };

    viewport._isCompact.set(true);
    host.detectChanges();

    expect(first.frame.instance.showsTabs()).toBe(true);
  });

  it('lays out none of its panels narrow or low while it fills a small screen', () => {
    const first = openFrame('Chat');
    const second = openFrame('Sheet');
    fold(first.frame, second);
    const viewport = TestBed.inject(ViewportService) as unknown as { _isCompact: WritableSignal<boolean> };
    const filling = () => first.frame.instance.tabs().map((tab) => tab.slot.instance.fillsScreen());

    expect(filling()).toEqual([false, false]);

    viewport._isCompact.set(true);
    host.detectChanges();

    expect(filling()).toEqual([true, true]);
  });

  it('starts the body under the names, however tall the bar is', () => {
    const first = openFrame('Chat');
    const second = openFrame('Sheet');
    fold(first.frame, second);
    const viewport = TestBed.inject(ViewportService) as unknown as { _isCompact: WritableSignal<boolean> };
    const tops = () => grounds(first.frame).map((ground) => ground.style.top);

    expect(tops()).toEqual(['calc(28px + 28px)', 'calc(28px + 28px)']);

    viewport._isCompact.set(true);
    host.detectChanges();

    expect(tops()).toEqual([
      'calc(calc(2.75rem + env(safe-area-inset-top)) + 28px)',
      'calc(calc(2.75rem + env(safe-area-inset-top)) + 28px)',
    ]);
  });

  it('puts its tab names away while it is folded', () => {
    const first = openFrame('Chat');
    const second = openFrame('Sheet');
    fold(first.frame, second);
    expect(first.frame.instance.showsTabs()).toBe(true);

    first.frame.instance.toggleMinimize();
    host.detectChanges();

    expect(first.frame.instance.showsTabs()).toBe(false);
  });

  it('shrinks to content only when the panel it is showing asked for it', () => {
    const first = openFrame('Chat');
    const second = openFrame('Sheet');
    second.panel.minimizeToContent = true;
    fold(first.frame, second);

    first.frame.instance.selectTab(1);
    host.detectChanges();
    first.frame.instance.toggleMinimize();
    host.detectChanges();

    expect(first.frame.instance.contentMinimized).toBe(true);

    first.frame.instance.selectTab(0);
    host.detectChanges();

    expect(first.frame.instance.contentMinimized).toBe(true);
  });

  it('lets a panel shrunk to its content out once another frame takes it in, so it can ask again', () => {
    const first = openFrame('Chat');
    const second = openFrame('Inventory');
    second.panel.shrinkRequest$.emit(true);
    expect(second.panel.isShrunk()).toBe(true);

    fold(first.frame, second);

    expect(second.panel.isShrunk()).toBe(false);
    second.panel.shrinkRequest$.emit(true);
    expect(first.frame.instance.contentMinimized).toBe(true);
    expect(second.panel.isShrunk()).toBe(true);
  });

  it('lets itself out when a panel is dropped on it while it is shrunk to its content', () => {
    const first = openFrame('Inventory');
    const second = openFrame('Chat');
    first.panel.shrinkRequest$.emit(true);

    fold(first.frame, second);

    expect(first.frame.instance.contentMinimized).toBe(false);
    expect(first.panel.isShrunk()).toBe(false);
    expect(second.panel.isShrunk()).toBe(false);
  });

  it('folds a panel it takes in while it is folded to its bar', () => {
    const first = openFrame('Chat');
    const second = openFrame('Sheet');
    first.frame.instance.toggleMinimize();

    fold(first.frame, second);

    expect(second.panel.isMinimized()).toBe(true);
  });

  it('tells only the panel left in front that it is looked at, of several brought to the front in one go', async () => {
    const first = openFrame('Chat');
    const second = openFrame('Sheet');
    const third = openFrame('Dice');
    const woken: string[] = [];
    first.panel.activated$.subscribe(() => woken.push('Chat'));
    second.panel.activated$.subscribe(() => woken.push('Sheet'));
    third.panel.activated$.subscribe(() => woken.push('Dice'));
    await host.whenStable();
    woken.length = 0;

    // Gathered one after another, as an arrangement of panels gathers them, and the first shown.
    first.frame.instance.takeIn(second.frame.instance.handOver(second.panel)!);
    first.frame.instance.takeIn(third.frame.instance.handOver(third.panel)!);
    first.frame.instance.arrangeTabs([first.panel, second.panel, third.panel], first.panel);
    host.detectChanges();
    await host.whenStable();

    expect(woken).toEqual(['Chat']);
  });

  it('keeps showing the panel it showed when a tab before it is handed out, telling nobody they are looked at', async () => {
    const first = openFrame('Chat');
    const second = openFrame('Sheet');
    const third = openFrame('Dice');
    fold(first.frame, second);
    fold(first.frame, third);
    first.frame.instance.selectTab(1);
    host.detectChanges();
    await host.whenStable();
    const woken: string[] = [];
    second.panel.activated$.subscribe(() => woken.push('Sheet'));
    third.panel.activated$.subscribe(() => woken.push('Dice'));

    first.frame.instance.handOver(first.panel);
    host.detectChanges();
    await host.whenStable();

    expect(first.frame.instance.frontPanel()).toBe(second.panel);
    expect(woken).toEqual([]);
  });

  it('tells a panel when it is looked at again', async () => {
    const first = openFrame('Chat');
    const second = openFrame('Sheet');
    fold(first.frame, second);
    let woken = 0;
    first.panel.activated$.subscribe(() => (woken += 1));

    first.frame.instance.selectTab(0);
    host.detectChanges();
    await host.whenStable();

    expect(woken).toBe(1);
    expect(grounds(first.frame).map((ground) => ground.style.display)).toEqual(['', 'none']);
  });

  describe('for whatever keeps where panels stand', () => {
    const elementOf = (frame: ComponentRef<UIPanelComponent>) =>
      frame.location.nativeElement.querySelector('[data-testid="ui-panel"]') as HTMLElement;
    const zOf = (frame: ComponentRef<UIPanelComponent>) => Number(elementOf(frame).style.zIndex);

    /** Opens a frame at a box, as a panel opened with a place and a size stands. */
    function openAt(title: string, box: { left: number; top: number; width: number; height: number }) {
      const opened = openFrame(title);
      for (const [key, value] of Object.entries(box)) opened.frame.setInput(key, value);
      host.detectChanges();
      // happy-dom lays nothing out, and the frame folds by what it measures of itself.
      Object.defineProperty(elementOf(opened.frame), 'offsetHeight', { get: () => opened.panel.height });
      Object.defineProperty(elementOf(opened.frame), 'offsetWidth', { get: () => opened.panel.width });
      return opened;
    }

    it('tells where it stands and how large, the same while it is folded to its bar', () => {
      const box = { left: 120, top: 80, width: 420, height: 310 };
      const only = openAt('Chat', box);

      expect(only.frame.instance.restingBox()).toEqual(box);
      expect(only.frame.instance.isFolded()).toBe(false);

      only.frame.instance.toggleMinimize();
      host.detectChanges();

      expect(only.frame.instance.isFolded()).toBe(true);
      expect(only.frame.instance.restingBox()).toEqual(box);
    });

    it('tells the place and size it comes out of full screen to while it fills the window', () => {
      const box = { left: 120, top: 80, width: 420, height: 310 };
      const only = openAt('Chat', box);
      Object.defineProperty(elementOf(only.frame), 'offsetLeft', { get: () => 120 });
      Object.defineProperty(elementOf(only.frame), 'offsetTop', { get: () => 80 });

      only.frame.instance.toggleFullScreen();
      host.detectChanges();

      expect(only.frame.instance.restingBox()).toEqual(box);
    });

    it('tells where the reader dragged it to, written on the element past its own numbers', () => {
      const only = openAt('Chat', { left: 120, top: 80, width: 420, height: 310 });
      elementOf(only.frame).style.left = '333px';
      elementOf(only.frame).style.top = '44px';

      expect(only.frame.instance.restingBox()).toMatchObject({ left: 333, top: 44 });
    });

    it('stands at a box, in front of the other panels', () => {
      const first = openAt('Chat', { left: 0, top: 0, width: 300, height: 200 });
      const second = openAt('Sheet', { left: 50, top: 50, width: 300, height: 200 });
      expect(zOf(second.frame)).toBeGreaterThan(zOf(first.frame));

      first.frame.instance.standAt({ left: 210, top: 90, width: 500, height: 360 }, false);
      host.detectChanges();

      const style = elementOf(first.frame).style;
      expect([style.left, style.top, style.width, style.height]).toEqual(['210px', '90px', '500px', '360px']);
      expect(first.frame.instance.restingBox()).toEqual({ left: 210, top: 90, width: 500, height: 360 });
      expect(zOf(first.frame)).toBeGreaterThan(zOf(second.frame));
    });

    it('stands folded where it is asked to, and unfolds a folded frame asked to stand open', () => {
      const only = openAt('Chat', { left: 0, top: 0, width: 300, height: 200 });

      only.frame.instance.standAt({ left: 10, top: 10, width: 400, height: 300 }, true);
      host.detectChanges();
      expect(only.frame.instance.isMinimized()).toBe(true);
      expect(only.frame.instance.restingBox()).toEqual({ left: 10, top: 10, width: 400, height: 300 });

      only.frame.instance.standAt({ left: 10, top: 10, width: 400, height: 300 }, false);
      host.detectChanges();
      expect(only.frame.instance.isMinimized()).toBe(false);
      expect(only.panel.height).toBe(300);
    });

    it('is drawn at the height it folds to when a frame already folded is stood folded again', () => {
      const only = openAt('Chat', { left: 0, top: 0, width: 300, height: 200 });
      only.frame.instance.toggleMinimize();
      host.detectChanges();
      const folded = elementOf(only.frame).style.height;

      only.frame.instance.standAt({ left: 10, top: 10, width: 400, height: 300 }, true);
      host.detectChanges();

      expect(only.frame.instance.isMinimized()).toBe(true);
      expect(elementOf(only.frame).style.height).toBe(folded);
      expect(only.frame.instance.restingBox()).toEqual({ left: 10, top: 10, width: 400, height: 300 });

      only.frame.instance.standAt({ left: 10, top: 10, width: 400, height: 300 }, true);
      host.detectChanges();
      expect(elementOf(only.frame).style.height).toBe(folded);
    });

    it('comes in front of the other panels as an edge or a corner of it is taken hold of to resize it', () => {
      const first = openAt('Chat', { left: 0, top: 0, width: 300, height: 200 });
      const second = openAt('Sheet', { left: 50, top: 50, width: 300, height: 200 });
      expect(zOf(second.frame)).toBeGreaterThan(zOf(first.frame));

      for (const handle of ['se', 'n']) {
        const behind = zOf(first.frame) < zOf(second.frame) ? first : second;
        const before = zOf(first.frame) < zOf(second.frame) ? second : first;
        const grip = elementOf(behind.frame).querySelector(`.ui-resize-handler-${handle}`) as HTMLElement;
        grip.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true }));

        expect(zOf(behind.frame)).toBeGreaterThan(zOf(before.frame));
      }
    });

    it('comes in front of the other panels as it is, folded and showing the tab it showed', () => {
      const first = openAt('Chat', { left: 0, top: 0, width: 300, height: 200 });
      const second = openAt('Sheet', { left: 50, top: 50, width: 300, height: 200 });
      const third = openAt('Dice', { left: 90, top: 90, width: 300, height: 200 });
      fold(first.frame, second);
      first.frame.instance.selectTab(0);
      first.frame.instance.toggleMinimize();
      host.detectChanges();

      first.frame.instance.raise();

      expect(zOf(first.frame)).toBeGreaterThan(zOf(third.frame));
      expect(first.frame.instance.isMinimized()).toBe(true);
      expect(first.frame.instance.frontPanel()).toBe(first.panel);
    });

    it('stands no smaller than its panel allows', () => {
      const only = openAt('Chat', { left: 0, top: 0, width: 300, height: 200 });
      only.frame.setInput('minWidth', 280);
      only.frame.setInput('minHeight', 180);
      host.detectChanges();

      only.frame.instance.standAt({ left: 5, top: 5, width: 100, height: 100 }, false);
      host.detectChanges();

      expect(only.frame.instance.restingBox()).toEqual({ left: 5, top: 5, width: 280, height: 180 });
    });

    describe('while it shows its panel in a way of the panel’s own', () => {
      const elsewhere = { left: 5, top: 5, width: 640, height: 480 };

      it('is at rest as it stands or folded, and not while it fills the window, is shrunk to its content or has grown to fit it', () => {
        const only = openAt('Chat', { left: 0, top: 0, width: 300, height: 200 });
        const frame = only.frame.instance;
        expect(frame.isAtRest()).toBe(true);

        frame.toggleMinimize();
        expect(frame.isAtRest()).toBe(true);
        frame.toggleMinimize();

        frame.toggleFullScreen();
        expect(frame.isAtRest()).toBe(false);
        frame.toggleFullScreen();

        frame.setShrunk(true);
        expect(frame.isAtRest()).toBe(false);
        frame.setShrunk(false);

        frame.resizeTo({ width: 500, height: 400 });
        expect(frame.isAtRest()).toBe(false);
        frame.resizeTo(null);
        expect(frame.isAtRest()).toBe(true);
      });

      it('is left filling the window when asked to stand at a box, over the other panels as before', () => {
        const only = openAt('Chat', { left: 0, top: 0, width: 300, height: 200 });
        only.frame.instance.toggleFullScreen();
        host.detectChanges();
        const filling = { ...elementOf(only.frame).style };

        only.frame.instance.standAt(elsewhere, true);
        host.detectChanges();

        expect(only.frame.instance.isFullScreen()).toBe(true);
        expect(only.frame.instance.isMinimized()).toBe(false);
        expect(elementOf(only.frame).style.zIndex).toBe('201');
        expect(elementOf(only.frame).style.width).toBe(filling.width);
      });

      it('is left shrunk to its content when asked to stand at a box, its panel still shown that way', () => {
        const only = openAt('Inventory', { left: 20, top: 30, width: 300, height: 200 });
        only.frame.instance.setShrunk(true);
        host.detectChanges();

        only.frame.instance.standAt(elsewhere, false);
        host.detectChanges();

        expect(only.frame.instance.isShrunk()).toBe(true);
        expect(only.panel.isShrunk()).toBe(true);
        expect(only.frame.instance.restingBox()).toEqual({ left: 20, top: 30, width: 300, height: 200 });
      });

      it('is left at the size it grew to for its content, and goes back to the size it had once that is over', () => {
        const only = openAt('Inventory', { left: 20, top: 30, width: 300, height: 200 });
        only.frame.instance.resizeTo({ width: 500, height: 400 });
        host.detectChanges();
        expect(only.frame.instance.restingBox()).toEqual({ left: 20, top: 30, width: 300, height: 200 });

        only.frame.instance.standAt(elsewhere, false);
        expect([only.panel.width, only.panel.height]).toEqual([500, 400]);

        only.frame.instance.resizeTo(null);
        expect([only.panel.width, only.panel.height]).toEqual([300, 200]);
      });
    });

    it('tells no panel the reader resized it when it is stood at a box, which is a size given from code', () => {
      const only = openAt('Effects', { left: 0, top: 0, width: 300, height: 200 });
      const sizes: unknown[] = [];
      only.panel.resized$.subscribe((size) => sizes.push(size));

      only.frame.instance.standAt({ left: 0, top: 0, width: 640, height: 480 }, false);
      host.detectChanges();

      expect(sizes).toEqual([]);
      expect([only.panel.width, only.panel.height]).toEqual([640, 480]);
    });

    it('is kept inside the window by the box it is given, whatever is drawn of it while it flies in', () => {
      vi.stubGlobal('innerWidth', 800);
      vi.stubGlobal('innerHeight', 600);
      const only = openAt('Chat', { left: 0, top: 0, width: 300, height: 200 });
      // Still flying in, it is drawn smaller than it stands, well inside the window.
      elementOf(only.frame).getBoundingClientRect = () =>
        ({ left: 620, top: 500, right: 780, bottom: 580, width: 160, height: 80 }) as DOMRect;

      only.frame.instance.standAt({ left: 600, top: 480, width: 400, height: 300 }, false);

      expect(only.frame.instance.restingBox()).toEqual({ left: 400, top: 300, width: 400, height: 300 });
      vi.unstubAllGlobals();
    });

    it('is left folded and unmoved where it may not be unfolded just now', () => {
      const only = openAt('Chat', { left: 20, top: 30, width: 300, height: 200 });
      only.frame.instance.toggleMinimize();
      host.detectChanges();
      const folded = elementOf(only.frame).style.height;
      // Its content has come to need a least size, which a frame keeps to by not folding either way.
      only.panel.leastSize = () => ({ width: 300, height: 200 });

      only.frame.instance.standAt({ left: 400, top: 300, width: 640, height: 480 }, false);
      host.detectChanges();

      expect(only.frame.instance.isMinimized()).toBe(true);
      expect(elementOf(only.frame).style.height).toBe(folded);
      expect(only.frame.instance.restingBox()).toMatchObject({ left: 20, top: 30 });
    });

    it('stands no smaller than any panel it holds allows, though the frame itself would allow it', () => {
      const first = openAt('Notes', { left: 0, top: 0, width: 500, height: 500 });
      const second = openAt('Chat', { left: 50, top: 50, width: 500, height: 500 });
      second.panel.minWidth = 300;
      second.panel.minHeight = 460;
      fold(first.frame, second);

      first.frame.instance.standAt({ left: 0, top: 0, width: 200, height: 400 }, false);

      expect(first.frame.instance.restingBox()).toMatchObject({ width: 300, height: 460 });
    });

    it('hands a panel out of a folded frame with the size the frame unfolds to, not the bar it is drawn as', () => {
      const first = openAt('Chat', { left: 0, top: 0, width: 420, height: 310 });
      const second = openFrame('Sheet');
      first.frame.instance.takeIn(second.frame.instance.handOver(second.panel)!);
      first.frame.instance.standAt({ left: 0, top: 0, width: 420, height: 310 }, true);
      host.detectChanges();
      expect(first.frame.instance.isMinimized()).toBe(true);

      const handed = first.frame.instance.handOver(first.panel) as unknown as { box: unknown };

      expect(handed.box).toEqual({ width: 420, height: 310 });
    });

    it('names the panels it holds in the order of their tabs, and the one in front', () => {
      const first = openFrame('Chat');
      const second = openFrame('Sheet');
      fold(first.frame, second);

      expect(first.frame.instance.heldPanels()).toEqual([first.panel, second.panel]);
      expect(first.frame.instance.frontPanel()).toBe(second.panel);
    });

    it('hands one panel out to be taken in by another frame, standing as it was', () => {
      const first = openFrame('Chat');
      const second = openFrame('Sheet');
      const third = openFrame('Dice');
      fold(first.frame, second);

      const handed = first.frame.instance.handOver(second.panel);
      third.frame.instance.takeIn(handed!);
      host.detectChanges();

      expect(first.frame.instance.heldPanels()).toEqual([first.panel]);
      expect(third.frame.instance.heldPanels()).toEqual([third.panel, second.panel]);
      expect(second.panel.standingFrame).toBe(third.frame.instance);
      expect(second.body.instance.gone).toBe(false);
      expect(first.frame.instance.handOver(second.panel)).toBeNull();
    });

    it('puts its tabs in an order given, those not named after them, with one of them in front', () => {
      const first = openFrame('Chat');
      const second = openFrame('Sheet');
      const third = openFrame('Dice');
      fold(first.frame, second);
      fold(first.frame, third);

      first.frame.instance.arrangeTabs([third.panel, first.panel], first.panel);
      host.detectChanges();

      expect(first.frame.instance.heldPanels()).toEqual([third.panel, first.panel, second.panel]);
      expect(first.frame.instance.frontPanel()).toBe(first.panel);
    });

    it('puts the tabs it holds in the order asked where the order names a panel it does not hold', () => {
      const first = openFrame('Chat');
      const second = openFrame('Sheet');
      const third = openFrame('Dice');
      const away = openFrame('Away');
      fold(first.frame, second);
      fold(first.frame, third);

      first.frame.instance.arrangeTabs([away.panel, third.panel, first.panel], null);

      expect(first.frame.instance.heldPanels()).toEqual([third.panel, first.panel, second.panel]);
    });

    it('keeps the panel it showed in front where the one named to show is not held here, though its tab moved', async () => {
      const first = openFrame('Chat');
      const second = openFrame('Sheet');
      const third = openFrame('Dice');
      const away = openFrame('Away');
      fold(first.frame, second);
      fold(first.frame, third);
      first.frame.instance.selectTab(1);
      host.detectChanges();
      await host.whenStable();
      let woken = 0;
      second.panel.activated$.subscribe(() => (woken += 1));

      first.frame.instance.arrangeTabs([third.panel, second.panel, first.panel], away.panel);
      host.detectChanges();
      await host.whenStable();

      expect(first.frame.instance.heldPanels()).toEqual([third.panel, second.panel, first.panel]);
      expect(first.frame.instance.frontPanel()).toBe(second.panel);
      // It was looked at all along, so it is not told it is looked at again.
      expect(woken).toBe(0);
    });

    it('keeps the tab it showed in front where an order names none to show', () => {
      const first = openFrame('Chat');
      const second = openFrame('Sheet');
      fold(first.frame, second);

      first.frame.instance.arrangeTabs([second.panel, first.panel], null);

      expect(first.frame.instance.heldPanels()).toEqual([second.panel, first.panel]);
      expect(first.frame.instance.frontPanel()).toBe(second.panel);
    });
  });
});
