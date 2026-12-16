import { ComponentFixture, TestBed } from '@angular/core/testing';
import { newSwitchAction } from '@axe/domain/tabletop/board-switch/switch-definition';
import { MAX_SWITCH_TIMER_SECONDS, SwitchTimer } from '@axe/domain/tabletop/board-switch/switch-nested-action';
import { SwitchTimerFieldsComponent } from '@axe/features/tabletop/board-switch/switch-timer-fields.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('SwitchTimerFieldsComponent', () => {
  let fixture: ComponentFixture<SwitchTimerFieldsComponent>;
  let seen: SwitchTimer[];
  const timer: SwitchTimer = { ...newSwitchAction('timer'), actions: [newSwitchAction('say')] };

  function field(testId: string): HTMLInputElement {
    return fixture.nativeElement.querySelector(`[data-testid="${testId}"]`) as HTMLInputElement;
  }

  function write(testId: string, value: string, event: 'input' | 'change'): void {
    field(testId).value = value;
    field(testId).dispatchEvent(new Event(event));
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [SwitchTimerFieldsComponent], providers: [...TEST_PROVIDERS] });
    fixture = TestBed.createComponent(SwitchTimerFieldsComponent);
    fixture.componentRef.setInput('action', timer);
    fixture.detectChanges();
    seen = [];
    fixture.componentInstance.actionChange.subscribe((changed) => seen.push(changed));
  });

  it('writes the title, how long it runs within what a countdown may, and who sees it, keeping what it holds', () => {
    write('switch-action-timer-title', '天井が落ちる', 'input');
    write('switch-action-timer-seconds', '99999', 'change');
    write('switch-action-timer-seconds', '0', 'change');
    write('switch-action-timer-audience', 'presser', 'change');

    expect(seen).toEqual([
      { ...timer, title: '天井が落ちる' },
      { ...timer, seconds: MAX_SWITCH_TIMER_SECONDS },
      { ...timer, seconds: 1 },
      { ...timer, audience: 'presser' },
    ]);
  });
});
