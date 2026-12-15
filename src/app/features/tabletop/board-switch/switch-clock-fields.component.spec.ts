import { ComponentFixture, TestBed } from '@angular/core/testing';
import { newSwitchAction } from '@axe/domain/tabletop/board-switch/switch-definition';
import { MAX_SWITCH_CLOCK_STEPS, SwitchClock } from '@axe/domain/tabletop/board-switch/switch-effect-action';
import { SwitchClockFieldsComponent } from '@axe/features/tabletop/board-switch/switch-clock-fields.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('SwitchClockFieldsComponent', () => {
  let fixture: ComponentFixture<SwitchClockFieldsComponent>;
  let seen: SwitchClock[];

  function render(action: SwitchClock): void {
    fixture.componentRef.setInput('action', action);
    fixture.detectChanges();
  }

  function field<T extends HTMLElement>(testId: string): T | null {
    return fixture.nativeElement.querySelector(`[data-testid="${testId}"]`) as T | null;
  }

  function write(testId: string, value: string): void {
    const input = field<HTMLInputElement>(testId)!;
    input.value = value;
    input.dispatchEvent(new Event('change'));
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [SwitchClockFieldsComponent], providers: [...TEST_PROVIDERS] });
    fixture = TestBed.createComponent(SwitchClockFieldsComponent);
    seen = [];
    fixture.componentInstance.actionChange.subscribe((changed) => seen.push(changed));
  });

  it('moves the clock on so many steps, or back, within what a switch moves it', () => {
    const clock = newSwitchAction('clock');
    render(clock);
    expect(field('switch-action-clock-period')).toBeNull();
    expect(field('switch-action-clock-time')).toBeNull();

    write('switch-action-clock-steps', '3');
    write('switch-action-clock-steps', '-2');
    write('switch-action-clock-steps', '5000');
    write('switch-action-clock-steps', '');
    write('switch-action-clock-move', 'period');

    expect(seen).toEqual([
      { ...clock, steps: 3 },
      { ...clock, steps: -2 },
      { ...clock, steps: MAX_SWITCH_CLOCK_STEPS },
      { ...clock, steps: 1 },
      { ...clock, move: 'period' },
    ]);
  });

  it("sets the clock to one of the room's parts of the day, by its place among them", () => {
    const clock: SwitchClock = { ...newSwitchAction('clock'), move: 'period', period: 1 };
    render(clock);
    const periods = field<HTMLSelectElement>('switch-action-clock-period')!;
    expect(field('switch-action-clock-steps')).toBeNull();
    expect([...periods.options].map((option) => option.textContent?.trim())).toEqual(['朝', '昼', '夕', '夜']);
    expect(periods.value).toBe('1');

    write('switch-action-clock-period', '3');

    expect(seen).toEqual([{ ...clock, period: 3 }]);
  });

  it('sets the clock to a time of day, and keeps it for a field left empty', () => {
    const clock: SwitchClock = { ...newSwitchAction('clock'), move: 'minutes', minutes: 9 * 60 + 5 };
    render(clock);
    expect(field<HTMLInputElement>('switch-action-clock-time')!.value).toBe('09:05');

    write('switch-action-clock-time', '22:30');
    write('switch-action-clock-time', '');

    expect(seen).toEqual([{ ...clock, minutes: 22 * 60 + 30 }]);
  });
});
