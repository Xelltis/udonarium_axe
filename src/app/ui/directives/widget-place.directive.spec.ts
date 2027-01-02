import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { WidgetLayoutService } from '@axe/application/ui/widget-layout.service';
import { DOCK_ISLAND_GAP_PX, NO_DOCK_COLUMNS, tableRangeOf } from '@axe/domain/ui/panel-dock';
import { dockStandIns } from '@axe/testing/docked-stand-ins';

/** How far in from a docked column or band the table begins: the gaps either side of its island. */
const GAPS = 2 * DOCK_ISLAND_GAP_PX;
import { DraggableDirective } from '@axe/ui/directives/draggable.directive';
import {
  bottomMiddleFallback,
  bottomRightFallback,
  topLeftFallback,
  topMiddleFallback,
  topRightFallback,
  WidgetPlaceDirective,
} from '@axe/ui/directives/widget-place.directive';

@Component({
  imports: [DraggableDirective, WidgetPlaceDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (shown()) {
      <div
        class="fixed top-0 left-0"
        appDraggable
        [appWidgetPlace]="'probe'"
        [widgetFallback]="fallback"
        [widgetPlaceEnabled]="enabled()"
      ></div>
    }
  `,
})
class HostComponent {
  readonly shown = signal(true);
  readonly enabled = signal(true);
  readonly fallback = () => ({ left: 300, top: 40 });
}

describe('WidgetPlaceDirective', () => {
  let fixture: ComponentFixture<HostComponent>;
  let layout: WidgetLayoutService;

  beforeEach(() => {
    localStorage.removeItem('ui-widget-layout');
    TestBed.configureTestingModule({ imports: [HostComponent] });
    layout = TestBed.inject(WidgetLayoutService);
  });

  afterEach(() => {
    localStorage.removeItem('ui-widget-layout');
    TestBed.resetTestingModule();
  });

  async function render(): Promise<void> {
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function box(): HTMLElement | null {
    return fixture.nativeElement.querySelector('div');
  }

  function draggable(): DraggableDirective {
    return fixture.debugElement.query(By.directive(DraggableDirective)).injector.get(DraggableDirective);
  }

  it('puts the widget where the fallback says when nothing is remembered', async () => {
    await render();
    expect(box()!.style.left).toBe('300px');
    expect(box()!.style.top).toBe('40px');
  });

  it('puts the widget back where it was remembered', async () => {
    layout.remember('probe', { left: 120, top: 90 });
    await render();
    expect(box()!.style.left).toBe('120px');
    expect(box()!.style.top).toBe('90px');
  });

  it('writes the spot down when a drag ends', async () => {
    await render();
    box()!.style.left = '77px';
    box()!.style.top = '66px';
    draggable().onend.emit(new MouseEvent('mouseup'));
    expect(layout.spotOf('probe')).toEqual({ left: 77, top: 66 });
  });

  it('writes nothing down for a press that moved it nowhere, and goes on following its fallback', async () => {
    await render();
    draggable().onstart.emit(new MouseEvent('mousedown'));
    draggable().onend.emit(new MouseEvent('mouseup'));
    expect(layout.spotOf('probe')).toBeNull();
  });

  describe('as its own width changes', () => {
    /** Tells whoever watches the size of an element that it is so wide now. */
    let widen: (width: number) => void;

    beforeEach(() => {
      const watching: ResizeObserverCallback[] = [];
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(told: ResizeObserverCallback) {
            watching.push(told);
          }
          observe(): void {}
          disconnect(): void {}
        }
      );
      widen = (width) => {
        for (const told of watching) {
          told([{ contentRect: { width, height: 40 } } as ResizeObserverEntry], {} as ResizeObserver);
        }
      };
    });

    afterEach(() => vi.unstubAllGlobals());

    it('is put where it belongs again, by its fallback or where it was left, writing nothing down', async () => {
      await render();
      widen(505);
      box()!.style.left = '1px';
      widen(330);
      expect(box()!.style.left).toBe('300px');

      layout.remember('probe', { left: 120, top: 90 });
      widen(360);
      expect(box()!.style.left).toBe('120px');
      expect(layout.spotOf('probe')).toEqual({ left: 120, top: 90 });
    });

    it('is left alone as it is first measured, as it grows taller alone, and in a hand that has hold of it', async () => {
      await render();
      box()!.style.left = '77px';
      widen(330);
      widen(330);
      expect(box()!.style.left).toBe('77px');

      draggable().onstart.emit(new MouseEvent('mousedown'));
      widen(400);
      expect(box()!.style.left).toBe('77px');
    });
  });

  describe('as the window changes shape', () => {
    const wideAsFound = window.innerWidth;

    function windowWide(width: number): void {
      Object.defineProperty(window, 'innerWidth', { value: width, configurable: true, writable: true });
    }

    afterEach(() => windowWide(wideAsFound));

    it('draws a widget in from a narrow window, and back where it was left once the window is wide again, writing nothing down', async () => {
      windowWide(2000);
      layout.remember('probe', { left: 900, top: 90 });
      await render();
      expect(box()!.style.left).toBe('900px');

      windowWide(400);
      draggable().onsettle.emit();
      expect(box()!.style.left).toBe('392px');
      expect(layout.spotOf('probe')).toEqual({ left: 900, top: 90 });

      windowWide(2000);
      draggable().onsettle.emit();
      expect(box()!.style.left).toBe('900px');
      expect(layout.spotOf('probe')).toEqual({ left: 900, top: 90 });
    });

    it('keeps a widget left nowhere following its fallback, writing nothing down', async () => {
      windowWide(2000);
      await render();
      box()!.style.left = '55px';

      draggable().onsettle.emit();

      expect(box()!.style.left).toBe('300px');
      expect(layout.spotOf('probe')).toBeNull();
    });
  });

  it('writes the spot down when a drag is given up, the widget staying where the drag had it', async () => {
    await render();
    box()!.style.left = '140px';
    box()!.style.top = '20px';

    draggable().oncancel.emit();

    expect(layout.spotOf('probe')).toEqual({ left: 140, top: 20 });
  });

  it('writes nothing down as the widget goes away, where it was left or where its fallback put it', async () => {
    layout.remember('probe', { left: 120, top: 90 });
    await render();
    box()!.style.left = '210px';
    fixture.componentInstance.shown.set(false);
    fixture.detectChanges();
    expect(layout.spotOf('probe')).toEqual({ left: 120, top: 90 });

    layout.forget('probe');
    fixture.componentInstance.shown.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.componentInstance.shown.set(false);
    fixture.detectChanges();
    expect(layout.spotOf('probe')).toBeNull();
  });

  it('leaves the remembered spot alone when placing is switched off', async () => {
    layout.remember('probe', { left: 120, top: 90 });
    await render();

    box()!.style.left = '0px';
    box()!.style.top = '480px';
    fixture.componentInstance.enabled.set(false);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(layout.spotOf('probe')).toEqual({ left: 120, top: 90 });
  });

  it('neither places nor remembers while switched off', async () => {
    fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.enabled.set(false);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(box()!.style.left).not.toBe('300px');

    draggable().onend.emit(new MouseEvent('mouseup'));
    fixture.componentInstance.shown.set(false);
    fixture.detectChanges();
    expect(layout.spotOf('probe')).toBeNull();
  });

  it('keeps the widget to the width of the table while it places it, and leaves one placed by its host as wide as drawn', async () => {
    await render();
    expect(box()!.hasAttribute('data-table-fit')).toBe(true);

    fixture.componentInstance.enabled.set(false);
    fixture.detectChanges();

    expect(box()!.hasAttribute('data-table-fit')).toBe(false);
  });

  describe('beside panels docked at the sides', () => {
    async function dock(left: number): Promise<void> {
      dockStandIns({ left });
      TestBed.tick();
      await fixture.whenStable();
    }

    it('draws a widget in from them, and back where it was left once they are gone, remembering no other place', async () => {
      layout.remember('probe', { left: 120, top: 90 });
      await render();

      await dock(300);
      expect(box()!.style.left).toBe(`${300 + GAPS + 8}px`);
      expect(layout.spotOf('probe')).toEqual({ left: 120, top: 90 });

      await dock(0);
      expect(box()!.style.left).toBe('120px');
    });

    it('draws a widget in again when the window settles, and writes nothing down', async () => {
      layout.remember('probe', { left: 120, top: 90 });
      await render();
      await dock(300);
      box()!.style.left = '100px';

      draggable().onsettle.emit();

      expect(box()!.style.left).toBe(`${300 + GAPS + 8}px`);
      expect(layout.spotOf('probe')).toEqual({ left: 120, top: 90 });
    });

    it('writes nothing down for a press that moved the widget nowhere, nor as it goes away', async () => {
      layout.remember('probe', { left: 120, top: 90 });
      await render();
      await dock(300);

      draggable().onstart.emit(new MouseEvent('mousedown'));
      draggable().onend.emit(new MouseEvent('mouseup'));
      expect(layout.spotOf('probe')).toEqual({ left: 120, top: 90 });

      fixture.componentInstance.shown.set(false);
      fixture.detectChanges();
      expect(layout.spotOf('probe')).toEqual({ left: 120, top: 90 });
    });

    it('writes down where a hand drags the widget to', async () => {
      await render();
      await dock(300);

      draggable().onstart.emit(new MouseEvent('mousedown'));
      box()!.style.left = '500px';
      box()!.style.top = '60px';
      draggable().onend.emit(new MouseEvent('mouseup'));

      expect(layout.spotOf('probe')).toEqual({ left: 500, top: 60 });
    });

    it('stops a widget dragged over them at their edge', async () => {
      await render();
      await dock(300);

      box()!.style.left = '100px';
      draggable().onmove.emit(new MouseEvent('mousemove'));

      expect(box()!.style.left).toBe(`${300 + GAPS}px`);
    });
  });

  describe('under a band docked at the top', () => {
    async function dock(top: number): Promise<void> {
      dockStandIns({ top });
      TestBed.tick();
      await fixture.whenStable();
    }

    it('draws a widget down out of the band, and back where it was left once it is gone, remembering no other place', async () => {
      layout.remember('probe', { left: 120, top: 90 });
      await render();

      await dock(200);
      expect(box()!.style.top).toBe(`${200 + GAPS + 8}px`);
      expect(layout.spotOf('probe')).toEqual({ left: 120, top: 90 });

      await dock(0);
      expect(box()!.style.top).toBe('90px');
    });

    it('stops a widget dragged up over it at its edge', async () => {
      await render();
      await dock(200);

      box()!.style.top = '50px';
      draggable().onmove.emit(new MouseEvent('mousemove'));

      expect(box()!.style.top).toBe(`${200 + GAPS}px`);
    });
  });
});

describe('the places widgets start at', () => {
  const widget = (width: number, height = 40) => ({ offsetWidth: width, offsetHeight: height }) as HTMLElement;
  const whole = (width: number) => tableRangeOf({ width, height: 800 }, NO_DOCK_COLUMNS);
  const docked = tableRangeOf({ width: 1280, height: 800 }, { left: 300, right: 200, top: 0, bottom: 0 });

  it('stands a widget at the right of the window, a gap in, at the height given', () => {
    expect(topRightFallback(96)(widget(200), whole(1000))).toEqual({ left: 792, top: 96 });
  });

  it('keeps a widget wider than the window off its left edge', () => {
    expect(topRightFallback(8)(widget(200), whole(100))).toEqual({ left: 8, top: 8 });
  });

  it('stands it at the right of the table, a gap in from the panels docked there', () => {
    expect(topRightFallback(96)(widget(200), docked)).toEqual({ left: 1280 - 200 - GAPS - 8 - 200, top: 96 });
  });

  it('stands it at the bottom right under what stands down the right, and elsewhere on a table too low for that', () => {
    const place = bottomRightFallback({ gap: 12, below: 700, otherwise: { right: 250, top: 140 } });

    expect(place(widget(300), whole(1280))).toEqual({ left: 1280 - 300 - 8, top: 800 - 40 - 12 });
    const low = tableRangeOf({ width: 1280, height: 740 }, NO_DOCK_COLUMNS);
    expect(place(widget(300), low)).toEqual({ left: 1280 - 300 - 250, top: 140 });
  });

  it('stands it in from the top left of the table', () => {
    expect(topLeftFallback(12, 12)(widget(56), whole(1280))).toEqual({ left: 12, top: 12 });
    expect(topLeftFallback(12, 12)(widget(56), docked)).toEqual({ left: 300 + GAPS + 12, top: 12 });
  });

  it('counts the height given down from the top of the table, under a band docked at the top', () => {
    const banded = tableRangeOf({ width: 1280, height: 800 }, { left: 0, right: 0, top: 150, bottom: 0 });

    expect(topRightFallback(96)(widget(200), banded)).toEqual({ left: 1072, top: 150 + GAPS + 96 });
    expect(topMiddleFallback(12)(widget(400), banded)).toEqual({ left: 440, top: 150 + GAPS + 12 });
  });

  it('stands it in the middle across the table, at its head or its foot', () => {
    expect(topMiddleFallback(12)(widget(400), whole(1280))).toEqual({ left: 440, top: 12 });
    expect(topMiddleFallback(12)(widget(400), docked)).toEqual({ left: 490, top: 12 });
    expect(bottomMiddleFallback(16)(widget(400, 60), whole(1280))).toEqual({ left: 440, top: 724 });
    expect(bottomMiddleFallback(16)(widget(400, 60), docked)).toEqual({ left: 490, top: 724 });
  });
});
