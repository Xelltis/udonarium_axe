import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import {
  MAX_SWITCH_LIFT,
  MAX_SWITCH_SHIFT,
  MAX_SWITCH_TURN,
  SWITCH_MOVE_PLACES,
  SwitchMove,
} from '@axe/domain/tabletop/board-switch/switch-effect-action';
import { MAX_SWITCH_CELL, readSwitchCount, readSwitchWord } from '@axe/domain/tabletop/board-switch/switch-read';
import {
  SwitchChoice,
  SwitchChoiceSelectComponent,
} from '@axe/features/tabletop/board-switch/switch-choice-select.component';
import {
  TableCell,
  UiCellNumberFieldsComponent,
} from '@axe/ui/components/cell-number-fields/cell-number-fields.component';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * A thing on the table a switch moves, and how: left where it is, set on a cell, or shifted by so
 * many, and then raised or lowered and turned.
 */
@Component({
  selector: 'switch-move-fields',
  templateUrl: './switch-move-fields.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SwitchChoiceSelectComponent, TranslocoModule, UiCellNumberFieldsComponent],
  host: { class: 'flex flex-col gap-1' },
})
export class SwitchMoveFieldsComponent {
  readonly action = input.required<SwitchMove>();
  /** What stands on the table being looked at, which the thing is chosen from. */
  readonly targets = input.required<readonly SwitchChoice[]>();
  readonly actionChange = output<SwitchMove>();

  protected readonly places = SWITCH_MOVE_PLACES;
  protected readonly maxShift = MAX_SWITCH_SHIFT;
  protected readonly maxLift = MAX_SWITCH_LIFT;
  protected readonly maxTurn = MAX_SWITCH_TURN;
  protected readonly maxCell = MAX_SWITCH_CELL;

  /** Points the move at a thing, by what it is called too. */
  protected setTarget(identifier: string): void {
    const name = this.targets().find((choice) => choice.value === identifier)?.name ?? '';
    this.actionChange.emit({ ...this.action(), target: { identifier, name } });
  }

  protected setPlace(place: string): void {
    this.actionChange.emit({ ...this.action(), place: readSwitchWord(place, SWITCH_MOVE_PLACES) });
  }

  protected setCell(cell: TableCell): void {
    this.actionChange.emit({ ...this.action(), col: cell.col, row: cell.row });
  }

  protected setShift(key: 'dx' | 'dy', value: string): void {
    this.actionChange.emit({ ...this.action(), [key]: readSwitchCount(value, -MAX_SWITCH_SHIFT, MAX_SWITCH_SHIFT, 0) });
  }

  protected setLift(value: string): void {
    this.actionChange.emit({ ...this.action(), lift: readSwitchCount(value, -MAX_SWITCH_LIFT, MAX_SWITCH_LIFT, 0) });
  }

  protected setTurn(value: string): void {
    this.actionChange.emit({ ...this.action(), turn: readSwitchCount(value, -MAX_SWITCH_TURN, MAX_SWITCH_TURN, 0) });
  }
}
