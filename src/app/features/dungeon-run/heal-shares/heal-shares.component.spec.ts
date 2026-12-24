import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { HandTurnService } from '@axe/application/adventure/hand-turn.service';
import type { HealingShared } from '@axe/domain/rules5e/divided-healing';
import { HealSharesComponent } from '@axe/features/dungeon-run/heal-shares/heal-shares.component';
import { ADVENTURE_PROVIDERS } from '@axe/testing/adventure-room';

describe('HealSharesComponent', () => {
  let fixture: ComponentFixture<HealSharesComponent>;
  const hand = {
    divided: signal<HealingShared | null>(null),
    armed: signal<{ divides?: number } | null>(null),
    mostFor: (who: string) => (who === 'a' ? 30 : 5),
    divide: vi.fn(),
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HealSharesComponent],
      providers: [...ADVENTURE_PROVIDERS, { provide: HandTurnService, useValue: hand }],
    });
    vi.clearAllMocks();
    hand.armed.set({ divides: 700 });
    hand.divided.set(
      new Map([
        ['a', 1],
        ['b', 5],
      ])
    );
    fixture = TestBed.createComponent(HealSharesComponent);
    fixture.componentRef.setInput('nameOf', (who: string) => `<${who}>`);
    fixture.detectChanges();
  });

  const found = <T extends HTMLElement>(id: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<T>(`[data-testid="turn-hand-share${id}"]`);

  it('tells what each of those picked out gets, and what is left of it all', () => {
    expect(found('-a')!.getAttribute('aria-label')).toBe('<a>');
    expect(found<HTMLInputElement>('-amount-a')!.value).toBe('1');
    expect(found<HTMLInputElement>('-amount-b')!.value).toBe('5');
    expect(found('s-left')!.textContent!.replace(/\s/g, '')).toMatch(/700.*694|694.*700/);
  });

  it('lays out nothing while nothing is divided', () => {
    hand.divided.set(null);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent!.trim()).toBe('');
  });

  it('steps a share a point at a time, no lower than one and no higher than that one may get', () => {
    const [less, more] = [found<HTMLButtonElement>('-less-b')!, found<HTMLButtonElement>('-more-b')!];
    expect([less.disabled, more.disabled]).toEqual([false, true]);
    less.click();
    expect([found<HTMLButtonElement>('-less-a')!.disabled]).toEqual([true]);
    found<HTMLButtonElement>('-more-a')!.click();
    expect(hand.divide.mock.calls).toEqual([
      ['b', 4],
      ['a', 2],
    ]);
  });

  it('takes a number typed, and puts back what it comes to, or what it was where that is no number', () => {
    const field = found<HTMLInputElement>('-amount-a')!;
    const typed = (value: string) => {
      field.value = value;
      field.dispatchEvent(new Event('change'));
      return field.value;
    };
    hand.divide.mockImplementation((who: string) => hand.divided.update((was) => new Map(was).set(who, 30)));
    expect(typed('99')).toBe('30');
    expect(hand.divide.mock.calls).toEqual([['a', 99]]);
    fixture.detectChanges();
    expect(typed('some')).toBe('30');
    expect(hand.divide.mock.calls[1]).toEqual(['a', 30]);
  });
});
