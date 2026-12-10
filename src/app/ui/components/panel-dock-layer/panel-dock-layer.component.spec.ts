import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import type { DockableFrame } from '@axe/application/ui/panel-dock-driver';
import { PanelDragService, PanelDropFrame } from '@axe/application/ui/panel-drag.service';
import {
  DOCK_EDGE_PX,
  DOCK_ISLAND_GAP_PX,
  DOCK_MARK_DELAY_MS,
  DOCK_SLOT_LEAST_PX,
  DOCK_STOWED_PX,
  dockMarkBox,
  type PanelDocking,
} from '@axe/domain/ui/panel-dock';
import { DOCKING_PROVIDERS, dockingAtHand, dockStandIns } from '@axe/testing/docked-stand-ins';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { PanelDockLayerComponent } from '@axe/ui/components/panel-dock-layer/panel-dock-layer.component';
import { PanelDocker } from '@axe/ui/components/panel-dock-layer/panel-docker';
import { Z_DOCK_BAND, Z_DOCK_LABEL } from '@axe/ui/z-layers';

/** How far the island of each edge stands in from the edge of the screen. */
const GAP = DOCK_ISLAND_GAP_PX;

/** How high the island of a column is, alone at its side, on the screen the spec draws on. */
const ISLAND_HEIGHT = 800 - 2 * GAP;

/** A frame carried by its bar, as the drag knows it: one that may be docked, taking no panel in. */
function carriedFrame(): PanelDropFrame {
  return {
    frameKey: 'carried',
    measureDropZone: () => null,
    mayDock: () => true,
    frameSize: () => ({ width: 360, height: 420 }),
  } as unknown as PanelDropFrame;
}

