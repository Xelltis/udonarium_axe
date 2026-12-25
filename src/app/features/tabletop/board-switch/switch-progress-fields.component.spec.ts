import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ProgressClockService } from '@axe/application/progress-clock/progress-clock.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { newSwitchAction } from '@axe/domain/tabletop/board-switch/switch-definition';
import { MAX_SWITCH_PROGRESS, SwitchProgress } from '@axe/domain/tabletop/board-switch/switch-effect-action';
import { SwitchProgressFieldsComponent } from '@axe/features/tabletop/board-switch/switch-progress-fields.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('SwitchProgressFieldsComponent', () => {
  let fixture: ComponentFixture<SwitchProgressFieldsComponent>;
  let seen: SwitchProgress[];

  const field = <T extends HTMLElement>(testId: string) =>
    fixture.nativeElement.querySelector(`[data-testid="${testId}"]`) as T;

  function write(testId: string, value: string): void {
    const input = field<HTMLInputElement>(testId);
    input.value = value;
    input.dispatchEvent(new Event('change'));
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [SwitchProgressFieldsComponent], providers: [...TEST_PROVIDERS] });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    TestBed.inject(ProgressClockService).add('警備', 6);
    TestBed.inject(ProgressClockService).add('警備', 4);
    fixture = TestBed.createComponent(SwitchProgressFieldsComponent);
    seen = [];
    fixture.componentInstance.actionChange.subscribe((changed) => seen.push(changed));
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('offers the names of the clocks once each, and writes the one picked and how far it goes', () => {
    const action = newSwitchAction('progress');
    fixture.componentRef.setInput('action', action);
    fixture.detectChanges();

    const names = field<HTMLSelectElement>('switch-action-progress-name');
    expect(Array.from(names.options).map((option) => option.value)).toEqual(['', '警備']);
    write('switch-action-progress-name', '警備');
    write('switch-action-progress-by', '-2');
    write('switch-action-progress-by', '100');

    expect(seen).toEqual([
      { ...action, name: '警備' },
      { ...action, by: -2 },
      { ...action, by: MAX_SWITCH_PROGRESS },
    ]);
  });

  it('keeps the name of a clock that is no longer in the room', () => {
    fixture.componentRef.setInput('action', { ...newSwitchAction('progress'), name: '儀式' });
    fixture.detectChanges();

    expect(field<HTMLSelectElement>('switch-action-progress-name').value).toBe('儀式');
  });
});
