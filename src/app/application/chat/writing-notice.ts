import { InjectionToken } from '@angular/core';
import { callWritingAMessage } from '@axe/core/event/domain-events';

/** The least time between two typing notices of one writer, in milliseconds. */
export const WRITING_NOTICE_REST_MS = 200;

/** Sends a typing notice: in a chat tab, to one peer alone or to the whole room, and as a speaker where one is given. */
export type WritingNoticeSend = (tabIdentifier: string, sendTo?: string, speakerIdentifier?: string) => void;

/** How typing notices go out: over the room's network, as `callWritingAMessage` sends them. */
export const WRITING_NOTICE_SEND = new InjectionToken<WritingNoticeSend>('WRITING_NOTICE_SEND', {
  providedIn: 'root',
  factory: () => callWritingAMessage,
});

/**
 * One writer's typing notices, which tell the others in the room that this seat is typing, the chat
 * box's and an AI's alike: a notice goes out at most once every {@link WRITING_NOTICE_REST_MS}, by
 * this device's clock, and each writer rests apart from any other at the same seat.
 */
export class WritingNotice {
  private lastAt = Number.NEGATIVE_INFINITY;

  constructor(private readonly send: WritingNoticeSend) {}

  /** Whether a notice went out too lately for another to go now. */
  get resting(): boolean {
    return Date.now() - this.lastAt < WRITING_NOTICE_REST_MS;
  }

  /** Sends a notice unless one went out too lately, answering whether it went. */
  tell(tabIdentifier: string, sendTo?: string, speakerIdentifier?: string): boolean {
    if (this.resting) return false;
    this.lastAt = Date.now();
    this.send(tabIdentifier, sendTo, speakerIdentifier);
    return true;
  }
}
