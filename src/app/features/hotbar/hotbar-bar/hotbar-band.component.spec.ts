import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HotbarSlot } from '@axe/domain/hotbar/hotbar-slot';
import { HotbarBandComponent, type HotbarCellTouch } from '@axe/features/hotbar/hotbar-bar/hotbar-band.component';
import { emptyCellView, type HotbarCellView } from '@axe/features/hotbar/hotbar-cell-view';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('HotbarBandComponent', () => {
  let fixture: ComponentFixture<HotbarBandComponent>;

  const cell = (slotIndex: number, face: Partial<HotbarCellView> = {}): HotbarCellView => ({
    ...emptyCellView(slotIndex, `${(slotIndex + 1) % 10}`),
    slot: {} as HotbarSlot,
    label: 'ロングソード 命中力判定',
    note: '2d6+8',
    icon: 'casino',
    color: '#2e7d32',
    ...face,
  });
  const root = () => fixture.nativeElement as HTMLElement;
  const slots = () => [...root().querySelectorAll<HTMLButtonElement>('[data-testid="hotbar-slot"]')];
  const said = (part: string, within: Element = root()) =>
    within.querySelector(`[data-testid="${part}"]`)?.textContent?.trim();
  const bubble = () => root().querySelector<HTMLElement>('[data-testid="hotbar-bubble"]')!;
  function show(cells: readonly HotbarCellView[], more: Record<string, unknown> = {}): void {
    fixture.componentRef.setInput('cells', cells);
    for (const [name, value] of Object.entries(more)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
  }

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({ imports: [HotbarBandComponent], providers: [...TEST_PROVIDERS] });
    fixture = TestBed.createComponent(HotbarBandComponent);
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
  });

  it('tells each slot by its key, its name in full, what is said beside it, and its own colour', () => {
    show([cell(0), cell(9, { label: 'HPを減らす', note: ':HP-5' })]);

    const [first, last] = slots();
    expect([said('hotbar-slot-name', first), said('hotbar-slot-note', first)]).toEqual([
      'ロングソード 命中力判定',
      '2d6+8',
    ]);
    expect(first.getAttribute('aria-label')).toBe('1: ロングソード 命中力判定');
    expect(first.querySelector<HTMLElement>('[style*="gradient"]')?.style.background).toContain('#2e7d32');
    expect(last.getAttribute('aria-label')).toBe('0: HPを減らす');
  });

  it('leads a slot with the picture of the piece it names, and with its icon where there is none', () => {
    show([cell(0, { picture: 'leon.png', actorName: 'レオン' }), cell(1)]);

    const [pictured, plain] = slots();
    expect(pictured.querySelector('img')).not.toBeNull();
    expect(pictured.getAttribute('aria-label')).toContain('レオン');
    expect(plain.querySelector('img')).toBeNull();
    expect(plain.querySelector('.material-icons')?.textContent?.trim()).toBe('casino');
  });

  it('names a switch without which way it is, which its tag tells', () => {
    show([cell(0, { label: '暗闇: オフ（クリックでオン）', note: 'メニュー', mark: 'switch' })]);
    expect(said('hotbar-slot-name')).toBe('暗闇');
    expect(said('hotbar-slot-note')).toBeUndefined();
    expect(root().querySelector('[data-command-mark="off"]')).not.toBeNull();
  });

  describe('as it is given another width', () => {
    let resize: (width: number) => void;
    const row = () => slots()[0].parentElement!;
    const name = () => root().querySelector<HTMLElement>('[data-testid="hotbar-slot-name"]')!;

    beforeEach(() => {
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(tell: (entries: unknown[]) => void) {
            resize = (width) => {
              tell([{ contentRect: { width, height: 44 } }]);
              fixture.detectChanges();
            };
          }
          observe(): void {}
          disconnect(): void {}
        }
      );
      show([cell(0, { picture: 'leon.png' })]);
    });

    afterEach(() => vi.unstubAllGlobals());

    it('gives the name a line more in place of what is said beside it, and leaves the picture out last of all', () => {
      resize(1250);
      expect(name().classList).toContain('line-clamp-2');
      expect(said('hotbar-slot-note')).toBe('2d6+8');

      resize(830);
      expect(name().classList).toContain('line-clamp-3');
      expect(said('hotbar-slot-note')).toBeUndefined();
      expect(root().querySelector('img')).not.toBeNull();

      resize(560);
      expect(root().querySelector('img')).toBeNull();
      expect(said('hotbar-slot-name')).toBe('ロングソード 命中力判定');
    });

    it('stands in two rows only where there is the height for them, and one would leave the names too little', () => {
      const toRow = () => row().style.gridTemplateColumns.match(/repeat\((\d+)/)?.[1];
      resize(490);
      expect(toRow()).toBe('10');

      fixture.componentRef.setInput('twoRows', true);
      fixture.detectChanges();
      expect(toRow()).toBe('5');
      expect(name().classList).toContain('line-clamp-3');

      resize(1250);
      expect(toRow()).toBe('10');
    });
  });

  it('draws a picture of a whole figure larger than one of a face', () => {
    show([cell(0, { picture: 'leon.png' })]);
    const picture = slots()[0].querySelector('img')!;
    const loaded = (width: number, height: number) => {
      Object.defineProperty(picture, 'naturalWidth', { value: width, configurable: true });
      Object.defineProperty(picture, 'naturalHeight', { value: height, configurable: true });
      picture.dispatchEvent(new Event('load'));
      return parseFloat(picture.style.height);
    };

    expect(loaded(300, 700)).toBeGreaterThan(loaded(400, 400));
  });

  it('draws the slots as their pictures alone where they are not named, each still told by its key', () => {
    show([cell(0)], { named: false });
    expect(said('hotbar-slot-name')).toBeUndefined();
    expect(slots()[0].textContent).toContain('1');
  });

  it('tells what a slot holds once the pointer has rested on it, and no longer once it leaves or presses', () => {
    show([cell(0, { actorName: 'レオン' }), emptyCellView(1, '2')]);
    const [slot, empty] = slots();

    slot.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
    vi.advanceTimersByTime(100);
    fixture.detectChanges();
    expect(bubble().classList).toContain('hidden');
    vi.advanceTimersByTime(400);
    fixture.detectChanges();
    expect(said('hotbar-bubble-name')).toBe('ロングソード 命中力判定');
    expect(bubble().textContent).toMatch(/2d6\+8.*レオン.*1/s);

    slot.dispatchEvent(new PointerEvent('pointerdown', { button: 0 }));
    fixture.detectChanges();
    expect(bubble().classList).toContain('hidden');

    empty.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
    vi.advanceTimersByTime(1000);
    fixture.detectChanges();
    expect(bubble().classList).toContain('hidden');
  });

  it('tells a finger nothing, whose press is the slot’s', () => {
    show([cell(0)]);
    slots()[0].dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'touch' }));
    vi.advanceTimersByTime(1000);
    fixture.detectChanges();
    expect(bubble().classList).toContain('hidden');
  });

  it('says over the slot why it would not run, before what it holds', () => {
    show([cell(0), cell(1)]);
    slots()[1].dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
    vi.advanceTimersByTime(1000);

    show([cell(0), cell(1)], { refusal: { slotIndex: 1, text: 'チャットタブがありません' } });

    expect(said('hotbar-reason')).toBe('チャットタブがありません');
    expect(said('hotbar-bubble-name')).toBeUndefined();
    expect(bubble().getAttribute('role')).toBe('alert');
  });

  it('marks the slot that has run, the one carried away, and the one it would land in', () => {
    show([cell(0), cell(1), emptyCellView(2, '3')], { fired: 0, lifted: 1, landing: 2 });
    expect(slots().map((slot) => slot.style.boxShadow.includes('--ui-accent'))).toEqual([true, false, true]);
    expect(slots()[0].hasAttribute('data-fired')).toBe(true);
    expect(slots()[1].classList).toContain('opacity-35');
  });

  it('says how it is filled while no page holds a slot, but as something is carried to it', () => {
    show([emptyCellView(0, '1')], { empty: true });
    expect(root().querySelector('[data-testid="hotbar-empty"]')).not.toBeNull();
    show([emptyCellView(0, '1')], { landing: 0 });
    expect(root().querySelector('[data-testid="hotbar-empty"]')).toBeNull();
  });

  it('tells the bar how a slot is touched', () => {
    show([cell(0)]);
    const told: string[] = [];
    const component = fixture.componentInstance;
    const note = (what: string) => (touch: HotbarCellTouch<Event>) => told.push(`${what} ${touch.cell.key}`);
    component.pressed.subscribe(note('press'));
    component.menuAsked.subscribe(note('menu'));
    component.grabbed.subscribe(note('grab'));
    component.released.subscribe(() => told.push('release'));

    const [slot] = slots();
    slot.dispatchEvent(new PointerEvent('pointerdown', { button: 0 }));
    slot.dispatchEvent(new PointerEvent('pointerup'));
    slot.click();
    slot.dispatchEvent(new MouseEvent('contextmenu'));

    expect(told).toEqual(['grab 1', 'release', 'press 1', 'menu 1']);
  });
});
