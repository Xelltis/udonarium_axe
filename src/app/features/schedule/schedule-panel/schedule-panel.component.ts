import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ScheduleService } from '@axe/application/schedule/schedule.service';
import { ClipboardService } from '@axe/application/ui/clipboard.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { YokiLinkService } from '@axe/application/yoki/yoki-link.service';
import { downloadBlob } from '@axe/core/util/download-blob';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { bestFirst, type DateMark, nightsUntil, standingsOf } from '@axe/domain/schedule/schedule-dates';
import {
  calendarFileOf,
  discordWordsOf,
  googleCalendarUrlOf,
  type SessionTime,
} from '@axe/domain/schedule/schedule-handout';
import { MAX_SCHEDULE_TITLE } from '@axe/domain/schedule/schedule-poll';
import { titleOfYoki } from '@axe/domain/yoki/yoki-link';
import { DatePickerComponent } from '@axe/features/schedule/date-picker/date-picker.component';
import { dateWords, zoneWords } from '@axe/features/schedule/date-words';
import { TranslocoModule, TranslocoService } from '@jsverse/transloco';

/** How long a session is put down for in a calendar, in minutes; its reader changes it there. */
const SESSION_MINUTES = 180;

/** The sign each mark is drawn by, read out in words of its own. */
const SIGNS: Readonly<Record<DateMark | 'none', string>> = { yes: '○', maybe: '△', no: '×', none: '－' };

/**
 * Settling when the next session is: dates picked on a calendar, a table each seat presses its own column of, and the
 * date settled on, to take along to a calendar or to Discord.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'schedule-panel',
  templateUrl: './schedule-panel.component.html',
  imports: [DatePickerComponent, FormsModule, TranslocoModule],
  host: { class: '@container flex h-full flex-col overflow-hidden' },
})
export class SchedulePanelComponent {
  protected readonly schedule = inject(ScheduleService);
  private readonly yoki = inject(YokiLinkService);
  private readonly clipboard = inject(ClipboardService);
  private readonly confirm = inject(ConfirmService);
  private readonly snackbar = inject(SnackbarService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly lang = inject(TranslocoService).getActiveLang();

  protected readonly longestTitle = MAX_SCHEDULE_TITLE;
  protected readonly zone = zoneWords();
  protected readonly solid =
    'rounded-ui-sm bg-ui-accent-solid m-0 min-h-9 cursor-pointer border border-solid border-transparent px-4 text-[13px] font-semibold text-white hover:opacity-85 hover:shadow-none disabled:cursor-not-allowed disabled:opacity-40';
  protected readonly plain =
    'border-ui-border-input bg-ui-input text-ui-text hover:bg-ui-hover rounded-ui-sm m-0 min-h-9 cursor-pointer border border-solid px-3 text-[13px] hover:shadow-none disabled:cursor-not-allowed disabled:opacity-40';

  protected readonly title = signal(this.t('feature.schedule.usualTitle'));
  protected readonly moments = signal<readonly number[]>([]);
  /** Whether the reader is picking dates afresh, over a poll that stands. */
  private readonly afresh = signal(false);
  protected readonly byBest = signal(false);

  protected readonly poll = this.schedule.poll;
  /** Where the session is dated instead, for whoever plays: the page of Yoki the room was laid out from. */
  protected readonly there = computed(() => {
    const link = this.yoki.link();
    return link?.url && this.schedule.mayTakePart() ? { url: link.url, title: titleOfYoki(link) } : null;
  });
  protected readonly isAsking = computed(() => this.poll() === null || this.afresh());
  protected readonly settled = computed(() => {
    const date = this.poll()?.settledDate;
    return date ? { words: dateWords(date.at, this.lang), until: this.untilWords(date.at), date } : null;
  });

  protected readonly others = computed(() =>
    (this.poll()?.answers ?? [])
      .filter((answer) => answer.userId !== PeerCursor.myUserId)
      .map((answer) => ({ id: answer.identifier, name: answer.name, held: answer.held }))
  );
  protected readonly rows = computed(() => {
    const poll = this.poll();
    if (!poll) return [];
    const standings = standingsOf(
      poll.offered,
      poll.answers.map((answer) => answer.held)
    );
    const mine = this.schedule.mine()?.held ?? {};
    return (this.byBest() ? bestFirst(standings) : standings).map((date) => ({
      ...date,
      words: dateWords(date.at, this.lang),
      mine: mine[date.id] ?? 'none',
      others: this.others().map(({ id, held }) => ({ id, mark: held[date.id] ?? ('none' as const) })),
    }));
  });

  protected signOf(mark: DateMark | 'none'): string {
    return SIGNS[mark];
  }

  protected ask(): void {
    if (!this.schedule.ask(this.title(), this.moments())) return;
    this.afresh.set(false);
    this.moments.set([]);
  }

  protected async startAfresh(): Promise<void> {
    if (!this.settled() && this.poll()?.answers.length) {
      const sure = await this.confirm.ask({
        title: this.t('feature.schedule.again'),
        message: this.t('feature.schedule.againAsk'),
        okLabel: this.t('feature.schedule.again'),
      });
      if (!sure) return;
    }
    this.afresh.set(true);
  }

  protected keepAsItIs(): void {
    this.afresh.set(false);
  }

  protected settle(id: string, words: string): void {
    this.schedule.settle(id, words);
  }

  protected saveCalendarFile(): void {
    const session = this.session();
    if (!session) return;
    const file = new Blob([calendarFileOf(session, Date.now())], { type: 'text/calendar' });
    downloadBlob(file, `${session.title.replace(/[\\/:*?"<>|\s]+/g, '_')}.ics`);
  }

  protected readonly googleUrl = computed(() => {
    const session = this.session();
    return session ? googleCalendarUrlOf(session) : '';
  });

  protected async copyForDiscord(): Promise<void> {
    const session = this.session();
    if (session && (await this.clipboard.copy(discordWordsOf(session)))) {
      this.snackbar.show(this.t('feature.schedule.copied'));
    }
  }

  private session(): SessionTime | null {
    const poll = this.poll();
    const date = poll?.settledDate;
    if (!poll || !date) return null;
    const title = poll.title || this.t('feature.schedule.usualTitle');
    return { title, at: date.at, minutes: SESSION_MINUTES, id: `${poll.askedAt}-${date.id}` };
  }

  private untilWords(at: number): string {
    const nights = nightsUntil(at, Date.now());
    if (nights < 0) return this.t('feature.schedule.over');
    return nights === 0 ? this.t('feature.schedule.today') : this.t('feature.schedule.inNights', { count: nights });
  }
}
