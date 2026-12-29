import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ScheduleService } from '@axe/application/schedule/schedule.service';
import { nightsUntil } from '@axe/domain/schedule/schedule-dates';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { dateWords } from '@axe/features/schedule/date-words';
import { TranslocoService } from '@jsverse/transloco';

/** When the room meets next, where a date is settled on and has not gone by, which opens the panel it was settled in. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'next-session',
  templateUrl: './next-session.component.html',
})
export class NextSessionComponent {
  private readonly schedule = inject(ScheduleService);
  private readonly panels = inject(RoomPanelService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly lang = inject(TranslocoService).getActiveLang();

  /** Whether it is a word among others in a line, rather than a button as wide as what it stands in. */
  readonly plain = input(false);

  protected readonly words = computed(() => {
    const date = this.schedule.poll()?.settledDate;
    const nights = date ? nightsUntil(date.at, Date.now()) : -1;
    if (!date || nights < 0) return '';
    const until =
      nights === 0 ? this.t('feature.schedule.today') : this.t('feature.schedule.inNights', { count: nights });
    return this.t('feature.schedule.next', { date: dateWords(date.at, this.lang), until });
  });

  protected open(): void {
    this.panels.show('schedule');
  }
}
