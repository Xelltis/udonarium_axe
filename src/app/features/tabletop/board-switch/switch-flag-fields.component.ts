import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { SwitchFlagService } from '@axe/application/tabletop/switch-flag.service';
import { SWITCH_FLAG_MOVES, SwitchFlagChange } from '@axe/domain/tabletop/board-switch/switch-effect-action';
import { clampSwitchNumber } from '@axe/domain/tabletop/board-switch/switch-requirement';
import { SwitchChoiceSelectComponent } from '@axe/features/tabletop/board-switch/switch-choice-select.component';
import { TranslocoModule } from '@jsverse/transloco';

let lists = 0;

/**
 * A flag of the room a switch changes, and how: set to a number, added to, or taken from. Its name
 * is offered from the flags the room has, though a new one may be written, which the first press
 * makes.
 */
@Component({
  selector: 'switch-flag-fields',
  templateUrl: './switch-flag-fields.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SwitchChoiceSelectComponent, TranslocoModule],
  host: { class: 'flex flex-wrap items-center gap-1' },
})
export class SwitchFlagFieldsComponent {
  private readonly flagService = inject(SwitchFlagService);

  readonly action = input.required<SwitchFlagChange>();
  readonly actionChange = output<SwitchFlagChange>();

  protected readonly moves = SWITCH_FLAG_MOVES;
  protected readonly listId = `switch-flag-action-names-${++lists}`;

  /** The names of the room's flags, which the name is offered from. */
  protected readonly flagNames = computed(() => this.flagService.flags().map((flag) => flag.name));

  protected setName(name: string): void {
    this.actionChange.emit({ ...this.action(), name });
  }

  protected setMove(move: string): void {
    const found = SWITCH_FLAG_MOVES.find((held) => held === move);
    if (found) this.actionChange.emit({ ...this.action(), move: found });
  }

  protected setValue(value: string): void {
    this.actionChange.emit({ ...this.action(), value: clampSwitchNumber(value) });
  }
}
