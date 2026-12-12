import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { BALANCED_COLUMNS_PROPERTY, BalancedGridDirective } from '@axe/ui/directives/balanced-grid.directive';

@Component({
  template: `<div appBalancedGrid style="column-gap: 2px; padding-left: 2px; padding-right: 2px">
    @for (label of labels(); track label) {
      <button style="padding-left: 6px; padding-right: 6px; border-width: 0">
        <span>{{ label }}</span>
      </button>
    }
  </div>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BalancedGridDirective],
})
class GridHostComponent {
  readonly labels = signal(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i']);
}

describe('BalancedGridDirective', () => {
  let fixture: ComponentFixture<GridHostComponent>;
  let report: () => void;
  let observed: Element[];
  let disconnect: ReturnType<typeof vi.fn>;

  const grid = () => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('[appBalancedGrid]')!;
  const columns = () => grid().style.getPropertyValue(BALANCED_COLUMNS_PROPERTY);
  const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

  /** Gives the grid a content width and every label a width, as a browser would lay them out. */
  function size(contentWidth: number, labelWidth: number): void {
    Object.defineProperty(grid(), 'clientWidth', { configurable: true, value: contentWidth + 4 });
    for (const label of Array.from(grid().querySelectorAll('span'))) {
      Object.defineProperty(label, 'offsetWidth', { configurable: true, value: labelWidth });
    }
  }

  async function resized(contentWidth: number, labelWidth: number): Promise<void> {
    size(contentWidth, labelWidth);
    report();
    await frame();
  }

  beforeEach(async () => {
    observed = [];
    disconnect = vi.fn(() => (observed = []));
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: ResizeObserverCallback) {
          report = () => callback([], this as unknown as ResizeObserver);
        }
        observe(target: Element): void {
          observed.push(target);
        }
        disconnect = disconnect;
      }
    );
    TestBed.configureTestingModule({ imports: [GridHostComponent], providers: [...TEST_PROVIDERS] });
    fixture = TestBed.createComponent(GridHostComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    fixture.destroy();
    vi.unstubAllGlobals();
  });

  it('writes a count as soon as the grid is drawn, without waiting for a size to be reported', () => {
    expect(columns()).toBe('1');
  });

  it('splits nine tabs five and four where they do not stand in one row', async () => {
    await resized(530, 88);

    expect(columns()).toBe('5');
  });

  it('stands every tab in one row where they fit', async () => {
    await resized(925, 88);

    expect(columns()).toBe('9');
  });

  it('lays the tabs again when the panel narrows, three by three rather than four, four and one', async () => {
    await resized(530, 88);
    await resized(450, 88);

    expect(columns()).toBe('3');
  });

  it('lays the tabs again when a label widens, as when the language changes', async () => {
    await resized(360, 88);
    await resized(360, 150);

    expect(columns()).toBe('2');
  });

  it('watches the grid and the label of every tab, and a tab added to it', async () => {
    expect(observed).toContain(grid());
    expect(observed.filter((each) => each.tagName === 'SPAN')).toHaveLength(9);

    fixture.componentInstance.labels.update((labels) => [...labels, 'j']);
    fixture.detectChanges();
    await fixture.whenStable();
    await Promise.resolve();

    expect(observed.filter((each) => each.tagName === 'SPAN')).toHaveLength(10);
  });

  it('stops watching once the grid is gone', () => {
    disconnect.mockClear();
    fixture.destroy();

    expect(disconnect).toHaveBeenCalled();
  });
});

describe('BalancedGridDirective where the browser cannot watch sizes', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('still writes a count once the grid is drawn', async () => {
    vi.stubGlobal('ResizeObserver', undefined);
    TestBed.configureTestingModule({ imports: [GridHostComponent], providers: [...TEST_PROVIDERS] });
    const fixture = TestBed.createComponent(GridHostComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    const grid = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('[appBalancedGrid]')!;
    expect(grid.style.getPropertyValue(BALANCED_COLUMNS_PROPERTY)).toBe('1');
    fixture.destroy();
  });
});
