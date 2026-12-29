import { SyncObject, SyncVar } from '@axe/core/sync/decorator';
import { ObjectNode } from '@axe/core/sync/object-node';
import { type DateMarks, readMarks } from '@axe/domain/schedule/schedule-dates';

/** What one seat says of the dates of a poll, under the name it went by as it said so. */
@SyncObject('schedule-answer')
export class ScheduleAnswer extends ObjectNode {
  /** Whose it is, by user id. */
  @SyncVar() userId: string = '';
  @SyncVar() name: string = '';
  /** The marks, a date id to each, as JSON. */
  @SyncVar() marks: string = '';

  get held(): DateMarks {
    return readMarks(`${this.marks ?? ''}`);
  }
}
