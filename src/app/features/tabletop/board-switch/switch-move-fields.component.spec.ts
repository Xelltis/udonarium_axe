import { ComponentFixture, TestBed } from '@angular/core/testing';
import { newSwitchAction } from '@axe/domain/tabletop/board-switch/switch-definition';
import {
  MAX_SWITCH_LIFT,
  MAX_SWITCH_SHIFT,
  MAX_SWITCH_TURN,
  SwitchMove,
} from '@axe/domain/tabletop/board-switch/switch-effect-action';
import { MAX_SWITCH_CELL } from '@axe/domain/tabletop/board-switch/switch-read';
import { SwitchMoveFieldsComponent } from '@axe/features/tabletop/board-switch/switch-move-fields.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('SwitchMoveFieldsComponent', () => {
  let fixture: ComponentFixture<SwitchMoveFieldsComponent>;
  let seen: SwitchMove[];
  const move: SwitchMove = newSwitchAction('move');

  function render(action: SwitchMove): void {
    fixture = TestBed.createComponent(SwitchMoveFieldsComponent);
    fixture.componentRef.setInput('action', action);
    fixture.componentRef.setInput('targets', [
      { value: 'wall-1', name: '隠し壁（地形）' },
      { value: 'note-1', name: '貼り紙（共有メモ）' },
    ]);
    fixture.detectChanges();
    seen = [];
    fixture.componentInstance.actionChange.subscribe((changed) => seen.push(changed));
  }

  function field<T extends HTMLElement>(testId: string): T | null {
    return fixture.nativeElement.querySelector(`[data-testid="${testId}"]`) as T | null;
  }

  function write(testId: string, value: string): void {
    const input = field<HTMLInputElement | HTMLSelectElement>(testId)!;
    input.value = value;
    input.dispatchEvent(new Event('change'));
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [SwitchMoveFieldsComponent], providers: [...TEST_PROVIDERS] });
  });

  it('points at a thing on the table by what it is called too, and at none for the blank', () => {
    render(move);

    write('switch-action-target', 'wall-1');
    write('switch-action-target', '');

    expect(seen.map((changed) => changed.target)).toEqual([
      { identifier: 'wall-1', name: '隠し壁（地形）' },
      { identifier: '', name: '' },
    ]);
  });

  it('asks for the cell by the numbers the grid writes only when it is set on one, and for the shift only when it is shifted', () => {
    render({ ...move, place: 'keep' });
    expect(field('switch-action-col')).toBeNull();
    expect(field('switch-action-move-dx')).toBeNull();

    render({ ...move, place: 'to' });
    write('switch-action-col', '6');
    write('switch-action-row', String(MAX_SWITCH_CELL + 5));
    expect(field('switch-action-move-dx')).toBeNull();
    expect(seen).toEqual([
      { ...move, place: 'to', col: 5 },
      { ...move, place: 'to', row: MAX_SWITCH_CELL },
    ]);

    render({ ...move, place: 'by' });
    write('switch-action-move-dx', '-2');
    write('switch-action-move-dy', '500');
    expect(field('switch-action-col')).toBeNull();
    expect(seen).toEqual([
      { ...move, place: 'by', dx: -2 },
      { ...move, place: 'by', dy: MAX_SWITCH_SHIFT },
    ]);
  });

  it('writes how it is moved, raised and turned, kept within what a switch does at once', () => {
    render(move);

    write('switch-action-move-place', 'to');
    write('switch-action-move-lift', '-500');
    write('switch-action-move-turn', '30');

    expect(seen).toEqual([
      { ...move, place: 'to' },
      { ...move, lift: -MAX_SWITCH_LIFT },
      { ...move, turn: MAX_SWITCH_TURN },
    ]);
  });
});
