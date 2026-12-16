import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { SWITCH_FOCUS_ON, SwitchFocus } from '@axe/domain/tabletop/board-switch/switch-effect-action';
import { readSwitchCell, readSwitchWord } from '@axe/domain/tabletop/board-switch/switch-read';
import {
  SwitchChoice,
  SwitchChoiceSelectComponent,
} from '@axe/features/tabletop/board-switch/switch-choice-select.component';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * Where a switch brings every screen's view: the thing the switch sits on, the presser's piece, a
 * cell, or a thing on the table chosen from those standing there.
 */
@Component({
  selector: 'switch-focus-fields',
  templateUrl: './switch-focus-fields.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SwitchChoiceSelectComponent, TranslocoModule],
  host: { class: 'flex flex-col gap-1' },
})
export class SwitchFocusFieldsComponent {
  readonly action = input.required<SwitchFocus>();
  /** What stands on the table being looked at, which a thing to bring the views to is chosen from. */
  readonly targets = input.required<readonly SwitchChoice[]>();
  readonly actionChange = output<SwitchFocus>();

  protected readonly places = SWITCH_FOCUS_ON;

  protected setOn(on: string): void {
    this.actionChange.emit({ ...this.action(), on: readSwitchWord(on, SWITCH_FOCUS_ON) });
  }

  protected setCell(key: 'col' | 'row', value: string): void {
    this.actionChange.emit({ ...this.action(), [key]: readSwitchCell(value) });
  }

  /** Points the views at a thing, by what it is called too. */
  protected setTarget(identifier: string): void {
    const name = this.targets().find((choice) => choice.value === identifier)?.name ?? '';
    this.actionChange.emit({ ...this.action(), target: { identifier, name } });
  }
}
