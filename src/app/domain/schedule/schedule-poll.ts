import { SyncObject, SyncVar } from '@axe/core/sync/decorator';
import { ObjectNode } from '@axe/core/sync/object-node';
import { ScheduleAnswer } from '@axe/domain/schedule/schedule-answer';
import { readDates, type ScheduleDate } from '@axe/domain/schedule/schedule-dates';

/** As many letters as the title of a poll may have. */
export const MAX_SCHEDULE_TITLE = 60;

/**
 * The dates offered for the next session and the one settled on. What each seat says of them is an answer of its own
 * under this one, so that two answering at once never write over each other, and all of it is saved with the room for
 * those who come later and for the next time the room is opened.
 */
@SyncObject('schedule-poll')
export class SchedulePoll extends ObjectNode {
  @SyncVar() title: string = '';
  /** The dates, as `writeDates` writes them. */
  @SyncVar() dates: string = '';
  /** Who asked, by user id, who may settle it beside the game master. */
  @SyncVar() starter: string = '';
  /** The id of the date settled on; empty while it is open. */
  @SyncVar() settled: string = '';
  /** When it was asked, in milliseconds since the epoch. The room goes by the newest. */
  @SyncVar() askedAt: number = 0;

  get offered(): ScheduleDate[] {
    return readDates(`${this.dates ?? ''}`);
  }

  /** The date settled on, or null while it is open. */
  get settledDate(): ScheduleDate | null {
    return this.offered.find((date) => date.id === this.settled) ?? null;
  }

  get answers(): ScheduleAnswer[] {
    return this.children.filter((child): child is ScheduleAnswer => child instanceof ScheduleAnswer);
  }
}
