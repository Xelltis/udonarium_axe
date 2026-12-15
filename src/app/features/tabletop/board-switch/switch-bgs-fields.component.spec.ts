import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  MAX_SWITCH_BGS,
  newSwitchAction,
  SwitchTableSetting,
} from '@axe/domain/tabletop/board-switch/switch-definition';
import { SwitchBgsFieldsComponent } from '@axe/features/tabletop/board-switch/switch-bgs-fields.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('SwitchBgsFieldsComponent', () => {
  let fixture: ComponentFixture<SwitchBgsFieldsComponent>;
  let seen: SwitchTableSetting[];
  const tracks = Array.from({ length: MAX_SWITCH_BGS + 1 }, (_, index) => ({
    value: `sound-${index}`,
    name: `音${index}.mp3`,
  }));
  const ref = (index: number) => ({ identifier: `sound-${index}`, name: `音${index}.mp3` });

  function render(action: SwitchTableSetting): void {
    fixture.componentRef.setInput('action', action);
    fixture.detectChanges();
  }

  function pickers(): HTMLSelectElement[] {
    return [...fixture.nativeElement.querySelectorAll('[data-testid="switch-action-bgs"]')];
  }

  function pick(slot: number, value: string): void {
    const picker = pickers()[slot];
    picker.value = value;
    picker.dispatchEvent(new Event('change'));
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [SwitchBgsFieldsComponent], providers: [...TEST_PROVIDERS] });
    fixture = TestBed.createComponent(SwitchBgsFieldsComponent);
    fixture.componentRef.setInput('tracks', tracks);
    seen = [];
    fixture.componentInstance.actionChange.subscribe((changed) => seen.push(changed));
  });

  it('adds a sound in the blank picker, by what it is called too, and takes one away with the blank', () => {
    const setting: SwitchTableSetting = { ...newSwitchAction('tableSetting'), bgs: [ref(0), ref(1)] };
    render(setting);
    expect(pickers().map((picker) => picker.value)).toEqual(['sound-0', 'sound-1', '']);

    pick(2, 'sound-2');
    pick(0, 'sound-3');
    pick(0, '');

    expect(seen.map((changed) => changed.bgs)).toEqual([[ref(0), ref(1), ref(2)], [ref(3), ref(1)], [ref(1)]]);
  });

  it('offers no blank picker once as many sounds are chosen as a switch puts on', () => {
    const full = Array.from({ length: MAX_SWITCH_BGS }, (_, index) => ref(index));
    render({ ...newSwitchAction('tableSetting'), bgs: full });

    expect(pickers()).toHaveLength(MAX_SWITCH_BGS);
  });

  it('writes whether the other sounds playing are stopped', () => {
    const setting = newSwitchAction('tableSetting');
    render(setting);
    const stop = fixture.nativeElement.querySelector('[data-testid="switch-action-bgs-stop"]') as HTMLInputElement;
    expect(stop.checked).toBe(false);

    stop.checked = true;
    stop.dispatchEvent(new Event('change'));

    expect(seen).toEqual([{ ...setting, bgsStop: true }]);
  });
});
