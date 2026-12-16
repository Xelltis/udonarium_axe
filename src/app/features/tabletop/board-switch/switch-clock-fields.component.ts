import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { GameClockService } from '@axe/application/game-clock/game-clock.service';
import {
  MAX_SWITCH_CLOCK_STEPS,
  MAX_SWITCH_PERIOD,
  SWITCH_CLOCK_MOVES,
  SwitchClock,
} from '@axe/domain/tabletop/board-switch/switch-effect-action';
import { readSwitchCount, readSwitchWord } from '@axe/domain/tabletop/board-switch/switch-read';
import {
  SwitchChoice,
  SwitchChoiceSelectComponent,
} from '@axe/features/tabletop/board-switch/switch-choice-select.component';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * How a switch moves the story's clock: on or back so many steps, to one of the parts of the day the
 * room's clock has, or to a time of day.
 */
@Component({
  selector: 'switch-clock-fields',
  templateUrl: './switch-clock-fields.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SwitchChoiceSelectComponent, TranslocoModule],
  host: { class: 'flex flex-col gap-1' },
})
export class SwitchClockFieldsComponent {
  private readonly clock = inject(GameClockService);

  readonly action = input.required<SwitchClock>();
  readonly actionChange = output<SwitchClock>();

  protected readonly moves = SWITCH_CLOCK_MOVES;
  protected readonly maxSteps = MAX_SWITCH_CLOCK_STEPS;

  /** The parts of the day the room's clock has, by their place among them. */
  protected readonly periods = computed<SwitchChoice[]>(() =>
    this.clock.periods().map((name, index) => ({ value: String(index), name }))
  );

  /** The time set, written as a time field writes it. */
  protected readonly time = computed(() => {
    const minutes = this.action().minutes;
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  });

  protected setMove(move: string): void {
    this.actionChange.emit({ ...this.action(), move: readSwitchWord(move, SWITCH_CLOCK_MOVES) });
  }

  protected setSteps(steps: string): void {
    this.actionChange.emit({
      ...this.action(),
      steps: readSwitchCount(steps, -MAX_SWITCH_CLOCK_STEPS, MAX_SWITCH_CLOCK_STEPS, 1),
    });
  }

  protected setPeriod(period: string): void {
    this.actionChange.emit({ ...this.action(), period: readSwitchCount(period, 0, MAX_SWITCH_PERIOD, 0) });
  }

  /** Sets the time from a time field, `hh:mm`; a field left empty keeps it. */
  protected setTime(time: string): void {
    const [hours, minutes] = time.split(':').map(Number);
    if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return;
    this.actionChange.emit({ ...this.action(), minutes: hours * 60 + minutes });
  }
}
