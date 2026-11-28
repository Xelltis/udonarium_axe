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

  it('brings what it lights into the part of a list that shows, once for as long as it stays lit', async () => {
    const row = mark('fab:turnFocus', { left: 90, top: 700, width: 260, height: 32 });
    const brought = vi.spyOn(row, 'scrollIntoView').mockImplementation(() => undefined);

    spotlight.show({ surface: 'fab', item: 'turnFocus', group: 'widgets' });
    fixture.detectChanges();
    await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));

    expect(brought).toHaveBeenCalledTimes(1);
    expect(brought).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest' });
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
