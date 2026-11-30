import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PlaceSpotlightService } from '@axe/application/ui/place-spotlight.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { UiPlaceSpotlightComponent } from '@axe/ui/components/place-spotlight/place-spotlight.component';

describe('UiPlaceSpotlightComponent', () => {
  let fixture: ComponentFixture<UiPlaceSpotlightComponent>;
  let spotlight: PlaceSpotlightService;
  let root: HTMLElement;
  const marked: HTMLElement[] = [];

  /** Puts an element on the page marked for the light, drawn where the box says. */
  function mark(spot: string, box: { left: number; top: number; width: number; height: number }, side?: string) {
    const element = document.createElement('button');
    element.setAttribute('data-spot', spot);
    if (side) element.setAttribute('data-spot-side', side);
    element.getBoundingClientRect = () =>
      ({ ...box, right: box.left + box.width, bottom: box.top + box.height }) as DOMRect;
    document.body.appendChild(element);
    marked.push(element);
    return element;
  }

  const ring = () => root.querySelector<HTMLElement>('[data-testid="place-spotlight"]');

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [UiPlaceSpotlightComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
    spotlight = TestBed.inject(PlaceSpotlightService);
    fixture = TestBed.createComponent(UiPlaceSpotlightComponent);
    root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    spotlight.clear();
    fixture.destroy();
    for (const element of marked.splice(0)) element.remove();
  });

  it('draws nothing while no place is lit', () => {
    expect(ring()).toBeNull();
  });

  it('draws a ring round the element marked as the place, a little off it, with a word beside it', () => {
    mark('fab:jukebox', { left: 100, top: 200, width: 32, height: 32 }, 'beside');

    spotlight.show({ surface: 'fab', item: 'jukebox', group: 'media' });
    fixture.detectChanges();

    expect(ring()?.style.left).toBe('96px');
    expect(ring()?.style.top).toBe('196px');
    expect(ring()?.style.width).toBe('40px');
    expect(root.querySelector('[data-testid="place-spotlight-words"]')?.textContent?.trim()).toBe('ここにあります');
  });

  it('takes no press itself, so that what is lit is pressed through it', () => {
    mark('fab:jukebox', { left: 100, top: 200, width: 32, height: 32 });
    spotlight.show({ surface: 'fab', item: 'jukebox', group: null });
    fixture.detectChanges();

    expect(ring()?.classList).toContain('pointer-events-none');
    expect(root.querySelector('[data-testid="place-spotlight-words"]')?.classList).toContain('pointer-events-none');
  });

  it('lights the part of the screen itself in place of an item that is not drawn', () => {
    mark('gmToolbar', { left: 300, top: 8, width: 400, height: 44 });

    spotlight.show({ surface: 'gmToolbar', item: 'turnIndicator', group: null });
    fixture.detectChanges();

    expect(ring()?.style.width).toBe('408px');
  });

  it('passes over a marked element that is not drawn, such as one inside a menu still shut', () => {
    mark('fab:jukebox', { left: 0, top: 0, width: 0, height: 0 });
    mark('fab', { left: 12, top: 12, width: 48, height: 48 });

    spotlight.show({ surface: 'fab', item: 'jukebox', group: 'media' });
    fixture.detectChanges();

    expect(ring()?.style.left).toBe('8px');
  });

  it('passes over a marked element kept in its place but hidden, for the one that is seen under the same mark', () => {
    const column = document.createElement('nav');
    column.style.visibility = 'hidden';
    document.body.appendChild(column);
    marked.push(column);
    column.appendChild(mark('fab:peerMenu', { left: 16, top: 76, width: 44, height: 44 }, 'beside'));
    mark('fab:peerMenu', { left: 90, top: 80, width: 260, height: 32 }, 'beside');

    spotlight.show({ surface: 'fab', item: 'peerMenu', group: null });
    fixture.detectChanges();

    expect(ring()?.style.left).toBe('86px');
    expect(ring()?.style.width).toBe('268px');
  });

  it('tells what is seen without the newer check some of the browsers it runs on do not have', () => {
    vi.spyOn(HTMLElement.prototype, 'checkVisibility').mockImplementation(() => {
      throw new TypeError('element.checkVisibility is not a function');
    });
    mark('fab:jukebox', { left: 100, top: 200, width: 32, height: 32 });

    spotlight.show({ surface: 'fab', item: 'jukebox', group: null });
    fixture.detectChanges();

    expect(ring()?.style.left).toBe('96px');
  });

  describe('what it lights in a list that scrolls', () => {
    /**
     * A box drawn where the numbers say, with a border a pixel wide and `holds` px of rows inside
     * it, holding a row marked for the light drawn where its own numbers say.
     */
    function listed(
      flow: string,
      shown: { top: number; bottom: number },
      row: { top: number; height: number },
      holds = 2000
    ): HTMLElement {
      const list = document.createElement('div');
      list.style.overflowY = flow;
      list.getBoundingClientRect = () => ({ ...shown, left: 80, right: 360, width: 280 }) as DOMRect;
      Object.defineProperty(list, 'clientTop', { get: () => 1 });
      Object.defineProperty(list, 'clientHeight', { get: () => shown.bottom - shown.top - 2 });
      Object.defineProperty(list, 'scrollHeight', { get: () => holds });
      document.body.appendChild(list);
      marked.push(list);
      const element = mark('fab:turnFocus', { left: 90, top: row.top, width: 260, height: row.height });
      list.appendChild(element);
      return list;
    }

    const frames = () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));

    it('is brought down into the part that shows by as little as shows it whole', () => {
      const list = listed('auto', { top: 12, bottom: 500 }, { top: 700, height: 32 });

      spotlight.show({ surface: 'fab', item: 'turnFocus', group: 'widgets' });
      fixture.detectChanges();

      expect(list.scrollTop).toBe(233);
    });

    it('is brought up into the part that shows where it is cut off above', () => {
      const list = listed('scroll', { top: 100, bottom: 500 }, { top: 40, height: 32 });
      list.scrollTop = 300;

      spotlight.show({ surface: 'fab', item: 'turnFocus', group: 'widgets' });
      fixture.detectChanges();

      expect(list.scrollTop).toBe(239);
    });

    it('is brought in by whole pixels, enough to show a row that stands a fraction past the edge', () => {
      const list = listed('auto', { top: 12, bottom: 500 }, { top: 467.4, height: 32 });

      spotlight.show({ surface: 'fab', item: 'turnFocus', group: 'widgets' });
      fixture.detectChanges();

      expect(list.scrollTop).toBe(1);
    });

    it('passes over a box cut to scroll that holds no more than it shows, for the list above it that does', () => {
      const outer = listed('auto', { top: 12, bottom: 500 }, { top: 700, height: 32 });
      const row = outer.firstElementChild as HTMLElement;
      const shelf = document.createElement('div');
      shelf.style.overflowY = 'auto';
      Object.defineProperty(shelf, 'clientHeight', { get: () => 40 });
      Object.defineProperty(shelf, 'scrollHeight', { get: () => 40 });
      outer.appendChild(shelf);
      shelf.appendChild(row);

      spotlight.show({ surface: 'fab', item: 'turnFocus', group: 'widgets' });
      fixture.detectChanges();

      expect(shelf.scrollTop).toBe(0);
      expect(outer.scrollTop).toBe(233);
    });

    it('is left alone where it already shows whole, and where the box only cuts off what runs past it', () => {
      const whole = listed('auto', { top: 12, bottom: 500 }, { top: 200, height: 32 });
      spotlight.show({ surface: 'fab', item: 'turnFocus', group: 'widgets' });
      fixture.detectChanges();
      expect(whole.scrollTop).toBe(0);
      spotlight.clear();
      whole.remove();

      const cut = listed('hidden', { top: 12, bottom: 500 }, { top: 700, height: 32 });
      spotlight.show({ surface: 'fab', item: 'turnFocus', group: 'widgets' });
      fixture.detectChanges();
      expect(cut.scrollTop).toBe(0);
    });

    it('is brought there once, and not again while somebody scrolls the list under the light', async () => {
      const list = listed('auto', { top: 12, bottom: 500 }, { top: 700, height: 32 });
      spotlight.show({ surface: 'fab', item: 'turnFocus', group: 'widgets' });
      fixture.detectChanges();

      list.scrollTop = 0;
      await frames();

      expect(list.scrollTop).toBe(0);
    });
  });

  it('goes out as soon as anything is pressed', () => {
    mark('fab:jukebox', { left: 100, top: 200, width: 32, height: 32 });
    spotlight.show({ surface: 'fab', item: 'jukebox', group: null });
    fixture.detectChanges();

    document.dispatchEvent(new Event('pointerdown'));
    fixture.detectChanges();

    expect(spotlight.shown()).toBeNull();
    expect(ring()).toBeNull();
  });
});
