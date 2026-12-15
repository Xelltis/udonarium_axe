import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { SWITCH_TURN_MOVES, SWITCH_TURN_WHO, SwitchTurn } from '@axe/domain/tabletop/board-switch/switch-effect-action';
import { readSwitchWord } from '@axe/domain/tabletop/board-switch/switch-read';
import {
  SwitchChoice,
  SwitchChoiceSelectComponent,
} from '@axe/features/tabletop/board-switch/switch-choice-select.component';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * How a switch changes the turn order: puts pieces in it, the ones the same press set down, the
 * presser's or one on the table, or moves the round on, or hands the turn on.
 */
@Component({
  selector: 'switch-turn-fields',
  templateUrl: './switch-turn-fields.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SwitchChoiceSelectComponent, TranslocoModule],
  host: { class: 'flex flex-col gap-1' },
})
export class SwitchTurnFieldsComponent {
  readonly action = input.required<SwitchTurn>();
  /** The pieces standing on the table being looked at, which a piece to put in is chosen from. */
  readonly pieces = input.required<readonly SwitchChoice[]>();
  readonly actionChange = output<SwitchTurn>();

  protected readonly moves = SWITCH_TURN_MOVES;
  protected readonly whos = SWITCH_TURN_WHO;

  protected setMove(move: string): void {
    this.actionChange.emit({ ...this.action(), move: readSwitchWord(move, SWITCH_TURN_MOVES) });
  }

  protected setWho(who: string): void {
    this.actionChange.emit({ ...this.action(), who: readSwitchWord(who, SWITCH_TURN_WHO) });
  }

  /** Points the action at a piece, by what it is called too. */
  protected setTarget(identifier: string): void {
    const name = this.pieces().find((choice) => choice.value === identifier)?.name ?? '';
    this.actionChange.emit({ ...this.action(), target: { identifier, name } });
  }
}
