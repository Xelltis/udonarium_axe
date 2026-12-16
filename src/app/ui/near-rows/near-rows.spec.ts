import { ChangeDetectionStrategy, Component, inject, Injector, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NearRowDirective } from '@axe/ui/near-rows/near-row.directive';
import { NearRowDrawnDirective } from '@axe/ui/near-rows/near-row-drawn.directive';
import { firstIndex, NEAR_ROWS_LIST, NearRows, nextFillRows, RowHeights } from '@axe/ui/near-rows/near-rows';

const ROW_HEIGHT = 20;
const SIGHT = 100;
const KEYS = Array.from({ length: 50 }, (_, at) => `k${at}`);

@Component({
  imports: [NearRowDirective, NearRowDrawnDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div data-near-rows style="overflow-y: auto">
      @for (key of keys(); track key) {
        <ng-template #gap>
          <div
            class="gap"
            nearRowGap
            [uiNearRow]="rows"
            [nearRowKey]="key"
            nearRowKind="line"
            [attr.data-at]="$index"
            [style.height.px]="rows.heightOf(key, 'line')"
          ></div>
        </ng-template>
        <div
          *uiNearRowDrawn="rows; key: key; else gap"
          class="row"
          [uiNearRow]="rows"
          [nearRowKey]="key"
          nearRowKind="line"
          [attr.data-at]="$index"
          [attr.data-checked]="checked(key)"
        >
          <input [attr.aria-label]="key" />
        </div>
      }
    </div>
  `,
})
class ListHostComponent {
  readonly keys = signal(KEYS);
  readonly rows = new NearRows(inject(Injector), { guesses: { line: ROW_HEIGHT } });
  /** How many times each drawn row's bindings were checked. */
  readonly checks = new Map<string, number>();

  checked(key: string): string {
    this.checks.set(key, (this.checks.get(key) ?? 0) + 1);
    return '';
  }
}

describe('firstIndex', () => {
  it('is the first place a test holds that holds for every place after', () => {
    const edges = [0, 20, 40, 60, 80];

    expect(firstIndex(edges.length, (at) => edges[at] >= 35)).toBe(2);
    expect(firstIndex(edges.length, (at) => edges[at] >= 0)).toBe(0);
  });

  it('is the count where the test holds nowhere, and nought for no places', () => {
    expect(firstIndex(5, () => false)).toBe(5);
    expect(firstIndex(0, () => true)).toBe(0);
  });

  it('asks about a few places only', () => {
    const asked = vi.fn((at: number) => at >= 700);

    expect(firstIndex(1000, asked)).toBe(700);
    expect(asked.mock.calls.length).toBeLessThanOrEqual(10);
  });
});

describe('RowHeights', () => {
  it('takes a row not drawn yet to stand at the guess for its kind, or the fallback for a kind with none', () => {
    const heights = new RowHeights({ open: 48 }, 40);

    expect(heights.heightOf('a', 'open')).toBe(48);
    expect(heights.heightOf('a', 'table')).toBe(40);
  });

  it('remembers the height a row was drawn at, as a row of that kind', () => {
    const heights = new RowHeights({ open: 48 }, 40);
    heights.remember('a', 'open', 61);

    expect(heights.heightOf('a', 'open')).toBe(61);
    expect(heights.heightOf('a', 'folded')).toBe(40);
  });

  it('guesses rows not drawn yet at the average of those drawn, and answers when the guess moves', () => {
    const heights = new RowHeights({ open: 48 }, 40);

    expect(heights.remember('a', 'open', 50)).toBe(true);
    expect(heights.remember('b', 'open', 50)).toBe(false);
    expect(heights.remember('c', 'open', 62)).toBe(true);
    expect(heights.heightOf('z', 'open')).toBe(54);
  });

  it('leaves the guess where it stands while the average strays from it by a little', () => {
    const heights = new RowHeights({}, 40);
    heights.remember('a', 'table', 24);

    expect(heights.remember('b', 'table', 25)).toBe(false);
    expect(heights.remember('c', 'table', 23)).toBe(false);
    expect(heights.heightOf('z', 'table')).toBe(24);
    expect(heights.remember('d', 'table', 40)).toBe(true);
    expect(heights.heightOf('z', 'table')).toBe(28);
  });

  it('counts a row drawn again at another height once', () => {
    const heights = new RowHeights({}, 40);
    heights.remember('a', 'open', 50);
    heights.remember('b', 'open', 50);
    heights.remember('a', 'open', 70);

    expect(heights.heightOf('z', 'open')).toBe(60);
  });

  it('lets go of the drawn heights once the rows change width, keeping the guess until rows are drawn again', () => {
    const heights = new RowHeights({}, 40);
    heights.remember('a', 'open', 50);
    heights.forget();

    expect(heights.heightOf('a', 'open')).toBe(50);
    heights.remember('b', 'open', 70);
    expect(heights.heightOf('a', 'open')).toBe(70);
  });
});

describe('nextFillRows', () => {
  it('draws more rows a go while they take little time to draw, up to twice as many', () => {
    expect(nextFillRows(4, 6)).toBe(8);
    expect(nextFillRows(4, 1)).toBe(8);
  });

  it('draws fewer rows a go once they take long, and never none', () => {
    expect(nextFillRows(8, 24)).toBe(4);
    expect(nextFillRows(2, 100)).toBe(1);
  });
});

describe('NearRows', () => {
  let fixture: ComponentFixture<ListHostComponent>;
  let scroller: HTMLElement;
  let scrollTop = 0;
  let measurable = true;
  let idles: IdleRequestCallback[] = [];

  const view = () => document.defaultView as Window & Partial<Pick<Window, 'requestIdleCallback'>>;
  const drawn = () =>
    [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.row')].map((row) =>
      Number(row.dataset['at'])
    );
  const gaps = () => [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.gap')];
  const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, at) => from + at);

  function standRows(): void {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (!measurable) return new DOMRect(0, 0, 0, 0);
      if (this.hasAttribute(NEAR_ROWS_LIST)) return new DOMRect(0, 0, 200, SIGHT);
      const at = Number((this as HTMLElement).dataset?.['at'] ?? NaN);
      if (Number.isNaN(at)) return new DOMRect(0, 0, 0, 0);
      return new DOMRect(0, at * ROW_HEIGHT - scrollTop, 200, ROW_HEIGHT);
    });
  }

  function holdIdles(): void {
    idles = [];
    Object.defineProperty(view(), 'requestIdleCallback', {
      value: (callback: IdleRequestCallback) => idles.push(callback),
      configurable: true,
    });
    Object.defineProperty(view(), 'cancelIdleCallback', { value: () => undefined, configurable: true });
  }

  function letIdlesGo(): void {
    delete (view() as { requestIdleCallback?: unknown }).requestIdleCallback;
    delete (view() as { cancelIdleCallback?: unknown }).cancelIdleCallback;
  }

  async function scrollTo(top: number): Promise<void> {
    scrollTop = top;
    scroller.dispatchEvent(new Event('scroll'));
    await fixture.whenStable();
  }

  async function stand(): Promise<void> {
    fixture = TestBed.createComponent(ListHostComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    await fixture.whenStable();
    scroller = (fixture.nativeElement as HTMLElement).querySelector(`[${NEAR_ROWS_LIST}]`)!;
    Object.defineProperty(scroller, 'scrollTop', { get: () => scrollTop, configurable: true });
  }

  async function standAgain(): Promise<void> {
    fixture.destroy();
    (fixture.nativeElement as HTMLElement).remove();
    await stand();
  }

  async function idle(): Promise<void> {
    for (const callback of idles.splice(0)) callback({ didTimeout: false, timeRemaining: () => 50 });
    await fixture.whenStable();
  }

  async function idleUntilDone(): Promise<void> {
    for (let turn = 0; turn < 60 && idles.length > 0; turn += 1) await idle();
  }

  beforeEach(async () => {
    scrollTop = 0;
    measurable = true;
    standRows();
    holdIdles();
    await TestBed.configureTestingModule({ imports: [ListHostComponent] }).compileComponents();
    await stand();
  });

  afterEach(() => {
    fixture.destroy();
    (fixture.nativeElement as HTMLElement).remove();
    letIdlesGo();
    vi.restoreAllMocks();
  });

  it('draws only the rows in sight before the list is first shown', () => {
    expect(drawn()).toEqual(range(0, 5));
    expect(gaps()).toHaveLength(44);
    expect(gaps()[0].style.height).toBe(`${ROW_HEIGHT}px`);
  });

  it('draws the other rows a go each time the page is idle, nearest the sight first, until every row is drawn', async () => {
    await idle();
    expect(drawn()).toEqual(range(0, 7));

    await idleUntilDone();
    expect(drawn()).toEqual(range(0, 49));
    expect(gaps()).toHaveLength(0);
  });

  it('draws a row without checking again the rows drawn before', async () => {
    const before = new Map(fixture.componentInstance.checks);

    await idle();

    expect(drawn()).toEqual(range(0, 7));
    for (const key of KEYS.slice(0, 6)) expect(fixture.componentInstance.checks.get(key)).toBe(before.get(key));
  });

  it('draws more rows a go as the rows prove quick to draw', async () => {
    vi.spyOn(performance, 'now').mockReturnValue(0);

    await idle();
    await idle();
    expect(drawn()).toEqual(range(0, 11));

    await idle();
    expect(drawn()).toEqual(range(0, 19));
  });

  it('draws the other rows after a short wait where the browser cannot tell when it is idle', async () => {
    fixture.destroy();
    (fixture.nativeElement as HTMLElement).remove();
    letIdlesGo();
    await stand();

    for (let wait = 0; wait < 20 && drawn().length <= 6; wait += 1) {
      await new Promise((resolve) => setTimeout(resolve, 25));
      await fixture.whenStable();
    }

    expect(drawn().length).toBeGreaterThan(6);
  });

  it('stands the gaps at the height the rows were drawn at before the list is first shown', async () => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('row') ? 30 : 0;
    });
    await standAgain();

    expect(gaps()[0].style.height).toBe('30px');
  });

  it('draws the rows come into sight at once as the list scrolls, with those half a sight ahead of the way it scrolls', async () => {
    await scrollTo(400);
    expect(drawn()).toEqual([...range(0, 5), ...range(19, 27)]);

    await scrollTo(300);
    expect(drawn()).toEqual([...range(0, 5), ...range(12, 27)]);
  });

  it('draws next the rows ahead of the way the list last scrolled, before those as near behind it', async () => {
    await scrollTo(400);
    await scrollTo(420);
    expect(drawn()).toEqual([...range(0, 5), ...range(19, 28)]);

    await idle();
    expect(drawn()).toEqual([...range(0, 5), ...range(19, 30)]);
  });

  it('reads the edges of a few rows only as the list scrolls, however long it is', async () => {
    const read = vi.mocked(Element.prototype.getBoundingClientRect);
    read.mockClear();

    scrollTop = 400;
    scroller.dispatchEvent(new Event('scroll'));
    const rowsRead = read.mock.contexts.filter((element) => (element as HTMLElement).dataset?.['at'] !== undefined);

    expect(rowsRead.length).toBeLessThanOrEqual(24);
  });

  it('reads nothing as the list scrolls once every row is drawn', async () => {
    await idleUntilDone();
    const read = vi.mocked(Element.prototype.getBoundingClientRect);
    read.mockClear();

    await scrollTo(400);

    expect(read).not.toHaveBeenCalled();
    expect(idles).toHaveLength(0);
  });

  it('starts a row taken off the list and put back later as a gap again', async () => {
    await idleUntilDone();

    fixture.componentInstance.keys.set(KEYS.slice(0, 10));
    await fixture.whenStable();
    await Promise.resolve();
    fixture.componentInstance.keys.set(KEYS);
    await fixture.whenStable();

    expect(drawn()).toEqual(range(0, 9));
    expect(gaps()).toHaveLength(40);
  });

  it('keeps a row moved within a turn drawn, as between folders', async () => {
    await idleUntilDone();

    fixture.componentInstance.keys.set([...KEYS].reverse());
    await fixture.whenStable();
    await Promise.resolve();

    expect(drawn()).toHaveLength(50);
    expect(gaps()).toHaveLength(0);
  });

  it('draws every row it cannot place, as a list that is not laid out, as they were drawn before', async () => {
    measurable = false;
    await standAgain();

    expect(drawn()).toEqual(range(0, 49));
  });

  it('leaves the rows as they are while the list cannot be measured, as when its panel is put away', async () => {
    measurable = false;
    await scrollTo(400);
    await idleUntilDone();

    expect(drawn()).toEqual(range(0, 5));
  });

  it('stops following what scrolls the list once the list is gone', () => {
    const review = vi.spyOn(scroller, 'getBoundingClientRect');
    fixture.destroy();
    review.mockClear();

    scroller.dispatchEvent(new Event('scroll'));

    expect(review).not.toHaveBeenCalled();
  });
});
