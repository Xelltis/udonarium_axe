import { ComponentFixture, TestBed } from '@angular/core/testing';
import { newSwitchAction } from '@axe/domain/tabletop/board-switch/switch-definition';
import { SwitchTimerStop } from '@axe/domain/tabletop/board-switch/switch-effect-action';
import { SwitchTimerStopFieldsComponent } from '@axe/features/tabletop/board-switch/switch-timer-stop-fields.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('SwitchTimerStopFieldsComponent', () => {
  function render(titles: string[]): ComponentFixture<SwitchTimerStopFieldsComponent> {
    const fixture = TestBed.createComponent(SwitchTimerStopFieldsComponent);
    fixture.componentRef.setInput('action', newSwitchAction('timerStop'));
    fixture.componentRef.setInput('titles', titles);
    fixture.detectChanges();
    return fixture;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [SwitchTimerStopFieldsComponent], providers: [...TEST_PROVIDERS] });
  });

  it('offers the titles the countdowns go by, from a list of its own, and writes the one given', () => {
    const fixture = render(['天井', '扉']);
    const other = render([]);
    const seen: SwitchTimerStop[] = [];
    fixture.componentInstance.actionChange.subscribe((changed) => seen.push(changed));
    const input = fixture.nativeElement.querySelector(
      '[data-testid="switch-action-timer-stop-title"]'
    ) as HTMLInputElement;
    const list = fixture.nativeElement.querySelector('datalist') as HTMLDataListElement;
    const otherInput = other.nativeElement.querySelector('input') as HTMLInputElement;

    expect(input.getAttribute('list')).toBe(list.id);
    expect(otherInput.getAttribute('list')).not.toBe(list.id);
    expect(Array.from(list.querySelectorAll('option')).map((option) => option.value)).toEqual(['天井', '扉']);

    input.value = '天井';
    input.dispatchEvent(new Event('input'));

    expect(seen).toEqual([{ ...newSwitchAction('timerStop'), title: '天井' }]);
  });
});
