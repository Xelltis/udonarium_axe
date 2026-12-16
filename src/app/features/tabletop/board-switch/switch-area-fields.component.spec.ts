import { ComponentFixture, TestBed } from '@angular/core/testing';
import { newSwitchAction } from '@axe/domain/tabletop/board-switch/switch-definition';
import { MAX_SWITCH_AREA_RADIUS, SwitchArea } from '@axe/domain/tabletop/board-switch/switch-effect-action';
import { SwitchAreaFieldsComponent } from '@axe/features/tabletop/board-switch/switch-area-fields.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('SwitchAreaFieldsComponent', () => {
  let fixture: ComponentFixture<SwitchAreaFieldsComponent>;
  let seen: SwitchArea[];
  const area: SwitchArea = { ...newSwitchAction('area'), extra: { later: 1 } };

  function field<T extends HTMLElement>(testId: string): T {
    return fixture.nativeElement.querySelector(`[data-testid="${testId}"]`) as T;
  }

  function write(testId: string, value: string, event = 'change'): void {
    const input = field<HTMLInputElement | HTMLSelectElement>(testId);
    input.value = value;
    input.dispatchEvent(new Event(event));
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [SwitchAreaFieldsComponent], providers: [...TEST_PROVIDERS] });
    fixture = TestBed.createComponent(SwitchAreaFieldsComponent);
    fixture.componentRef.setInput('action', area);
    fixture.detectChanges();
    seen = [];
    fixture.componentInstance.actionChange.subscribe((changed) => seen.push(changed));
  });

  it('writes where the area is measured from, how far, whose pieces, the line and the roll', () => {
    write('switch-action-area-centre', 'presser');
    write('switch-action-area-radius', '3');
    write('switch-action-area-side', 'npc');
    write('switch-action-area-line', ':HP-2d6', 'input');
    const shared = field<HTMLInputElement>('switch-action-area-shared-roll');
    shared.checked = true;
    shared.dispatchEvent(new Event('change'));

    expect(seen).toEqual([
      { ...area, centre: 'presser' },
      { ...area, radius: 3 },
      { ...area, side: 'npc' },
      { ...area, line: ':HP-2d6' },
      { ...area, sharedRoll: true },
    ]);
  });

  it('keeps the radius within what an area reaches', () => {
    write('switch-action-area-radius', '99');
    write('switch-action-area-radius', '-4');
    write('switch-action-area-radius', '');

    expect(seen.map((changed) => changed.radius)).toEqual([MAX_SWITCH_AREA_RADIUS, 0, 0]);
  });

  it('names every side the area may reach', () => {
    const options = [...field<HTMLSelectElement>('switch-action-area-side').options].map((option) => option.text);

    expect(options).toEqual([
      '全員',
      '押した人の陣営と味方',
      '押した人の陣営と味方でないコマ',
      'NPCだけ',
      'NPCでないコマだけ',
    ]);
  });
});