describe('PanelDockLayerComponent', () => {
  let fixture: ComponentFixture<PanelDockLayerComponent>;
  let drag: PanelDragService;
  let dock: PanelDockService;

  beforeEach(async () => {
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1280);
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800);
    TestBed.configureTestingModule({
      imports: [PanelDockLayerComponent],
      providers: [...TEST_PROVIDERS, ...DOCKING_PROVIDERS],
    });
    drag = TestBed.inject(PanelDragService);
    dock = TestBed.inject(PanelDockService);
    await dockingAtHand();
    fixture = TestBed.createComponent(PanelDockLayerComponent);
    fixture.detectChanges();
  });

  /** Panels docked at a side, sharing its edge, each offered to the drag as a frame that takes panels in. */
  function dockedAt(side: 'left' | 'top', count: number): PanelDropFrame[] {
    dock.setColumnWidth(side, side === 'left' ? 300 : 200);
    return Array.from({ length: count }, (_, order) => {
      const docking: PanelDocking = {
        spot: { side, order },
        before: { left: 0, top: 0, width: 300, height: 300 },
      };
      const frame = {
        frameKey: `docked-${order}`,
        docking: () => docking,
        isFolded: () => false,
        measureDropZone: () => ({ bar: { left: 0, top: -100, right: 0, bottom: -100 }, strip: null, z: 0 }),
      } as unknown as PanelDropFrame;
      dock.register(frame);
      drag.register(frame);
      return frame;
    });
  }

  function splits(): HTMLElement[] {
    return [...fixture.nativeElement.querySelectorAll('[data-testid="panel-dock-split"]')] as HTMLElement[];
  }

  afterEach(() => {
    drag.cancel();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function band(): HTMLElement | null {
    return fixture.nativeElement.querySelector('[data-testid="panel-dock-band"]');
  }

  function label(): HTMLElement | null {
    return fixture.nativeElement.querySelector('[data-testid="panel-dock-band-label"]');
  }

  function edges(): HTMLElement[] {
    return [...fixture.nativeElement.querySelectorAll('[data-testid="panel-dock-edge"]')] as HTMLElement[];
  }

  it('shows where a panel carried near an edge would be docked, and what it would be, only while it would be', () => {
    drag.begin(carriedFrame());
    drag.move(640, 300);
    fixture.detectChanges();
    expect(band()).toBeNull();

    drag.move(DOCK_EDGE_PX, 300);
    fixture.detectChanges();
    expect(band()?.style.left).toBe(`${GAP}px`);
    expect(band()?.style.width).toBe('360px');
    expect(band()?.style.height).toBe(`${ISLAND_HEIGHT}px`);
    expect(band()?.style.zIndex).toBe(`${Z_DOCK_BAND}`);
    expect(label()?.textContent?.trim()).toBe('左にドッキング');

    drag.move(1280 - DOCK_EDGE_PX, 300);
    fixture.detectChanges();
    expect(band()?.style.left).toBe(`${1280 - GAP - 360}px`);
    expect(label()?.textContent?.trim()).toBe('右にドッキング');

    drag.cancel();
    fixture.detectChanges();
    expect(band()).toBeNull();
  });

  it('shows a mark at every edge a panel may be docked at once it has been held a moment, the one aimed at marked, and none once it is let go of', () => {
    vi.useFakeTimers();
    const marks = () => [...fixture.nativeElement.querySelectorAll('[data-testid="panel-dock-mark"]')] as HTMLElement[];
    expect(marks()).toEqual([]);

    drag.begin(carriedFrame());
    fixture.detectChanges();
    vi.advanceTimersByTime(DOCK_MARK_DELAY_MS - 1);
    fixture.detectChanges();
    expect(marks()).toEqual([]);
    vi.advanceTimersByTime(1);
    fixture.detectChanges();
    expect(marks().map((mark) => mark.dataset['side'])).toEqual(['left', 'right', 'top', 'bottom']);
    expect(marks().some((mark) => mark.hasAttribute('data-aimed'))).toBe(false);
    expect(marks()[0].style.zIndex).toBe(`${Z_DOCK_LABEL}`);

    const top = dockMarkBox('top', { width: 1280, height: 800 });
    drag.move(top.left + 4, top.top + 4);
    fixture.detectChanges();
    expect(
      marks()
        .filter((mark) => mark.hasAttribute('data-aimed'))
        .map((mark) => mark.dataset['side'])
    ).toEqual(['top']);
    expect(label()?.textContent?.trim()).toBe('上にドッキング');

    drag.cancel();
    fixture.detectChanges();
    expect(marks()).toEqual([]);
  });

  it('shows the marks for a tool carried at the edges it may be docked at', () => {
    vi.useFakeTimers();
    drag.beginTool(() => ({ width: 200, height: 60 }));
    fixture.detectChanges();
    vi.advanceTimersByTime(DOCK_MARK_DELAY_MS);
    fixture.detectChanges();

    expect(
      [...fixture.nativeElement.querySelectorAll('[data-testid="panel-dock-mark"]')].map(
        (mark) => (mark as HTMLElement).dataset['side']
      )
    ).toEqual(['left', 'right', 'top', 'bottom']);
  });

  it('says in one line where a band narrower than what it says would dock, run out over the table and over the tools there', () => {
    drag.begin(carriedFrame());

    drag.move(DOCK_EDGE_PX, 300);
    fixture.detectChanges();
    const left = label()!;
    expect(left.classList).toContain('whitespace-nowrap');
    expect(left.parentElement?.classList).not.toContain('flex-row-reverse');
    expect(left.parentElement?.style.zIndex).toBe(`${Z_DOCK_LABEL}`);

    drag.move(1280 - DOCK_EDGE_PX, 300);
    fixture.detectChanges();
    expect(label()?.parentElement?.classList).toContain('flex-row-reverse');
  });

  it('shows a panel carried beside a panel docked alone the half it would take', () => {
    dockStandIns({ left: 300 });
    drag.begin(carriedFrame());

    drag.move(4, 600);
    fixture.detectChanges();

    expect(band()?.style.top).toBe(`${GAP + ISLAND_HEIGHT / 2}px`);
    expect(band()?.style.height).toBe(`${ISLAND_HEIGHT / 2}px`);
    expect(band()?.style.width).toBe('300px');
    expect(label()?.textContent?.trim()).toBe('左にドッキング');
  });

  it('marks the panel a panel carried beside a full column would go into, and says it would be gathered as a tab', () => {
    dockedAt('left', 6);
    drag.begin(carriedFrame());

    drag.move(4, 600);
    fixture.detectChanges();

    const sixth = (place: number) => GAP + Math.round((place * ISLAND_HEIGHT) / 6);
    expect(band()?.style.top).toBe(`${sixth(4)}px`);
    expect(band()?.style.height).toBe(`${sixth(5) - sixth(4)}px`);
    expect(label()?.textContent?.trim()).toBe('タブにまとめる');
  });

  it('draws a line between two panels sharing a column, which shares it as it is dragged', () => {
    expect(splits()).toEqual([]);
    dockedAt('left', 2);
    fixture.detectChanges();
    const [line] = splits();
    expect(line.dataset['side']).toBe('left');
    expect(line.getAttribute('aria-label')).toBe('ドッキングした列の上下の割り振り');
    const pointer = (type: string, y: number) =>
      new PointerEvent(type, { button: 0, pointerId: 1, clientY: y, bubbles: true });

    line.dispatchEvent(pointer('pointerdown', 400));
    line.dispatchEvent(pointer('pointermove', 60));
    line.dispatchEvent(pointer('pointerup', 60));
    fixture.detectChanges();

    expect(splits()[0].getAttribute('aria-valuenow')).toBe(`${DOCK_SLOT_LEAST_PX}`);
  });

  it('draws a line down between two panels side by side in a band, which shares it as it is dragged', () => {
    dockedAt('top', 2);
    fixture.detectChanges();
    const [line] = splits();
    expect(line.getAttribute('aria-orientation')).toBe('vertical');
    expect(line.getAttribute('aria-label')).toBe('ドッキングした帯の左右の割り振り');
    expect(line.getAttribute('aria-valuenow')).toBe(`${(1280 - 2 * GAP) / 2}`);
    const pointer = (type: string, x: number) =>
      new PointerEvent(type, { button: 0, pointerId: 1, clientX: x, clientY: 4, bubbles: true });

    line.dispatchEvent(pointer('pointerdown', 640));
    line.dispatchEvent(pointer('pointermove', GAP + 400));
    line.dispatchEvent(pointer('pointerup', GAP + 400));
    fixture.detectChanges();

    expect(splits()[0].getAttribute('aria-valuenow')).toBe('400');
  });

  it('draws an edge where each column meets the table, and none without a column', () => {
    expect(edges()).toEqual([]);

    dockStandIns({ left: 300, right: 200 });
    fixture.detectChanges();

    expect(edges().map((edge) => edge.dataset['side'])).toEqual(['left', 'right']);
    expect(edges()[0].getAttribute('aria-label')).toBe('ドッキングした列の幅');
  });

  it('draws every edge and every line between two panels with a short bar at its middle lying along it, before the pointer is over it', () => {
    dockedAt('left', 2);
    dockedAt('top', 2);
    fixture.detectChanges();
    const grips = [...edges(), ...splits()].map((separator) => {
      const grip = separator.querySelector<HTMLElement>('[data-testid="panel-dock-grip"]');
      return {
        down: separator.getAttribute('aria-orientation') === 'vertical',
        standing: grip?.classList.contains('h-8') && grip.classList.contains('w-1'),
        lying: grip?.classList.contains('w-8') && grip.classList.contains('h-1'),
      };
    });

    expect(grips.length).toBe(4);
    for (const grip of grips) expect(grip).toEqual({ down: grip.down, standing: grip.down, lying: !grip.down });
  });

  it('draws a line between two panels at rest, and leaves an edge to the border of its island until the pointer is over it', () => {
    dockedAt('left', 2);
    fixture.detectChanges();
    const drawnAtRest = (separator: HTMLElement) =>
      separator
        .querySelector<HTMLElement>('[data-testid="panel-dock-line"]')
        ?.classList.contains('bg-ui-border-separator');

    expect(edges().map(drawnAtRest)).toEqual([false]);
    expect(splits().map(drawnAtRest)).toEqual([true]);
  });

  describe('putting a column away', () => {
    /** Frames of named panels docked at a side, standing in the order given, offered the other way round. */
    function namedAt(side: 'left' | 'top', names: readonly (readonly string[])[]): void {
      dock.setColumnWidth(side, side === 'left' ? 300 : 200);
      [...names.entries()].reverse().forEach(([order, held]) => {
        const docking: PanelDocking = { spot: { side, order }, before: { left: 0, top: 0, width: 300, height: 300 } };
        dock.register({ docking: () => docking, isFolded: () => false, panelNames: () => held });
      });
    }

    function stowButtons(): HTMLButtonElement[] {
      return [...fixture.nativeElement.querySelectorAll('[data-testid="panel-dock-stow"]')] as HTMLButtonElement[];
    }

    function strips(): HTMLButtonElement[] {
      return [...fixture.nativeElement.querySelectorAll('[data-testid="panel-dock-strip"]')] as HTMLButtonElement[];
    }

    it('puts a column away to a strip at its edge naming its panels, and brings it out again as the strip is pressed', () => {
      namedAt('left', [['チャット', 'ルーム'], ['インベントリ']]);
      dockStandIns({ right: 200 });
      fixture.detectChanges();
      expect(stowButtons().map((button) => button.dataset['side'])).toEqual(['left', 'right']);

      stowButtons()[0].click();
      fixture.detectChanges();

      expect(dock.columns().left).toBe(DOCK_STOWED_PX);
      expect(edges().map((edge) => edge.dataset['side'])).toEqual(['right']);
      expect(stowButtons().map((button) => button.dataset['side'])).toEqual(['right']);
      const [strip] = strips();
      expect(strip.dataset['side']).toBe('left');
      expect({
        left: strip.style.left,
        top: strip.style.top,
        width: strip.style.width,
        height: strip.style.height,
      }).toEqual({
        left: `${GAP}px`,
        top: `${GAP}px`,
        width: `${DOCK_STOWED_PX}px`,
        height: `${ISLAND_HEIGHT}px`,
      });
      const names = [...strip.querySelectorAll('[data-testid="panel-dock-strip-name"]')];
      expect(names.map((name) => name.textContent?.trim())).toEqual(['チャット', 'ルーム', 'インベントリ']);
      expect(names.every((name) => name.classList.contains('[writing-mode:vertical-rl]'))).toBe(true);
      expect(strip.getAttribute('aria-label')).toBe('チャット、ルーム、インベントリを広げる');

      strip.click();
      fixture.detectChanges();

      expect(dock.columns().left).toBe(300);
      expect(strips()).toEqual([]);
      expect(edges().map((edge) => edge.dataset['side'])).toEqual(['left', 'right']);
    });

    it('lays the names of a band put away along it, between the columns', () => {
      namedAt('top', [['チャット']]);
      dockStandIns({ left: 300 });
      fixture.detectChanges();

      stowButtons()
        .find((button) => button.dataset['side'] === 'top')
        ?.click();
      fixture.detectChanges();

      const [strip] = strips();
      expect({
        left: strip.style.left,
        top: strip.style.top,
        width: strip.style.width,
        height: strip.style.height,
      }).toEqual({
        left: `${300 + 2 * GAP}px`,
        top: `${GAP}px`,
        width: `${1280 - 300 - 3 * GAP}px`,
        height: `${DOCK_STOWED_PX}px`,
      });
      const [name] = [...strip.querySelectorAll('[data-testid="panel-dock-strip-name"]')];
      expect(name.classList.contains('[writing-mode:vertical-rl]')).toBe(false);
    });

    it('puts an edge where only tools stand away too, to a strip naming them, and brings it out again', () => {
      toolsAt('left', [
        ['時計', 300],
        ['方位磁石', 200],
      ]);
      fixture.detectChanges();

      expect(dock.columns().left).toBe(80);
      expect(edges().map((edge) => edge.dataset['side'])).toEqual(['left']);
      stowButtons()[0].click();
      fixture.detectChanges();

      expect(dock.columns().left).toBe(DOCK_STOWED_PX);
      const [strip] = strips();
      const names = [...strip.querySelectorAll('[data-testid="panel-dock-strip-name"]')];
      expect(names.map((name) => name.textContent?.trim())).toEqual(['時計', '方位磁石']);

      strip.click();
      fixture.detectChanges();

      expect(dock.columns().left).toBe(80);
    });
  });

  /** Tools docked at a side, one under another in the order given, each as high as given and 80px wide. */
  function toolsAt(side: 'left' | 'bottom', tools: readonly (readonly [string, number])[]): void {
    tools.forEach(([title, length], order) => {
      const docking: PanelDocking = { spot: { side, order }, before: { left: 0, top: 0, width: 80, height: length } };
      dock.register({
        docking: () => docking,
        isFolded: () => false,
        toolName: () => title,
        toolTitle: () => title,
        toolHeight: () => (side === 'bottom' ? 60 : length),
        toolWidth: () => (side === 'bottom' ? length : 80),
      } as DockableFrame);
    });
  }

  it('makes a column of tools alone as wide as its edge is dragged, and as wide as its widest tool again once it opens afresh', () => {
    toolsAt('left', [['時計', 300]]);
    fixture.detectChanges();
    const [left] = edges();
    const pointer = (type: string, x: number) =>
      new PointerEvent(type, { button: 0, pointerId: 1, clientX: x, bubbles: true });

    left.dispatchEvent(pointer('pointerdown', GAP + 80));
    left.dispatchEvent(pointer('pointermove', GAP + 240));
    left.dispatchEvent(pointer('pointerup', GAP + 240));

    expect(dock.columns().left).toBe(240);

    dock.setToolEdge('left', 0);

    expect(dock.columns().left).toBe(80);
  });

  it('draws no edge to drag for a band of tools alone, which is as high as its highest tool, though it may be put away', () => {
    toolsAt('bottom', [['ホットバー', 400]]);
    fixture.detectChanges();

    expect(dock.columns().bottom).toBe(60);
    expect(edges()).toEqual([]);

    fixture.nativeElement.querySelector('[data-testid="panel-dock-stow"][data-side="bottom"]').click();
    fixture.detectChanges();

    expect(dock.isStowed('bottom')).toBe(true);
  });

  it('rules the row of tools of a band holding a panel off from it, by the edge of the screen, and draws no line for a band of one row', () => {
    const line = () => fixture.nativeElement.querySelector('[data-testid="panel-dock-row-line"]') as HTMLElement | null;
    toolsAt('bottom', [['ホットバー', 400]]);
    fixture.detectChanges();
    expect(line()).toBeNull();

    dock.setColumnWidth('bottom', 200);
    const docking: PanelDocking = {
      spot: { side: 'bottom', order: 1 },
      before: { left: 0, top: 0, width: 300, height: 200 },
    };
    dock.register({ docking: () => docking, isFolded: () => false } as unknown as DockableFrame);
    fixture.detectChanges();

    expect(dock.columns().bottom).toBe(260);
    expect(line()?.style.top).toBe(`${200 - 1}px`);
  });

  describe('an edge whose tools run on past its island', () => {
    function bar(): HTMLElement | null {
      return fixture.nativeElement.querySelector('[data-testid="panel-dock-scroll"]');
    }

    function thumb(): HTMLElement {
      return fixture.nativeElement.querySelector('[data-testid="panel-dock-scroll-thumb"]');
    }

    /** A wheel turned at a point of the screen; happy-dom's WheelEvent keeps no point of its own. */
    function wheel(x: number, y: number, deltaY: number): WheelEvent {
      const turned = new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true });
      Object.defineProperties(turned, { clientX: { value: x }, clientY: { value: y } });
      document.body.dispatchEvent(turned);
      fixture.detectChanges();
      return turned;
    }

    it('draws no scroll bar where what is docked fits its island', () => {
      toolsAt('left', [['時計', 300]]);
      fixture.detectChanges();

      expect(bar()).toBeNull();
    });

    it('draws a scroll bar along the side of the island at the edge of the screen, its thumb as long as the share shown', () => {
      toolsAt('left', [
        ['時計', 500],
        ['方位磁石', 500],
      ]);
      fixture.detectChanges();
      const docker = TestBed.inject(PanelDocker);

      expect(docker.scrolls().left).toEqual({ by: 0, most: 1000 - ISLAND_HEIGHT });
      expect(bar()?.dataset['side']).toBe('left');
      expect(bar()?.style.left).toBe(`${GAP + 2}px`);
      expect(bar()?.getAttribute('aria-valuemax')).toBe(`${1000 - ISLAND_HEIGHT}`);
      const track = ISLAND_HEIGHT - 28;
      expect(parseFloat(thumb().style.height)).toBeCloseTo((track * ISLAND_HEIGHT) / 1000);
    });

    it('scrolls the edge as the wheel is turned over its island, no further than it runs on, leaving the page alone', () => {
      toolsAt('left', [
        ['時計', 500],
        ['方位磁石', 500],
      ]);
      fixture.detectChanges();
      const docker = TestBed.inject(PanelDocker);
      const most = 1000 - ISLAND_HEIGHT;

      const turned = wheel(40, 400, 100);

      expect(turned.defaultPrevented).toBe(true);
      expect(docker.scrolls().left.by).toBe(100);
      expect(bar()?.getAttribute('aria-valuenow')).toBe('100');

      wheel(40, 400, 1000);
      expect(docker.scrolls().left.by).toBe(most);

      expect(wheel(640, 400, 100).defaultPrevented).toBe(false);
      expect(docker.scrolls().left.by).toBe(most);
    });

    it('scrolls a band across for the wheel turned down over it', () => {
      toolsAt('bottom', [
        ['ホットバー', 900],
        ['手札', 600],
      ]);
      fixture.detectChanges();
      const docker = TestBed.inject(PanelDocker);

      wheel(640, 800 - GAP - 30, 120);

      expect(docker.scrolls().bottom.by).toBe(120);
    });

    it('scrolls the edge as the thumb is drawn along its track', () => {
      toolsAt('left', [
        ['時計', 500],
        ['方位磁石', 500],
      ]);
      fixture.detectChanges();
      const docker = TestBed.inject(PanelDocker);
      const pointer = (type: string, y: number) =>
        new PointerEvent(type, { button: 0, pointerId: 1, clientX: GAP + 4, clientY: y, bubbles: true });
      const track = ISLAND_HEIGHT - 28;
      const thumbLength = (track * ISLAND_HEIGHT) / 1000;
      const rate = (1000 - ISLAND_HEIGHT) / (track - thumbLength);

      thumb().dispatchEvent(pointer('pointerdown', 100));
      thumb().dispatchEvent(pointer('pointermove', 110));
      thumb().dispatchEvent(pointer('pointerup', 110));

      expect(docker.scrolls().left.by).toBe(Math.round(10 * rate));
    });
  });

  it('makes a column as wide as its edge is dragged, and the table the narrower for it', () => {
    dockStandIns({ left: 300, right: 200 });
    fixture.detectChanges();
    const [left, right] = edges();
    const pointer = (type: string, x: number) =>
      new PointerEvent(type, { button: 0, pointerId: 1, clientX: x, bubbles: true });

    left.dispatchEvent(pointer('pointerdown', GAP + 300));
    left.dispatchEvent(pointer('pointermove', GAP + 460));
    left.dispatchEvent(pointer('pointerup', GAP + 460));
    left.dispatchEvent(pointer('pointermove', 600));
    right.dispatchEvent(pointer('pointerdown', 1080 - GAP));
    right.dispatchEvent(pointer('pointermove', 900 - GAP));
    right.dispatchEvent(pointer('pointerup', 900 - GAP));

    expect(dock.columns()).toEqual({ left: 460, right: 380, top: 0, bottom: 0 });
    expect(dock.tableRange().width).toBe(1280 - 460 - 380 - 4 * GAP);
  });

  it('takes an edge up by a strip wholly over the table, its button beside it, clear of the panel docked there, and draws it on without a jump', () => {
    dockStandIns({ left: 300, right: 200, top: 120 });
    fixture.detectChanges();
    const [left, right, top] = edges();
    const pointer = (type: string, x: number, y = 400) =>
      new PointerEvent(type, { button: 0, pointerId: 1, clientX: x, clientY: y, bubbles: true });

    const at = (thick: number) => `${thick + GAP}px`;
    expect([left.style.left, right.style.right, top.style.top]).toEqual([at(300), at(200), at(120)]);
    const stows = [...fixture.nativeElement.querySelectorAll('[data-testid="panel-dock-stow"]')] as HTMLElement[];
    expect(stows.map((stow) => stow.style.left || stow.style.right)).toEqual([at(300), at(200), expect.any(String)]);
    expect(stows[2].style.top).toBe(at(120));

    left.dispatchEvent(pointer('pointerdown', GAP + 306));
    left.dispatchEvent(pointer('pointermove', GAP + 346));
    left.dispatchEvent(pointer('pointerup', GAP + 346));
    right.dispatchEvent(pointer('pointerdown', 1074 - GAP));
    right.dispatchEvent(pointer('pointermove', 1034 - GAP));
    right.dispatchEvent(pointer('pointerup', 1034 - GAP));
    top.dispatchEvent(pointer('pointerdown', 640, GAP + 126));
    top.dispatchEvent(pointer('pointermove', 640, GAP + 166));
    top.dispatchEvent(pointer('pointerup', 640, GAP + 166));

    expect(dock.columns()).toEqual({ left: 340, right: 240, top: 160, bottom: 0 });
  });
});
