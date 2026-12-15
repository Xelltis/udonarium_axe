import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { SwitchTimerStop } from '@axe/domain/tabletop/board-switch/switch-effect-action';
import { TranslocoModule } from '@jsverse/transloco';

let lists = 0;

/** The title of the countdowns a switch stops, offering the titles the room's switches give theirs. */
@Component({
  selector: 'switch-timer-stop-fields',
  templateUrl: './switch-timer-stop-fields.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslocoModule],
  host: { class: 'flex flex-col gap-1' },
})
export class SwitchTimerStopFieldsComponent {
  readonly action = input.required<SwitchTimerStop>();
  /** The titles the countdowns of the room's switches go by. */
  readonly titles = input.required<readonly string[]>();
  readonly actionChange = output<SwitchTimerStop>();

  /** The id of the list of titles offered, its own for each set of fields. */
  protected readonly listId = `switch-timer-titles-${++lists}`;

  protected setTitle(title: string): void {
    this.actionChange.emit({ ...this.action(), title });
  }
}
