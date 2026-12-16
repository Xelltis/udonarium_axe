import { ComponentFixture, TestBed } from '@angular/core/testing';
import { newSwitchAction } from '@axe/domain/tabletop/board-switch/switch-definition';
import { SwitchTurn } from '@axe/domain/tabletop/board-switch/switch-effect-action';
import { SwitchTurnFieldsComponent } from '@axe/features/tabletop/board-switch/switch-turn-fields.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('SwitchTurnFieldsComponent', () => {
  let fixture: ComponentFixture<SwitchTurnFieldsComponent>;
  let seen: SwitchTurn[];

  function render(action: SwitchTurn): void {
    fixture.componentRef.setInput('action', action);
    fixture.detectChanges();
  }

  function field(testId: string): HTMLSelectElement | null {
    return fixture.nativeElement.querySelector(`[data-testid="${testId}"]`) as HTMLSelectElement | null;
  }

  function pick(testId: string, value: string): void {
    const select = field(testId)!;
    select.value = value;
    select.dispatchEvent(new Event('change'));
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [SwitchTurnFieldsComponent], providers: [...TEST_PROVIDERS] });
    fixture = TestBed.createComponent(SwitchTurnFieldsComponent);
    fixture.componentRef.setInput('pieces', [{ value: 'goblin-1', name: 'ゴブリン（キャラクター）' }]);
    seen = [];
    fixture.componentInstance.actionChange.subscribe((changed) => seen.push(changed));
  });

  it('asks whom to put in the order only where pieces are put in, and writes how the order moves', () => {
    const turn: SwitchTurn = { ...newSwitchAction('turn'), move: 'round' };
    render(turn);
    expect(field('switch-action-turn-who')).toBeNull();
    expect(field('switch-action-target')).toBeNull();

    pick('switch-action-turn-move', 'next');

    expect(seen).toEqual([{ ...turn, move: 'next' }]);
  });

  it('asks for a piece on the table only where a named piece is put in, and writes it by what it is called too', () => {
    const turn: SwitchTurn = { ...newSwitchAction('turn'), move: 'add', who: 'made' };
    render(turn);
    expect(field('switch-action-target')).toBeNull();
    pick('switch-action-turn-who', 'target');
    render({ ...turn, who: 'target' });

    pick('switch-action-target', 'goblin-1');

    expect(seen).toEqual([
      { ...turn, who: 'target' },
      { ...turn, who: 'target', target: { identifier: 'goblin-1', name: 'ゴブリン（キャラクター）' } },
    ]);
  });
});
