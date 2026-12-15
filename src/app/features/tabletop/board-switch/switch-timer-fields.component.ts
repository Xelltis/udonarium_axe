import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import {
  clampSwitchTimerSeconds,
  MAX_SWITCH_TIMER_SECONDS,
  SWITCH_TIMER_AUDIENCES,
  SwitchTimer,
} from '@axe/domain/tabletop/board-switch/switch-nested-action';
import { readSwitchWord } from '@axe/domain/tabletop/board-switch/switch-read';
import { MAX_SWITCH_TIMERS } from '@axe/domain/tabletop/board-switch/switch-timer';
import { SwitchChoiceSelectComponent } from '@axe/features/tabletop/board-switch/switch-choice-select.component';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * What a switch's countdown is called, how long it runs and who sees it. What it does when it runs out
 * is the list of actions it holds, which the list of actions draws under these.
 */
@Component({
  selector: 'switch-timer-fields',
  templateUrl: './switch-timer-fields.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SwitchChoiceSelectComponent, TranslocoModule],
  host: { class: 'flex flex-col gap-1' },
})
export class SwitchTimerFieldsComponent {
  readonly action = input.required<SwitchTimer>();
  readonly actionChange = output<SwitchTimer>();

  protected readonly audiences = SWITCH_TIMER_AUDIENCES;
  protected readonly maxSeconds = MAX_SWITCH_TIMER_SECONDS;
  protected readonly maxTimers = MAX_SWITCH_TIMERS;

  protected setTitle(title: string): void {
    this.actionChange.emit({ ...this.action(), title });
  }

  protected setSeconds(seconds: string): void {
    this.actionChange.emit({ ...this.action(), seconds: clampSwitchTimerSeconds(seconds) });
  }

  protected setAudience(audience: string): void {
    this.actionChange.emit({ ...this.action(), audience: readSwitchWord(audience, SWITCH_TIMER_AUDIENCES) });
  }
}
