import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BorrowedGlobals } from '@axe/testing/borrowed-globals';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { askPanelNarrowBelow, injectPanelBodyFit } from '@axe/ui/components/ui-panel/panel-body';
import { PanelTabSlotComponent } from '@axe/ui/components/ui-panel/panel-tab-slot.component';

class FakeResizeObserver {
  static latest: FakeResizeObserver | null = null;

  constructor(readonly report: (entries: { contentRect: { width: number; height: number } }[]) => void) {
    FakeResizeObserver.latest = this;
  }

  observe(): void {}

  disconnect(): void {}
}

@Component({
  selector: 'held-content',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
})
class HeldComponent {
  readonly fit = injectPanelBodyFit();
}

const askedWidth = signal(600);

@Component({
  selector: 'wide-content',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
})
class WideComponent {
  constructor() {
    askPanelNarrowBelow(() => askedWidth());
  }
}

describe('PanelTabSlotComponent', () => {
  let fixture: ComponentFixture<PanelTabSlotComponent>;

  function ground(): HTMLElement {
    return fixture.nativeElement.querySelector('div') as HTMLElement;
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PanelTabSlotComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();

    fixture = TestBed.createComponent(PanelTabSlotComponent);
  });

  it('stands the ground where the bar leaves off', () => {
    fixture.componentRef.setInput('top', '28px');
    fixture.detectChanges();

    expect(ground().style.top).toBe('28px');
    expect(ground().style.padding).toBe('8px');
  });

  it('stands under the bar as high as what it holds, up to the height given, where its frame rises from the bottom of a phone', () => {
    fixture.componentRef.setInput('risenTo', 'calc(100dvh - 6rem)');
    fixture.detectChanges();

    expect(ground().classList.contains('static!')).toBe(true);
    expect(ground().style.maxHeight).toBe('calc(100dvh - 6rem)');

    fixture.componentRef.setInput('risenTo', null);
    fixture.detectChanges();

    expect(ground().classList.contains('static!')).toBe(false);
    expect(ground().style.maxHeight).toBe('');
  });

  it('shows what it holds while it is the panel being looked at', () => {
    fixture.detectChanges();

    expect(ground().style.display).toBe('');
  });

  it('keeps what it holds standing when another panel is looked at instead', () => {
    fixture.componentRef.setInput('active', false);
    fixture.detectChanges();

    expect(ground().style.display).toBe('none');
  });

  it('lets what it holds spill out of it when it is asked to', () => {
    fixture.componentRef.setInput('overflowVisible', true);
    fixture.detectChanges();

    expect(ground().style.overflow).toBe('visible');
  });

  it('offers somewhere for a panel to be built', () => {
    fixture.detectChanges();

    expect(fixture.componentInstance.content()).toBeTruthy();
    expect(fixture.componentInstance.scrollable().nativeElement).toBe(ground());
  });

  describe('laid out for the room it has', () => {
    const borrowed = new BorrowedGlobals();

    beforeEach(() => {
      borrowed.lend('ResizeObserver', FakeResizeObserver);
      fixture = TestBed.createComponent(PanelTabSlotComponent);
      fixture.detectChanges();
    });

    afterEach(() => {
      borrowed.giveBack();
    });

    function measure(width: number, height: number): void {
      FakeResizeObserver.latest!.report([{ contentRect: { width, height } }]);
      fixture.detectChanges();
    }

    it.each([
      { width: 200, height: 900, narrow: true, low: false },
      { width: 1200, height: 120, narrow: false, low: true },
      { width: 300, height: 180, narrow: true, low: false },
      { width: 700, height: 180, narrow: false, low: true },
      { width: 420, height: 420, narrow: false, low: false },
    ])('marks a body $width by $height narrow: $narrow, low: $low', ({ width, height, narrow, low }) => {
      measure(width, height);

      expect(ground().hasAttribute('data-panel-narrow')).toBe(narrow);
      expect(ground().hasAttribute('data-panel-low')).toBe(low);
    });

    it('marks a body neither narrow nor low while its frame fills the screen, however small the screen', () => {
      measure(342, 150);
      expect(ground().hasAttribute('data-panel-narrow')).toBe(true);

      fixture.componentRef.setInput('fillsScreen', true);
      fixture.detectChanges();

      expect(ground().hasAttribute('data-panel-narrow')).toBe(false);
      expect(ground().hasAttribute('data-panel-low')).toBe(false);
    });

    it('marks a body narrow below the width a part it holds asks for, for as long as the part stands', () => {
      askedWidth.set(600);
      measure(500, 900);
      expect(ground().hasAttribute('data-panel-narrow')).toBe(false);

      const wide = fixture.componentInstance.content().createComponent(WideComponent);
      fixture.detectChanges();
      expect(ground().hasAttribute('data-panel-narrow')).toBe(true);

      askedWidth.set(480);
      fixture.detectChanges();
      expect(ground().hasAttribute('data-panel-narrow')).toBe(false);

      askedWidth.set(600);
      fixture.detectChanges();
      wide.destroy();
      fixture.detectChanges();
      expect(ground().hasAttribute('data-panel-narrow')).toBe(false);
    });

    it('tells what it holds how its body is laid out, as the body changes size', () => {
      const held = fixture.componentInstance.content().createComponent(HeldComponent).instance;

      measure(200, 900);
      expect(held.fit()).toEqual({ narrow: true, low: false });

      measure(420, 420);
      expect(held.fit()).toEqual({ narrow: false, low: false });
    });
  });
});
