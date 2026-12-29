import { computed, inject, Injectable } from '@angular/core';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { generateUuid } from '@axe/core/util/uuid';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { ScheduleAnswer } from '@axe/domain/schedule/schedule-answer';
import { type DateMark, nextMark, writeDates } from '@axe/domain/schedule/schedule-dates';
import { MAX_SCHEDULE_TITLE, SchedulePoll } from '@axe/domain/schedule/schedule-poll';

/**
 * Settling when the next session is: the room's one poll of dates, asked by anyone who plays, answered by each of them
 * and settled by whoever asked or the game master. Whoever watches sees it and says nothing.
 */
@Injectable({ providedIn: 'root' })
export class ScheduleService {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly permission = inject(RolePermissionService);
  private readonly chat = inject(ChatMessageService);

  /** The poll the room goes by, the newest where two were asked at once; null for none. */
  readonly poll = computed<SchedulePoll | null>(
    () => {
      this.objectChange.collectionOf(SchedulePoll.aliasName)();
      this.objectChange.collectionOf(ScheduleAnswer.aliasName)();
      const polls = this.objectStore.getObjects(SchedulePoll);
      for (const poll of polls) {
        this.objectChange.versionOf(poll.identifier)();
        for (const answer of poll.answers) this.objectChange.versionOf(answer.identifier)();
      }
      return polls.sort((a, b) => b.askedAt - a.askedAt || a.identifier.localeCompare(b.identifier))[0] ?? null;
    },
    { equal: () => false }
  );

  /** What this seat has said, or null where it has said nothing. */
  readonly mine = computed(() => this.poll()?.answers.find((answer) => answer.userId === PeerCursor.myUserId) ?? null, {
    equal: () => false,
  });

  /**
   * An answer given under this seat's name by somebody no longer here, which is likely its own from before: a seat of a
   * room without logins is another user each time its tab is opened anew. Null where this seat has answered already.
   */
  readonly fromBefore = computed(
    () => {
      this.objectChange.networkVersion();
      const poll = this.poll();
      const name = PeerCursor.myCursor?.name.trim() ?? '';
      if (!poll || !name || this.mine()) return null;
      return (
        poll.answers.find((answer) => answer.name.trim() === name && !PeerCursor.findByUserId(answer.userId)) ?? null
      );
    },
    { equal: () => false }
  );

  /** Whether this seat may ask, and answer: anyone who plays, but nobody who watches. */
  mayTakePart(): boolean {
    this.objectChange.trackMyCursor();
    return this.permission.canEditTabletop();
  }

  maySettle(): boolean {
    this.objectChange.trackMyCursor();
    const poll = this.poll();
    return poll !== null && (this.permission.isGameMaster() || poll.starter === PeerCursor.myUserId);
  }

  /** Asks about dates, in the place of what was asked before. Answers the poll, or null where there is nothing to ask. */
  ask(title: string, moments: readonly number[]): SchedulePoll | null {
    if (!this.mayTakePart() || moments.length < 1) return null;
    const poll = this.replacedBy(title, moments);
    poll.initialize();
    this.chat.sendSystemNotice('schedule', encodeI18nMessage('feature.schedule.asked', { title: poll.title }));
    return poll;
  }

  /** Puts a session settled elsewhere in the place of what was asked before, and tells the room when it is. */
  decide(title: string, at: number, dateWords: string): void {
    const poll = this.replacedBy(title, [at]);
    poll.settled = poll.offered[0].id;
    poll.initialize();
    this.tellSettled(poll, dateWords);
  }

  /** Moves what this seat says of a date on to the next mark. Nothing more is said once a date is settled on. */
  press(dateId: string): void {
    const poll = this.poll();
    if (!poll || poll.settledDate || !this.mayTakePart()) return;
    const answer = this.mine() ?? this.newAnswer(poll);
    this.say(answer, { ...answer.held, [dateId]: nextMark(answer.held[dateId]) });
  }

  /** Says the same of every date this seat has said nothing of yet. */
  markRest(mark: DateMark): void {
    const poll = this.poll();
    if (!poll || poll.settledDate || !this.mayTakePart()) return;
    const answer = this.mine() ?? this.newAnswer(poll);
    const rest = poll.offered.filter((date) => answer.held[date.id] === undefined).map((date) => [date.id, mark]);
    this.say(answer, { ...answer.held, ...Object.fromEntries(rest) });
  }

  /** Takes up an answer from before as this seat's own. */
  goOnFrom(answer: ScheduleAnswer): void {
    if (this.fromBefore() !== answer || !this.mayTakePart()) return;
    answer.userId = PeerCursor.myUserId;
    this.objectChange.notifyChanged(answer.identifier);
  }

  /** Settles on a date, which the room is told as it is written out for the reader who settles it. */
  settle(dateId: string, dateWords: string): void {
    const poll = this.poll();
    if (!poll || !this.maySettle() || !poll.offered.some((date) => date.id === dateId)) return;
    poll.settled = dateId;
    this.objectChange.notifyChanged(poll.identifier);
    this.tellSettled(poll, dateWords);
  }

  /** Opens a settled poll again, with everything said of it as it was. */
  reopen(): void {
    const poll = this.poll();
    if (!poll || !this.maySettle()) return;
    poll.settled = '';
    this.objectChange.notifyChanged(poll.identifier);
  }

  /** Puts the poll away, with all that was said of it. */
  putAway(): void {
    if (this.maySettle()) this.poll()?.destroy();
  }

  /** A poll of these dates, not yet in the room, with what was asked before put away. */
  private replacedBy(title: string, moments: readonly number[]): SchedulePoll {
    for (const before of this.objectStore.getObjects(SchedulePoll)) before.destroy();
    const poll = new SchedulePoll();
    poll.title = title.trim().slice(0, MAX_SCHEDULE_TITLE);
    poll.dates = writeDates(moments.map((at) => ({ id: generateUuid().slice(0, 8), at })));
    poll.starter = PeerCursor.myUserId;
    poll.askedAt = Date.now();
    return poll;
  }

  private tellSettled(poll: SchedulePoll, dateWords: string): void {
    this.chat.sendSystemNotice(
      'schedule',
      encodeI18nMessage('feature.schedule.settledSaid', { title: poll.title, date: dateWords })
    );
  }

  private newAnswer(poll: SchedulePoll): ScheduleAnswer {
    const answer = new ScheduleAnswer();
    answer.userId = PeerCursor.myUserId;
    answer.name = PeerCursor.myCursor.name;
    answer.initialize();
    poll.appendChild(answer);
    return answer;
  }

  private say(answer: ScheduleAnswer, marks: Readonly<Record<string, DateMark>>): void {
    answer.marks = JSON.stringify(marks);
    answer.name = PeerCursor.myCursor.name;
    this.objectChange.notifyChanged(answer.identifier);
  }
}
