import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { ProgressClockService } from '@axe/application/progress-clock/progress-clock.service';
import { MAX_SWITCH_PROGRESS, type SwitchProgress } from '@axe/domain/tabletop/board-switch/switch-effect-action';
import { readSwitchCount } from '@axe/domain/tabletop/board-switch/switch-read';
import {
  SwitchChoice,
  SwitchChoiceSelectComponent,
} from '@axe/features/tabletop/board-switch/switch-choice-select.component';
import { TranslocoModule } from '@jsverse/transloco';

/** Which of the room's clocks of progress a switch moves, and by how many segments; below nought moves it back. */
@Component({
  selector: 'switch-progress-fields',
  templateUrl: './switch-progress-fields.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SwitchChoiceSelectComponent, TranslocoModule],
  host: { class: 'flex flex-col gap-1' },
})
export class SwitchProgressFieldsComponent {
  private readonly clocks = inject(ProgressClockService);

  readonly action = input.required<SwitchProgress>();
  readonly actionChange = output<SwitchProgress>();

  protected readonly max = MAX_SWITCH_PROGRESS;

  /** The names to choose from, each once: a switch moves the first clock of its name. */
  protected readonly names = computed<SwitchChoice[]>(() => {
    const names = new Set(this.clocks.clocks().map(({ name }) => name.trim()));
    names.delete('');
    return [...names].map((name) => ({ value: name, name }));
  });

  protected setName(name: string): void {
    this.actionChange.emit({ ...this.action(), name });
  }

  protected setBy(by: string): void {
    this.actionChange.emit({ ...this.action(), by: readSwitchCount(by, -MAX_SWITCH_PROGRESS, MAX_SWITCH_PROGRESS, 1) });
  }
}
