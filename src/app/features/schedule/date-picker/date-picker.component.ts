import { ChangeDetectionStrategy, Component, computed, inject, model, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAX_DATES, weeklyFrom } from '@axe/domain/schedule/schedule-dates';
import { dayWords } from '@axe/features/schedule/date-words';
import { TranslocoModule, TranslocoService } from '@jsverse/transloco';

/** The time of day a new date begins at until another is written. */
const USUAL_TIME = '21:00';
/** How many weeks on a date is offered again by one press. */
const WEEKS = 4;
const WEEK_DAYS = 7;

interface DayCell {
  readonly key: string;
  readonly day: number;
  /** The date at midnight here. */
  readonly start: Date;
  readonly past: boolean;
}

/**
 * A month to press the days of, each put on the list at the time written above it, or taken off again; every one on
 * the list may be given a time of its own.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'date-picker',
  templateUrl: './date-picker.component.html',
  imports: [FormsModule, TranslocoModule],
  host: { class: 'flex flex-wrap items-start gap-4' },
})
export class DatePickerComponent {
  private readonly lang = inject(TranslocoService).getActiveLang();

  /** The moments picked, in milliseconds since the epoch, in order. */
  readonly moments = model<readonly number[]>([]);

  protected readonly most = MAX_DATES;
  protected readonly weeks = WEEKS;
  protected readonly time = signal(USUAL_TIME);
  /** The first of the month shown. */
  private readonly month = signal(firstOfMonth(new Date()));

  protected readonly monthWords = computed(() =>
    new Intl.DateTimeFormat(this.lang, { year: 'numeric', month: 'long' }).format(this.month())
  );
  protected readonly weekdays = Array.from({ length: WEEK_DAYS }, (_, day) =>
    // The first of August 2027 is a Sunday, which the weeks begin on.
    new Intl.DateTimeFormat(this.lang, { weekday: 'short' }).format(new Date(2027, 7, 1 + day))
  );
  protected readonly blanks = computed(() => Array.from({ length: this.month().getDay() }, (_, at) => at));
  protected readonly days = computed<DayCell[]>(() => {
    const first = this.month();
    const today = startOfDay(new Date());
    const count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    return Array.from({ length: count }, (_, at) => {
      const start = new Date(first.getFullYear(), first.getMonth(), at + 1);
      return { key: keyOf(start), day: at + 1, start, past: start < today };
    });
  });
  protected readonly pickedDays = computed(() => new Set(this.moments().map((at) => keyOf(new Date(at)))));
  protected readonly rows = computed(() =>
    this.moments().map((at) => ({ at, words: dayWords(at, this.lang), time: timeOf(new Date(at)) }))
  );
  protected readonly isFull = computed(() => this.moments().length >= MAX_DATES);

  protected turn(months: number): void {
    this.month.update((month) => new Date(month.getFullYear(), month.getMonth() + months, 1));
  }

  /** Puts a day on the list, or takes every time on it off again. */
  protected press({ key, start }: DayCell): void {
    if (this.pickedDays().has(key)) this.moments.update((held) => held.filter((at) => keyOf(new Date(at)) !== key));
    else this.add([at(start, this.time())]);
  }

  /** Offers the last date on the list for the weeks after it as well, at the same time. */
  protected addWeeks(): void {
    const last = this.moments().at(-1);
    if (last !== undefined) this.add(weeklyFrom(last, WEEKS).slice(1));
  }

  protected retime(moment: number, time: string): void {
    if (!time) return;
    this.moments.update((held) => inOrder(held.map((one) => (one === moment ? at(new Date(moment), time) : one))));
  }

  protected remove(moment: number): void {
    this.moments.update((held) => held.filter((one) => one !== moment));
  }

  private add(moments: readonly number[]): void {
    this.moments.update((held) => inOrder([...held, ...moments]).slice(0, MAX_DATES));
  }
}

function firstOfMonth(day: Date): Date {
  return new Date(day.getFullYear(), day.getMonth(), 1);
}

function startOfDay(day: Date): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate());
}

function keyOf(day: Date): string {
  return `${day.getFullYear()}-${day.getMonth()}-${day.getDate()}`;
}

function timeOf(day: Date): string {
  return [day.getHours(), day.getMinutes()].map((part) => `${part}`.padStart(2, '0')).join(':');
}

function at(day: Date, time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), hours || 0, minutes || 0).getTime();
}

function inOrder(moments: readonly number[]): number[] {
  return [...new Set(moments)].sort((a, b) => a - b);
}
