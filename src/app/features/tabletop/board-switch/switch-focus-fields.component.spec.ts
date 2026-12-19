import { ComponentFixture, TestBed } from '@angular/core/testing';
import { newSwitchAction } from '@axe/domain/tabletop/board-switch/switch-definition';
import { SwitchFocus } from '@axe/domain/tabletop/board-switch/switch-effect-action';
import { MAX_SWITCH_CELL } from '@axe/domain/tabletop/board-switch/switch-read';
import { SwitchFocusFieldsComponent } from '@axe/features/tabletop/board-switch/switch-focus-fields.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('SwitchFocusFieldsComponent', () => {
  let fixture: ComponentFixture<SwitchFocusFieldsComponent>;
  let seen: SwitchFocus[];

  function render(action: SwitchFocus): void {
    fixture.componentRef.setInput('action', action);
    fixture.detectChanges();
  }

  function field(testId: string): HTMLInputElement | null {
    return fixture.nativeElement.querySelector(`[data-testid="${testId}"]`) as HTMLInputElement | null;
  }

  function write(testId: string, value: string): void {
    const input = field(testId)!;
    input.value = value;
    input.dispatchEvent(new Event('change'));
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [SwitchFocusFieldsComponent], providers: [...TEST_PROVIDERS] });
    fixture = TestBed.createComponent(SwitchFocusFieldsComponent);
    fixture.componentRef.setInput('targets', [{ value: 'door-1', name: '開いた扉（地形）' }]);
    seen = [];
    fixture.componentInstance.actionChange.subscribe((changed) => seen.push(changed));
  });

  it('asks for no cell nor thing where the views go to the switch, and writes where else they go', () => {
    const focus = newSwitchAction('focus');
    render(focus);
    expect(field('switch-action-col')).toBeNull();
    expect(field('switch-action-target')).toBeNull();

    write('switch-action-focus-on', 'presser');

    expect(seen).toEqual([{ ...focus, on: 'presser' }]);
  });

  it('writes the cell the views go to, typed as the grid numbers it, within what a switch names', () => {
    const focus: SwitchFocus = { ...newSwitchAction('focus'), on: 'cell' };
    render(focus);
    expect(field('switch-action-target')).toBeNull();

    write('switch-action-col', '4');
    write('switch-action-row', '5000');

    expect(seen).toEqual([
      { ...focus, col: 3 },
      { ...focus, row: MAX_SWITCH_CELL },
    ]);
  });

  it('writes the thing the views go to by what it is called too', () => {
    const focus: SwitchFocus = { ...newSwitchAction('focus'), on: 'thing' };
    render(focus);
    expect(field('switch-action-col')).toBeNull();

    write('switch-action-target', 'door-1');

    expect(seen).toEqual([{ ...focus, target: { identifier: 'door-1', name: '開いた扉（地形）' } }]);
  });
});
