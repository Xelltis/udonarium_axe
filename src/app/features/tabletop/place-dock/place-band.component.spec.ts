import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PlacingService, PlacingThing } from '@axe/application/tabletop/placing.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { MobileLayoutService } from '@axe/application/ui/mobile-layout.service';
import { PlaceBandComponent } from '@axe/features/tabletop/place-dock/place-band.component';
import { dockStandIns } from '@axe/testing/docked-stand-ins';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('PlaceBandComponent', () => {
  let fixture: ComponentFixture<PlaceBandComponent>;
  let root: HTMLElement;
  let placing: PlacingService;
  let coin: PlacingThing & { make: ReturnType<typeof vi.fn<PlacingThing['make']>> };
  let overTable: boolean;
  const table = document.createElement('game-table');

  function pointer(type: string, x: number, y: number, button = 0): PointerEvent {
    const event = new PointerEvent(type, { bubbles: true, button, pointerId: 1 });
    for (const [key, value] of Object.entries({ clientX: x, clientY: y, pageX: x, pageY: y })) {
      Object.defineProperty(event, key, { value });
    }
    return event;
  }

  /** Brings the band out for a thing taken up the given way. */
  function armed(by: 'pointer' | 'keyboard' = 'pointer'): void {
    placing.arm(coin, by);
    fixture = TestBed.createComponent(PlaceBandComponent);
    root = fixture.nativeElement as HTMLElement;
    document.body.appendChild(root);
    fixture.detectChanges();
  }

  beforeEach(async () => {
    vi.useFakeTimers();
    overTable = true;
    await TestBed.configureTestingModule({
      imports: [PlaceBandComponent],
      providers: [
        ...TEST_PROVIDERS,
        { provide: TablePickService, useValue: { landingAt: (x: number, y: number) => ({ x, y, z: 0 }) } },
      ],
    }).compileComponents();
    vi.spyOn(document, 'elementFromPoint').mockImplementation(() => (overTable ? table : document.body));
    placing = TestBed.inject(PlacingService);
    coin = { id: 'coin', icon: 'paid', name: 'コイン', make: vi.fn<PlacingThing['make']>() };
  });

  afterEach(() => {
    placing.disarm();
    root?.remove();
    fixture?.destroy();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('says what is held and asks where it goes', () => {
    armed();

    expect(root.querySelector('[data-testid="place-band"]')?.textContent).toContain(
      '「コイン」を置く場所を押してください'
    );
  });

  it('puts the thing down where the table is pressed, once the table has taken the press', () => {
    armed();

    document.dispatchEvent(pointer('pointerdown', 500, 400));
    document.dispatchEvent(pointer('pointerup', 502, 401));
    expect(coin.make).not.toHaveBeenCalled();
    vi.runAllTimers();
    fixture.detectChanges();

    expect(coin.make).toHaveBeenCalledWith({ x: 502, y: 401, z: 0 });
    expect(placing.armed()).toBeNull();
    expect(root.querySelector('[data-testid="place-band"]')).toBeNull();
  });

  it('leaves the thing held while the view is dragged, and puts nothing down', () => {
    armed();

    document.dispatchEvent(pointer('pointerdown', 500, 400));
    document.dispatchEvent(pointer('pointerup', 560, 400));
    vi.runAllTimers();

    expect(coin.make).not.toHaveBeenCalled();
    expect(placing.armed()).toBe(coin);
  });

  it('puts nothing down for a press off the table, or one with another button', () => {
    armed();

    overTable = false;
    document.dispatchEvent(pointer('pointerdown', 20, 20));
    document.dispatchEvent(pointer('pointerup', 20, 20));
    overTable = true;
    document.dispatchEvent(pointer('pointerdown', 500, 400, 2));
    document.dispatchEvent(pointer('pointerup', 500, 400, 2));
    vi.runAllTimers();

    expect(coin.make).not.toHaveBeenCalled();
    expect(placing.armed()).toBe(coin);
  });

  it('lets go of the thing on Escape, and from its own button', () => {
    armed();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(placing.armed()).toBeNull();

    placing.arm(coin);
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('[data-testid="place-band-cancel"]')!.click();

    expect(placing.armed()).toBeNull();
    expect(coin.make).not.toHaveBeenCalled();
  });

  it('puts the thing down under the middle of the screen from its button', () => {
    armed();

    root.querySelector<HTMLButtonElement>('[data-testid="place-band-center"]')!.click();

    expect(coin.make).toHaveBeenCalledWith({ x: window.innerWidth / 2, y: window.innerHeight / 2, z: 0 });
  });

  it('puts the thing down under the middle of the table beside panels docked at the sides', () => {
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1280);
    dockStandIns({ left: 300, right: 200 });
    armed();

    root.querySelector<HTMLButtonElement>('[data-testid="place-band-center"]')!.click();

    expect(coin.make).toHaveBeenCalledWith({ x: 690, y: window.innerHeight / 2, z: 0 });
    vi.restoreAllMocks();
  });

  it('hands the focus to that button for a thing taken up from the keyboard, and keeps out of the way otherwise', () => {
    armed('keyboard');
    TestBed.tick();
    expect(document.activeElement).toBe(root.querySelector('[data-testid="place-band-center"]'));

    root.remove();
    fixture.destroy();
    placing.disarm();
    (document.activeElement as HTMLElement | null)?.blur();
    armed('pointer');
    TestBed.tick();

    expect(document.activeElement).not.toBe(root.querySelector('[data-testid="place-band-center"]'));
  });

  it('stands at the foot of a phone’s table, with the button for the middle only for a thing taken up from the keyboard', () => {
    vi.spyOn(TestBed.inject(MobileLayoutService), 'isActive').mockReturnValue(true);
    armed();
    const band = () => root.querySelector('[data-testid="place-band"]')!;
    expect(band().classList).toContain('table-over-band-2');
    expect(band().classList).not.toContain('table-over-band-28');
    expect(band().querySelector('[data-testid="place-band-center"]')).toBeNull();

    placing.disarm();
    placing.arm(coin, 'keyboard');
    fixture.detectChanges();
    expect(band().querySelector('[data-testid="place-band-center"]')).not.toBeNull();
  });

  it('stops listening once it is gone', () => {
    armed();
    fixture.destroy();

    document.dispatchEvent(pointer('pointerdown', 500, 400));
    document.dispatchEvent(pointer('pointerup', 500, 400));
    vi.runAllTimers();

    expect(coin.make).not.toHaveBeenCalled();
  });
});
