import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { clampAlarmSeconds } from '@axe/domain/alarm/alarm';
import { switchTimerLeft } from '@axe/domain/tabletop/board-switch/switch-timer';
import { SwitchTimerService } from '@axe/features/tabletop/board-switch/switch-timer.service';
import { TranslocoModule } from '@jsverse/transloco';

/** How often the time left is counted again, in milliseconds. */
const TICK_MS = 250;

/** A countdown as the window shows it. */
interface ShownTimer {
  readonly identifier: string;
  readonly title: string;
  /** The time left, as minutes and seconds. */
  readonly clock: string;
  /** How much of the time is left, from 0 to 100. */
  readonly share: number;
}

/** The time a countdown has left, as minutes and seconds, a part of a second counted as a whole one. */
export function switchTimerClock(milliseconds: number): string {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/**
 * The switches' countdowns this seat is shown, the one to run out soonest first, each with its title,
 * the time left and a bar of how much of it is left.
 */
@Component({
  selector: 'switch-timer-window',
  templateUrl: './switch-timer-window.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslocoModule],
})
export class SwitchTimerWindowComponent {
  private readonly timers = inject(SwitchTimerService);
  private readonly now = signal(Date.now());

  protected readonly shown = computed<ShownTimer[]>(() => {
    const now = this.now();
    return this.timers
      .timers()
      .filter((alarm) => alarm.chkToMe())
      .map((alarm) => ({ alarm, left: switchTimerLeft(alarm, now) }))
      .sort((a, b) => a.left - b.left)
      .map(({ alarm, left }) => {
        const total = clampAlarmSeconds(alarm.alarmTime) * 1000;
        return {
          identifier: alarm.identifier,
          title: alarm.alarmTitle,
          clock: switchTimerClock(left),
          share: total > 0 ? Math.round((left / total) * 100) : 0,
        };
      });
  });

  constructor() {
    const tick = setInterval(() => this.now.set(Date.now()), TICK_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(tick));
  }
}
