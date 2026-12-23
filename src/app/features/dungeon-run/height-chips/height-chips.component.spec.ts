import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { type HandTurn, HandTurnService } from '@axe/application/adventure/hand-turn.service';
import type { HandHeights } from '@axe/domain/rules5e/hand';
import { HeightChipsComponent } from '@axe/features/dungeon-run/height-chips/height-chips.component';
import { ADVENTURE_PROVIDERS } from '@axe/testing/adventure-room';

const HERE = 7;

describe('HeightChipsComponent', () => {
  let fixture: ComponentFixture<HeightChipsComponent>;
  const hand = {
    laidOut: signal<HandTurn | null>(null),
    aloft: signal<number | null>(null),
    aimAloft: vi.fn(),
    goAloft: vi.fn(),
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HeightChipsComponent],
      providers: [...ADVENTURE_PROVIDERS, { provide: HandTurnService, useValue: hand }],
    });
    vi.clearAllMocks();
  });

  function shown(heights: HandHeights | null, aloft: number | null, isOpen = true): void {
    const turn = { heights, current: { fighter: { at: HERE } }, reach: { cells: isOpen ? [HERE] : [] } };
    hand.laidOut.set(turn as unknown as HandTurn);
    hand.aloft.set(aloft);
    fixture = TestBed.createComponent(HeightChipsComponent);
    fixture.detectChanges();
  }

  const host = () => fixture.nativeElement as HTMLElement;
  const found = (id: string) => host().querySelector<HTMLButtonElement>(`[data-testid="turn-hand-aloft${id}"]`);

  it('lays out nothing for one who goes over the ground', () => {
    shown(null, null);
    expect(host().textContent!.trim()).toBe('');
  });

  it('goes up and down five feet at a press, as far as the feet take whoever it is', () => {
    shown({ now: 10, least: 0, most: 15 }, 15);
    expect(found('')!.textContent).toBe('15フィート');
    expect([found('-lower')!.disabled, found('-higher')!.disabled]).toEqual([false, true]);
    found('-lower')!.click();
    expect(hand.aimAloft).toHaveBeenLastCalledWith(10);
    shown({ now: 10, least: 0, most: 15 }, 0);
    expect(found('')!.textContent).toBe('地面');
    expect([found('-lower')!.disabled, found('-higher')!.disabled]).toEqual([true, false]);
    found('-higher')!.click();
    expect(hand.aimAloft).toHaveBeenLastCalledWith(5);
  });

  it('offers to go straight up or down once another height is chosen, where there is room for that', () => {
    shown({ now: 10, least: 0, most: 30 }, 10);
    expect(found('-go')).toBeNull();
    shown({ now: 10, least: 0, most: 30 }, 20);
    expect(found('-go')!.textContent).toContain('その場で上がる');
    found('-go')!.click();
    expect(hand.goAloft).toHaveBeenCalledTimes(1);
    shown({ now: 10, least: 0, most: 30 }, 0, false);
    expect(found('-go')!.textContent).toContain('その場で下りる');
    expect(found('-go')!.disabled).toBe(true);
  });
});
