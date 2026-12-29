/** What a seat says of a date: it can, it might, or it cannot. */
export const DATE_MARKS = ['yes', 'maybe', 'no'] as const;
export type DateMark = (typeof DATE_MARKS)[number];

/** The most dates one poll offers. */
export const MAX_DATES = 20;
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_DAYS = 7;

/** A date offered: when it begins, in milliseconds since the epoch, so that every seat reads it in its own zone. */
export interface ScheduleDate {
  readonly id: string;
  readonly at: number;
}

/** What one seat says of the dates, by the id of each; a date it has said nothing of is missing. */
export type DateMarks = Readonly<Record<string, DateMark>>;

/** How a date stands with those who have answered. */
export interface DateStanding extends ScheduleDate {
  readonly yes: number;
  readonly maybe: number;
  readonly no: number;
  /** Whether everyone who answered said they can or might, and there is somebody. */
  readonly suitsAll: boolean;
}

/** Reads the dates of a poll, leaving out what is none, in the order of time. */
export function readDates(written: string): ScheduleDate[] {
  const held = parsed(written);
  if (!Array.isArray(held)) return [];
  const dates = held.flatMap((entry: unknown) => {
    const { id, at } = (entry ?? {}) as { id?: unknown; at?: unknown };
    return typeof id === 'string' && id !== '' && typeof at === 'number' && Number.isFinite(at) ? [{ id, at }] : [];
  });
  return inTime(dates).slice(0, MAX_DATES);
}

/** Writes dates as a poll holds them, each moment once and no more than a poll may offer. */
export function writeDates(dates: readonly ScheduleDate[]): string {
  const once = new Map(inTime(dates).map((date) => [date.at, date]));
  return JSON.stringify([...once.values()].slice(0, MAX_DATES).map(({ id, at }) => ({ id, at })));
}

/** Reads what a seat says of the dates, leaving out any word that is no mark. */
export function readMarks(written: string): DateMarks {
  const held = parsed(written);
  if (typeof held !== 'object' || held === null || Array.isArray(held)) return {};
  return Object.fromEntries(
    Object.entries(held).filter((entry): entry is [string, DateMark] => DATE_MARKS.includes(entry[1] as DateMark))
  );
}

/** The mark a press on a date goes on to: can, might, cannot, and can again. */
export function nextMark(mark: DateMark | undefined): DateMark {
  if (mark === undefined) return 'yes';
  return DATE_MARKS[(DATE_MARKS.indexOf(mark) + 1) % DATE_MARKS.length];
}

/** How every date stands with the answers given. One a seat has said nothing of does not suit all. */
export function standingsOf(dates: readonly ScheduleDate[], answers: readonly DateMarks[]): DateStanding[] {
  return dates.map((date) => {
    const marks = answers.map((answer) => answer[date.id]);
    const count = (mark: DateMark): number => marks.filter((held) => held === mark).length;
    const [yes, maybe, no] = DATE_MARKS.map(count);
    return { ...date, yes, maybe, no, suitsAll: marks.length > 0 && yes + maybe === marks.length };
  });
}

/** The dates that suit the most first: those that suit all, then by how many can and how many might; else as they were. */
export function bestFirst(standings: readonly DateStanding[]): DateStanding[] {
  return [...standings].sort(
    (a, b) => Number(b.suitsAll) - Number(a.suitsAll) || b.yes - a.yes || b.maybe - a.maybe || a.at - b.at
  );
}

/** The same time of the same day of so many weeks on, by the clock on the wall of this zone. */
export function weeklyFrom(at: number, weeks: number): number[] {
  return Array.from({ length: weeks }, (_, week) => {
    const day = new Date(at);
    day.setDate(day.getDate() + week * WEEK_DAYS);
    return day.getTime();
  });
}

/** How many nights there are until a moment, by the calendar of this zone: 0 for today, below 0 for a day gone by. */
export function nightsUntil(at: number, now: number): number {
  return Math.round((startOfDay(at) - startOfDay(now)) / DAY_MS);
}

function startOfDay(at: number): number {
  const day = new Date(at);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
}

function inTime(dates: readonly ScheduleDate[]): ScheduleDate[] {
  return [...dates].sort((a, b) => a.at - b.at);
}

function parsed(written: string): unknown {
  try {
    return JSON.parse(written);
  } catch {
    return null;
  }
}
