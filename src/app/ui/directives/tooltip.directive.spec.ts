import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
  viewChild,
  ViewContainerRef,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { ObjectChangeService, ObjectDeleteEvent } from '@axe/application/sync/object-change.service';
import { type MoveWarden, MoveWardenService } from '@axe/application/tabletop/move-warden.service';
import { PointedPieceService } from '@axe/application/tabletop/pointed-piece.service';
import { TableAimService } from '@axe/application/tabletop/table-aim.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { OverlayLayers } from '@axe/application/ui/overlay-layers';
import { ReloadNoticeService } from '@axe/application/ui/reload-notice.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { EventChannel } from '@axe/core/event/event-channel';
import { objectChanged$ } from '@axe/core/sync/object-event-extension';
import { GameCharacter } from '@axe/domain/character/game-character';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { TooltipDirective, TooltipPanelInstance, TooltipPanelSource } from '@axe/ui/directives/tooltip.directive';
import { EdgeDetailSeat } from '@axe/ui/tabletop/edge-detail-layout';

@Component({
  selector: 'stub-tooltip-panel',
  template: '<div data-testid="stub-panel"></div>',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class StubTooltipPanelComponent implements TooltipPanelInstance {
  /** The panels on screen, oldest first, so a test can read what the directive built. */
  static readonly instances: StubTooltipPanelComponent[] = [];

  tabletopObject: TabletopObject | null = null;
  left = 0;
  top = 0;
  rotationDegrees = 0;
  edgeSeat: EdgeDetailSeat | null = null;
  placementListener: (() => void) | null = null;
  placementCount = 0;
  pointerHidden = false;
  /** What this panel is pretending to cover, since nothing is laid out in a test. */
  coveredArea: { left: number; top: number; right: number; bottom: number } | null = null;

  constructor() {
    StubTooltipPanelComponent.instances.push(this);
    inject(DestroyRef).onDestroy(() => {
      const index = StubTooltipPanelComponent.instances.indexOf(this);
      if (index >= 0) StubTooltipPanelComponent.instances.splice(index, 1);
    });
  }

  applyEdgePlacement(): void {
    this.placementCount++;
    this.placementListener?.();
  }

  coversPoint(x: number, y: number): boolean {
    const area = this.coveredArea;
    return !!area && area.left <= x && x <= area.right && area.top <= y && y <= area.bottom;
  }

  setPointerHidden(hidden: boolean): void {
    this.pointerHidden = hidden;
  }
}

@Component({
  selector: 'tooltip-test-host',
  template: `
    <div data-testid="first-piece" [appTooltip]="first"><span data-testid="piece-body"></span></div>
    <div data-testid="second-piece" [appTooltip]="second" [appTooltipOff]="secondOff()"></div>
    <div data-testid="body-piece" [appTooltip]="body">
      <span data-testid="body-picture"></span>
      <div data-testid="part-row" [appTooltip]="part()"></div>
    </div>
    <ng-container #panelHost></ng-container>
  `,
  imports: [TooltipDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TooltipHostComponent {
  first!: TabletopObject;
  second!: TabletopObject;
  body!: TabletopObject;
  readonly part = signal<TabletopObject | null>(null);
  readonly secondOff = signal(false);
  readonly panelHost = viewChild.required('panelHost', { read: ViewContainerRef });
}

const OPEN_WAIT_MS = 160;
const CLOSE_WAIT_MS = 460;
const FOLLOW_WAIT_MS = 360;

describe('TooltipDirective', () => {
  let fixture: ComponentFixture<TooltipHostComponent>;
  let host: TooltipHostComponent;
  let table: GameTable;
  const characters: GameCharacter[] = [];

  const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  const panels = () => StubTooltipPanelComponent.instances;

  function setViewport(width: number, height: number): void {
    Object.defineProperty(window, 'innerWidth', { value: width, configurable: true, writable: true });
    Object.defineProperty(window, 'innerHeight', { value: height, configurable: true, writable: true });
  }

  function makeCharacter(name: string): GameCharacter {
    const character = new GameCharacter(name);
    character.initialize();
    characters.push(character);
    return character;
  }

  /** What stands topmost at each point of the page, as the browser would answer; happy-dom lays nothing out. */
  const topmost = new Map<string, Element>();

  /** Puts a thing topmost at a point of the page, as a panel opened there would stand. */
  function standAt(target: Element, clientX: number, clientY: number): void {
    topmost.set(`${clientX},${clientY}`, target);
  }

  /** Moves the pointer onto a target, giving the event the place on the page happy-dom leaves out of a made one. */
  function moveTo(target: Element, clientX: number, clientY: number): void {
    standAt(target, clientX, clientY);
    const move = new MouseEvent('mousemove', { clientX, clientY, bubbles: true });
    Object.defineProperties(move, { pageX: { value: clientX }, pageY: { value: clientY } });
    target.dispatchEvent(move);
  }

  /** The pointer moving onto a target and coming into it, as a real pointer does. */
  function enter(target: Element, clientX = 0, clientY = 10): void {
    moveTo(target, clientX, clientY);
    target.dispatchEvent(new MouseEvent('mouseenter', { clientX, clientY }));
  }

  async function hover(testId: string, clientX = 0, clientY = 10): Promise<void> {
    const piece = fixture.nativeElement.querySelector(`[data-testid="${testId}"]`) as HTMLElement;
    enter(piece, clientX, clientY);
    await wait(OPEN_WAIT_MS);
    fixture.detectChanges();
  }

  async function unhover(testId: string): Promise<void> {
    const piece = fixture.nativeElement.querySelector(`[data-testid="${testId}"]`) as HTMLElement;
    piece.dispatchEvent(new MouseEvent('mouseleave'));
    await wait(CLOSE_WAIT_MS);
    fixture.detectChanges();
  }

  beforeEach(async () => {
    setViewport(1000, 900);
    TestBed.configureTestingModule({
      imports: [TooltipHostComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();

    TestBed.inject(TooltipPanelSource).panel = StubTooltipPanelComponent;
    fixture = TestBed.createComponent(TooltipHostComponent);
    host = fixture.componentInstance;
    host.first = makeCharacter('先手');
    host.second = makeCharacter('後手');
    host.body = makeCharacter('ドラゴン');
    fixture.detectChanges();
    await fixture.whenStable();
    TestBed.inject(OverlayLayers).main = host.panelHost();

    table = TestBed.inject(TabletopService).currentTable;
    table.mode2d = true;
    table.hoverDetailPlacement = 'screen-edges';
    table.multiAngleEnabled = false;
    // The open, close and follow delays are stepped over rather than sat through. The clock still
    // runs with real time, so waiting for Angular to settle is not left stranded.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.spyOn(document, 'elementFromPoint').mockImplementation((x, y) => topmost.get(`${x},${y}`) ?? null);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    topmost.clear();
    vi.useRealTimers();
    fixture.destroy();
    for (const character of characters.splice(0)) character.destroy();
    table.mode2d = false;
    table.hoverDetailPlacement = 'piece';
    table.multiAngleEnabled = false;
  });

  it('shows one detail per edge seat while the table asks for screen edges', async () => {
    await hover('first-piece');

    expect(panels()).toHaveLength(4);
    expect(fixture.nativeElement.querySelectorAll('[data-testid="stub-panel"]')).toHaveLength(4);
  });

  describe('where the mouse rests as the detail opens', () => {
    const piece = () => fixture.nativeElement.querySelector('[data-testid="first-piece"]') as HTMLElement;

    it('opens nothing where something has come over the piece under a mouse at rest, as a panel opened over it', async () => {
      enter(piece(), 0, 10);

      standAt(document.body, 0, 10);
      await wait(OPEN_WAIT_MS * 3);

      expect(panels()).toHaveLength(0);
    });

    it('opens nothing once the mouse has gone off the piece, though the piece never heard it leave', async () => {
      enter(piece(), 0, 10);

      moveTo(document.body, 400, 300);
      await wait(OPEN_WAIT_MS * 3);

      expect(panels()).toHaveLength(0);
    });

    it('opens nothing while the mouse keeps moving on the piece, and opens once it rests', async () => {
      enter(piece(), 0, 10);
      const body = fixture.nativeElement.querySelector('[data-testid="piece-body"]') as HTMLElement;

      for (let step = 1; step <= 4; step++) {
        moveTo(body, step * 10, 10);
        await wait(OPEN_WAIT_MS / 2);
      }
      expect(panels()).toHaveLength(0);

      await wait(OPEN_WAIT_MS * 3);
      expect(panels()).toHaveLength(4);
    });

    it('opens for a piece that comes under a mouse at rest, told of it by the mouse coming onto it alone', async () => {
      standAt(piece(), 30, 40);
      piece().dispatchEvent(new MouseEvent('mouseover', { clientX: 30, clientY: 40, bubbles: true }));
      piece().dispatchEvent(new MouseEvent('mouseenter', { clientX: 30, clientY: 40 }));

      await wait(OPEN_WAIT_MS * 3);

      expect(panels()).toHaveLength(4);
    });

    it('opens nothing for a piece in another window than the one the mouse rests in', async () => {
      enter(piece(), 0, 10);
      const elsewhere = document.implementation.createHTMLDocument('elsewhere');
      vi.spyOn(elsewhere, 'elementFromPoint').mockReturnValue(piece());
      TestBed.inject(PointerDeviceService).mouseAt = { document: elsewhere, x: 0, y: 10 };

      await wait(OPEN_WAIT_MS * 3);

      expect(panels()).toHaveLength(0);
    });
  });

  it('opens no detail while it is asked to open none, as over a look on the ground locked in place', async () => {
    host.secondOff.set(true);
    fixture.detectChanges();
    await hover('second-piece');
    expect(panels()).toHaveLength(0);
    await unhover('second-piece');

    host.secondOff.set(false);
    fixture.detectChanges();
    await hover('second-piece');
    expect(panels()).toHaveLength(4);
  });

  it('keeps the detail shut where it is held back until the pointer has left the piece, and opens it on coming back', async () => {
    const piece = fixture.nativeElement.querySelector('[data-testid="first-piece"]') as HTMLElement;
    const detail = fixture.debugElement.query(By.css('[data-testid="first-piece"]')).injector.get(TooltipDirective);
    enter(piece);
    detail.holdBackUntilLeft();
    await wait(OPEN_WAIT_MS);
    moveTo(piece, 0, 10);
    await wait(OPEN_WAIT_MS);
    expect(panels()).toHaveLength(0);
    await unhover('first-piece');
    await hover('first-piece');
    expect(panels()).toHaveLength(4);

    detail.holdBackUntilLeft();
    fixture.detectChanges();
    expect(panels()).toHaveLength(0);
  });

  describe('on a table where what the pointer is over is the piece a press would take up, as an adventure keeps', () => {
    let pointing: PointedPieceService;
    let unfollow: () => void;
    const element = (testId: string) => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`) as HTMLElement;
    const pointOut = async (piece: TabletopObject | null, ms: number) => {
      pointing.point(piece as GameCharacter | null);
      TestBed.tick();
      await wait(ms);
      fixture.detectChanges();
    };

    beforeEach(() => {
      pointing = TestBed.inject(PointedPieceService);
      unfollow = pointing.follow();
      TestBed.inject(MoveWardenService).current = {} as MoveWarden;
      TestBed.tick();
    });

    afterEach(() => {
      TestBed.inject(MoveWardenService).current = null;
      unfollow();
    });

    it('opens the detail of a piece only while it is pointed out, closes it as a thing behind is, and opens it again', async () => {
      await hover('first-piece');
      expect(panels()).toHaveLength(0);

      await pointOut(host.first, OPEN_WAIT_MS);
      expect(panels()).toHaveLength(4);

      await pointOut(null, CLOSE_WAIT_MS);
      expect(panels()).toHaveLength(0);

      await pointOut(host.first, OPEN_WAIT_MS);
      expect(panels()).toHaveLength(4);

      await pointOut(host.second, OPEN_WAIT_MS);
      expect(panels()).toHaveLength(4);
      await pointOut(host.second, CLOSE_WAIT_MS);
      expect(panels()).toHaveLength(0);
    });

    it('keeps the detail of a piece held back shut as it is pointed out, until the pointer has left it', async () => {
      const detail = fixture.debugElement.query(By.css('[data-testid="first-piece"]')).injector.get(TooltipDirective);
      enter(element('first-piece'));
      detail.holdBackUntilLeft();

      await pointOut(host.first, OPEN_WAIT_MS);
      expect(panels()).toHaveLength(0);

      await unhover('first-piece');
      await hover('first-piece');
      expect(panels()).toHaveLength(4);
    });

    it('keeps it open while the pointer goes over the piece another is pointed out from, as onto the detail itself', async () => {
      await pointOut(host.first, 0);
      await hover('first-piece');
      expect(panels()).toHaveLength(4);

      moveTo(element('second-piece'), 600, 600);
      TestBed.inject(PointerDeviceService).mouseAt = { document, x: 600, y: 600 };
      await pointOut(null, CLOSE_WAIT_MS);
      expect(panels()).toHaveLength(4);
    });

    it('lets a row inside a piece, which takes a press of its own, show its detail with no piece pointed out', async () => {
      table.hoverDetailPlacement = 'piece';
      const head = makeCharacter('頭');
      host.part.set(head);
      fixture.detectChanges();

      enter(element('body-piece'));
      enter(element('part-row'));
      await wait(OPEN_WAIT_MS);
      fixture.detectChanges();

      expect(panels().map((panel) => panel.tabletopObject)).toEqual([head]);
    });

    it('leaves a detail a finger opened as it is, whatever is pointed out', async () => {
      const viewport = TestBed.inject(ViewportService) as unknown as { _isTouch: { set(touch: boolean): void } };
      viewport._isTouch.set(true);
      try {
        const piece = element('first-piece');
        moveTo(piece, 5, 5);
        for (const [type, fingers] of [
          ['touchstart', 1],
          ['touchend', 0],
        ] as const) {
          const event = new Event(type, { bubbles: true });
          const touch = { clientX: 5, clientY: 5 };
          Object.defineProperty(event, 'changedTouches', { value: [touch] });
          Object.defineProperty(event, 'touches', { value: fingers > 0 ? [touch] : [] });
          piece.dispatchEvent(event);
        }
        fixture.detectChanges();
        expect(panels()).toHaveLength(4);

        await pointOut(host.first, OPEN_WAIT_MS);
        await pointOut(host.second, CLOSE_WAIT_MS);
        expect(panels()).toHaveLength(4);
      } finally {
        viewport._isTouch.set(false);
      }
    });
  });

  it('opens no detail while something is being aimed over the table, and opens it again after', async () => {
    const aim = TestBed.inject(TableAimService);
    aim.set(true);
    await hover('second-piece');
    expect(panels()).toHaveLength(0);
    await unhover('second-piece');

    aim.set(false);
    await hover('second-piece');
    expect(panels()).toHaveLength(4);
  });

  it('fetches the detail the first time a piece asks for it, and shows it once it arrives', async () => {
    TestBed.inject(TooltipPanelSource).panel = null;
    let deliver!: (panel: typeof StubTooltipPanelComponent) => void;
    TestBed.inject(TooltipPanelSource).load = () => new Promise((resolve) => (deliver = resolve));

    await hover('first-piece');
    expect(panels()).toHaveLength(0);

    deliver(StubTooltipPanelComponent);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(panels()).toHaveLength(4);
  });

  it('does not show a detail that arrives after the pointer has left the piece', async () => {
    TestBed.inject(TooltipPanelSource).panel = null;
    let deliver!: (panel: typeof StubTooltipPanelComponent) => void;
    TestBed.inject(TooltipPanelSource).load = () => new Promise((resolve) => (deliver = resolve));

    await hover('first-piece');
    await unhover('first-piece');
    deliver(StubTooltipPanelComponent);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(panels()).toHaveLength(0);
  });

  it('opens a detail that arrives only where the mouse still rests on the piece, in the window it rests in', async () => {
    TestBed.inject(TooltipPanelSource).panel = null;
    let deliver!: (panel: typeof StubTooltipPanelComponent) => void;
    TestBed.inject(TooltipPanelSource).load = () => new Promise((resolve) => (deliver = resolve));
    const layerFor = vi.spyOn(TestBed.inject(OverlayLayers), 'layerFor');

    await hover('first-piece');
    standAt(document.body, 0, 10);
    deliver(StubTooltipPanelComponent);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(panels()).toHaveLength(0);

    await hover('first-piece');
    expect(panels()).toHaveLength(4);
    expect(layerFor).toHaveBeenCalledWith(document);
  });

  it('lets go of what it listened to once its panels are taken away with the window they stood in', async () => {
    await hover('first-piece');
    const letGo = vi.spyOn(document.body, 'removeEventListener');

    host.panelHost().clear();

    expect(letGo.mock.calls.map(([type]) => type)).toContain('mousedown');
  });

  it('asks the reader to reload once when the detail cannot be fetched, and does not ask for it again', async () => {
    const source = TestBed.inject(TooltipPanelSource);
    source.panel = null;
    const load = vi.fn(() => Promise.reject(new Error('chunk gone')));
    source.load = load;
    const tellReloadNeeded = vi
      .spyOn(TestBed.inject(ReloadNoticeService), 'tellReloadNeeded')
      .mockImplementation(() => {});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    await hover('first-piece');
    await fixture.whenStable();
    await unhover('first-piece');
    await hover('first-piece');
    await fixture.whenStable();

    expect(load).toHaveBeenCalledTimes(1);
    expect(tellReloadNeeded).toHaveBeenCalledTimes(1);
    expect(source.failed).toBe(true);
    expect(panels()).toHaveLength(0);
    warn.mockRestore();
    tellReloadNeeded.mockRestore();
  });

  describe('a row inside a piece that shows the detail of another, as a part listed on its body', () => {
    const element = (testId: string) => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`) as HTMLElement;
    const shown = () => panels().map((panel) => panel.tabletopObject);

    /** The pointer coming onto the row from outside the piece, which it enters on the way. */
    async function hoverRow(): Promise<void> {
      enter(element('body-piece'));
      enter(element('part-row'));
      await wait(OPEN_WAIT_MS);
      fixture.detectChanges();
    }

    function tap(target: HTMLElement): void {
      for (const [type, fingers] of [
        ['touchstart', 1],
        ['touchend', 0],
      ] as const) {
        const event = new Event(type, { bubbles: true });
        const touch = { clientX: 5, clientY: 5 };
        Object.defineProperty(event, 'changedTouches', { value: [touch] });
        Object.defineProperty(event, 'touches', { value: fingers > 0 ? [touch] : [] });
        target.dispatchEvent(event);
      }
    }

    let head: GameCharacter;

    beforeEach(() => {
      table.hoverDetailPlacement = 'piece';
      head = makeCharacter('頭');
      host.part.set(head);
      fixture.detectChanges();
    });

    it('shows the detail of the row alone while the pointer is on the row', async () => {
      await hoverRow();

      expect(shown()).toEqual([head]);
    });

    it('takes the place of the detail of the piece when the pointer comes onto the row from the piece', async () => {
      await hover('body-piece');
      expect(shown()).toEqual([host.body]);

      await hover('part-row');

      expect(shown()).toEqual([head]);
    });

    it('goes away once the pointer has left the row and the piece', async () => {
      await hoverRow();

      element('part-row').dispatchEvent(new MouseEvent('mouseleave'));
      element('body-piece').dispatchEvent(new MouseEvent('mouseleave'));
      await wait(CLOSE_WAIT_MS);

      expect(shown()).toEqual([]);
    });

    it('gives way to the detail of the piece when the pointer leaves the row for the rest of the piece', async () => {
      await hoverRow();

      standAt(element('body-picture'), 0, 30);
      element('part-row').dispatchEvent(
        new MouseEvent('mouseleave', { relatedTarget: element('body-picture'), clientX: 0, clientY: 30 })
      );
      await wait(OPEN_WAIT_MS);

      expect(shown()).toEqual([host.body]);
    });

    it('keeps the detail of a piece held back shut when the pointer leaves the row for the rest of the piece', async () => {
      enter(element('body-piece'));
      fixture.debugElement
        .query(By.css('[data-testid="body-piece"]'))
        .injector.get(TooltipDirective)
        .holdBackUntilLeft();
      enter(element('part-row'));
      await wait(OPEN_WAIT_MS);
      fixture.detectChanges();
      standAt(element('body-picture'), 0, 30);
      element('part-row').dispatchEvent(
        new MouseEvent('mouseleave', { relatedTarget: element('body-picture'), clientX: 0, clientY: 30 })
      );
      await wait(CLOSE_WAIT_MS);

      expect(shown()).toEqual([]);
    });

    it('leaves the detail of the piece to show over a row with no detail of its own', async () => {
      host.part.set(null);
      fixture.detectChanges();

      await hoverRow();

      expect(shown()).toEqual([host.body]);
    });

    it('shows the detail of the row for a tap on it on a touch screen, and puts it away at the next', async () => {
      vi.spyOn(TestBed.inject(ViewportService), 'isTouch').mockReturnValue(true);

      tap(element('part-row'));
      expect(shown()).toEqual([head]);

      tap(element('part-row'));
      expect(shown()).toEqual([]);

      tap(element('body-picture'));
      expect(shown()).toEqual([host.body]);
    });

    it('shows the detail of the piece for a tap on a row with no detail of its own', async () => {
      vi.spyOn(TestBed.inject(ViewportService), 'isTouch').mockReturnValue(true);
      host.part.set(null);
      fixture.detectChanges();

      tap(element('part-row'));

      expect(shown()).toEqual([host.body]);
    });
  });

  describe('a detail still on its way on a touch screen', () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    function touchEvent(type: string, x: number, y: number, fingersDown: number): Event {
      const event = new Event(type, { bubbles: true, cancelable: true });
      const touch = { clientX: x, clientY: y };
      Object.defineProperty(event, 'changedTouches', { value: [touch] });
      Object.defineProperty(event, 'touches', { value: fingersDown > 0 ? [touch] : [] });
      return event;
    }

    async function tap(testId: string): Promise<void> {
      const piece = fixture.nativeElement.querySelector(`[data-testid="${testId}"]`) as HTMLElement;
      piece.dispatchEvent(touchEvent('touchstart', 5, 5, 1));
      piece.dispatchEvent(touchEvent('touchend', 5, 5, 0));
      await Promise.resolve();
    }

    async function waitForDetail(): Promise<(panel: typeof StubTooltipPanelComponent) => void> {
      TestBed.inject(TooltipPanelSource).panel = null;
      let deliver!: (panel: typeof StubTooltipPanelComponent) => void;
      TestBed.inject(TooltipPanelSource).load = () => new Promise((resolve) => (deliver = resolve));
      vi.spyOn(TestBed.inject(ViewportService), 'isTouch').mockReturnValue(true);
      await tap('first-piece');
      return (panel) => deliver(panel);
    }

    async function arrive(deliver: (panel: typeof StubTooltipPanelComponent) => void): Promise<void> {
      deliver(StubTooltipPanelComponent);
      await fixture.whenStable();
      fixture.detectChanges();
    }

    it('opens a tapped detail beside the tap, in the layer of the window the piece stands in', async () => {
      table.hoverDetailPlacement = 'piece';
      vi.spyOn(TestBed.inject(ViewportService), 'isTouch').mockReturnValue(true);
      const layerFor = vi.spyOn(TestBed.inject(OverlayLayers), 'layerFor');

      await tap('first-piece');
      fixture.detectChanges();

      expect(panels().map((panel) => [panel.left, panel.top])).toEqual([[5, 5]]);
      expect(layerFor).toHaveBeenCalledWith(document);
    });

    it('shows the detail of the tapped piece once it arrives', async () => {
      const deliver = await waitForDetail();

      await arrive(deliver);

      expect(panels()).toHaveLength(4);
    });

    it('does not show it once the table has been touched somewhere else', async () => {
      const deliver = await waitForDetail();

      document.body.dispatchEvent(touchEvent('touchstart', 400, 400, 1));
      await arrive(deliver);

      expect(panels()).toHaveLength(0);
    });

    it('does not show it once a pointer has gone down somewhere else', async () => {
      const deliver = await waitForDetail();

      document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
      await arrive(deliver);

      expect(panels()).toHaveLength(0);
    });

    it('still shows it when the touch lands on the piece itself', async () => {
      const deliver = await waitForDetail();
      const piece = fixture.nativeElement.querySelector('[data-testid="piece-body"]') as HTMLElement;

      piece.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
      await arrive(deliver);

      expect(panels()).toHaveLength(4);
    });

    it('stops listening for touches elsewhere once the wait is over', async () => {
      const bodyAdd = vi.spyOn(document.body, 'addEventListener');
      const bodyRemove = vi.spyOn(document.body, 'removeEventListener');
      const deliver = await waitForDetail();
      const waitingListeners = bodyAdd.mock.calls.filter(([type]) => type === 'pointerdown');
      expect(waitingListeners).toHaveLength(1);

      await arrive(deliver);

      expect(bodyRemove.mock.calls.filter(([type]) => type === 'pointerdown')).toHaveLength(1);
    });
  });

  it('turns each detail toward the edge it belongs to', async () => {
    await hover('first-piece');

    const instances = [...panels()];
    expect(instances.map((instance) => instance.rotationDegrees)).toEqual([0, 90, 180, 270]);
    expect(instances.map((instance) => instance.edgeSeat?.edge)).toEqual(['bottom', 'left', 'top', 'right']);
    expect(instances.every((instance) => instance.tabletopObject === host.first)).toBe(true);
  });

  it('seats two along each long edge of a wide screen', async () => {
    setViewport(1920, 1080);
    await hover('first-piece');

    expect(panels()).toHaveLength(6);
  });

  it('keeps the single detail beside the piece while the table asks for that', async () => {
    table.hoverDetailPlacement = 'piece';
    table.multiAngleEnabled = true;
    await hover('first-piece', -10, 0);

    const instances = [...panels()];
    expect(instances).toHaveLength(1);
    expect(instances[0].edgeSeat).toBeNull();
    expect(instances[0].rotationDegrees).toBe(90);
  });

  it('turns a tapped detail toward the side the piece was tapped from, as one the mouse came onto', async () => {
    table.hoverDetailPlacement = 'piece';
    table.multiAngleEnabled = true;
    vi.spyOn(TestBed.inject(ViewportService), 'isTouch').mockReturnValue(true);
    const piece = fixture.nativeElement.querySelector('[data-testid="first-piece"]') as HTMLElement;
    for (const [type, fingers] of [
      ['touchstart', 1],
      ['touchend', 0],
    ] as const) {
      const event = new Event(type, { bubbles: true, cancelable: true });
      const touch = { clientX: -10, clientY: 0 };
      Object.defineProperty(event, 'changedTouches', { value: [touch] });
      Object.defineProperty(event, 'touches', { value: fingers > 0 ? [touch] : [] });
      piece.dispatchEvent(event);
    }
    await Promise.resolve();
    fixture.detectChanges();

    expect(panels().map((panel) => panel.rotationDegrees)).toEqual([90]);
  });

  it('keeps the single upright detail outside 2D mode', async () => {
    table.mode2d = false;
    await hover('first-piece', -10, 0);

    const instances = [...panels()];
    expect(instances).toHaveLength(1);
    expect(instances[0].edgeSeat).toBeNull();
    expect(instances[0].rotationDegrees).toBe(0);
  });

  it('takes every detail away when the pointer leaves the piece', async () => {
    await hover('first-piece');
    expect(panels()).toHaveLength(4);

    await unhover('first-piece');

    expect(panels()).toHaveLength(0);
  });

  it('takes the details of one piece away when another is hovered', async () => {
    await hover('first-piece');
    await hover('second-piece');

    const instances = [...panels()];
    expect(instances).toHaveLength(4);
    expect(instances.every((instance) => instance.tabletopObject === host.second)).toBe(true);
  });

  it('puts the detail beside a piece away once the piece is moved, and keeps it through a change that moves nothing', async () => {
    table.hoverDetailPlacement = 'piece';
    await hover('first-piece');
    const changed = { identifier: host.first.identifier, aliasName: host.first.aliasName, isSendFromSelf: true };

    objectChanged$.emit(changed);
    fixture.detectChanges();
    expect(panels()).toHaveLength(1);

    host.first.location.x += 50;
    objectChanged$.emit(changed);
    fixture.detectChanges();

    expect(panels()).toHaveLength(0);
  });

  it('keeps the details along the edges of the screen when their piece is moved', async () => {
    await hover('first-piece');

    host.first.location.x += 50;
    objectChanged$.emit({ identifier: host.first.identifier, aliasName: host.first.aliasName, isSendFromSelf: true });
    fixture.detectChanges();

    expect(panels()).toHaveLength(4);
  });

  it('takes the details away when the piece is deleted', async () => {
    await hover('first-piece');

    const objectChange = TestBed.inject(ObjectChangeService) as unknown as {
      _objectDeleted$: EventChannel<ObjectDeleteEvent>;
    };
    objectChange._objectDeleted$.emit({
      identifier: host.first.identifier,
      aliasName: host.first.aliasName,
      isSendFromSelf: true,
    });
    fixture.detectChanges();

    expect(panels()).toHaveLength(0);
  });

  it('places the details again when the screen changes size but not shape', async () => {
    await hover('first-piece');
    const before = [...panels()];
    const placements = before.map((instance) => instance.placementCount);

    setViewport(1100, 950);
    window.dispatchEvent(new Event('resize'));
    await wait(FOLLOW_WAIT_MS);
    fixture.detectChanges();

    const after = [...panels()];
    expect(after).toEqual(before);
    expect(after.map((instance) => instance.placementCount)).toEqual(placements.map((count) => count + 1));
  });

  it('builds the details again when the screen wants other seats', async () => {
    await hover('first-piece');
    const before = [...panels()];

    setViewport(1920, 1080);
    window.dispatchEvent(new Event('resize'));
    await wait(FOLLOW_WAIT_MS);
    fixture.detectChanges();

    const after = [...panels()];
    expect(after).toHaveLength(6);
    expect(after.some((instance) => before.includes(instance))).toBe(false);
  });

  describe('the detail under the pointer', () => {
    function coverPointerWith(panel: StubTooltipPanelComponent): void {
      panel.coveredArea = { left: 0, top: 0, right: 200, bottom: 200 };
    }

    async function movePointerTo(x: number, y: number): Promise<void> {
      const piece = fixture.nativeElement.querySelector('[data-testid="first-piece"]') as HTMLElement;
      piece.dispatchEvent(new MouseEvent('mousemove', { clientX: x, clientY: y }));
      await Promise.resolve();
    }

    it('hides the one detail lying over the pointer', async () => {
      await hover('first-piece');
      const [bottom, left, top, right] = [...panels()];
      coverPointerWith(bottom);

      await movePointerTo(100, 100);

      expect(bottom.pointerHidden).toBe(true);
      expect([left, top, right].map((panel) => panel.pointerHidden)).toEqual([false, false, false]);
    });

    it('shows it again once the pointer moves off it', async () => {
      await hover('first-piece');
      const bottom = panels()[0];
      coverPointerWith(bottom);
      await movePointerTo(100, 100);

      await movePointerTo(400, 400);

      expect(bottom.pointerHidden).toBe(false);
    });

    it('hides no more than one detail, however they overlap', async () => {
      await hover('first-piece');
      const [bottom, left] = [...panels()];
      coverPointerWith(bottom);
      coverPointerWith(left);

      await movePointerTo(100, 100);

      expect(bottom.pointerHidden).toBe(true);
      expect(left.pointerHidden).toBe(false);
    });

    it('brings a hidden detail back when there is no pointer to keep clear of', async () => {
      await hover('first-piece');
      const bottom = panels()[0];
      coverPointerWith(bottom);
      await movePointerTo(100, 100);
      expect(bottom.pointerHidden).toBe(true);

      vi.spyOn(TestBed.inject(ViewportService), 'isTouch').mockReturnValue(true);
      bottom.applyEdgePlacement();

      expect(bottom.pointerHidden).toBe(false);
    });

    it('looks again as soon as a detail has been placed', async () => {
      await hover('first-piece');
      const bottom = panels()[0];
      coverPointerWith(bottom);

      bottom.applyEdgePlacement();

      expect(bottom.pointerHidden).toBe(true);
    });

    it('hides none while the mouse is in another window than the details stand in', async () => {
      await hover('first-piece');
      const bottom = panels()[0];
      coverPointerWith(bottom);
      TestBed.inject(PointerDeviceService).mouseAt = {
        document: document.implementation.createHTMLDocument('elsewhere'),
        x: 100,
        y: 100,
      };

      bottom.applyEdgePlacement();

      expect(bottom.pointerHidden).toBe(false);
    });
  });

  it('still goes away when the seats are rebuilt on the way out', async () => {
    await hover('first-piece');
    const piece = fixture.nativeElement.querySelector('[data-testid="first-piece"]') as HTMLElement;
    piece.dispatchEvent(new MouseEvent('mouseleave'));

    setViewport(1920, 1080);
    window.dispatchEvent(new Event('resize'));
    await wait(FOLLOW_WAIT_MS);
    fixture.detectChanges();
    expect(panels()).toHaveLength(6);

    await wait(CLOSE_WAIT_MS);
    fixture.detectChanges();

    expect(panels()).toHaveLength(0);
  });

  it('watches the document and the window once for the whole showing', async () => {
    const bodyAdd = vi.spyOn(document.body, 'addEventListener');
    const bodyRemove = vi.spyOn(document.body, 'removeEventListener');
    const windowAdd = vi.spyOn(window, 'addEventListener');
    const windowRemove = vi.spyOn(window, 'removeEventListener');

    await hover('first-piece');

    expect(bodyAdd.mock.calls.filter(([type]) => type === 'mousedown')).toHaveLength(1);
    expect(bodyAdd.mock.calls.filter(([type]) => type === 'touchstart')).toHaveLength(1);
    expect(windowAdd.mock.calls.filter(([type]) => type === 'resize')).toHaveLength(1);

    await unhover('first-piece');

    expect(bodyRemove.mock.calls.filter(([type]) => type === 'mousedown')).toHaveLength(1);
    expect(bodyRemove.mock.calls.filter(([type]) => type === 'touchstart')).toHaveLength(1);
    expect(windowRemove.mock.calls.filter(([type]) => type === 'resize')).toHaveLength(1);
    expect(windowRemove.mock.calls.filter(([type]) => type === 'orientationchange')).toHaveLength(1);
  });

  it('leaves nothing listening once the details are gone', async () => {
    await hover('first-piece');
    await unhover('first-piece');

    const placementsBefore = 0;
    setViewport(1920, 1080);
    window.dispatchEvent(new Event('resize'));
    await wait(FOLLOW_WAIT_MS);
    fixture.detectChanges();

    expect(panels()).toHaveLength(placementsBefore);
    document.body.dispatchEvent(new MouseEvent('mousedown'));
    expect(panels()).toHaveLength(0);
  });

  it('takes the details away with the piece they belong to', async () => {
    await hover('first-piece');

    fixture.destroy();

    expect(panels()).toHaveLength(0);

    setViewport(1920, 1080);
    window.dispatchEvent(new Event('resize'));
    await wait(FOLLOW_WAIT_MS);

    expect(panels()).toHaveLength(0);
  });

  it('never asks an edge detail to notice the pointer', async () => {
    const listened: string[] = [];
    const original = Element.prototype.addEventListener;
    const spy = vi.spyOn(Element.prototype, 'addEventListener').mockImplementation(function (
      this: Element,
      type: string,
      listener: EventListenerOrEventListenerObject | null,
      options?: boolean | AddEventListenerOptions
    ) {
      if (this.tagName.toLowerCase() === 'stub-tooltip-panel') listened.push(type);
      original.call(this, type, listener as EventListenerOrEventListenerObject, options);
    });

    await hover('first-piece');
    spy.mockRestore();

    expect(listened).toEqual([]);
  });
});
