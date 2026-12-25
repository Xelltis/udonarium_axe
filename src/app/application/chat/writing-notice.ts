import { InjectionToken } from '@angular/core';
import { callWritingAMessage } from '@axe/core/event/domain-events';
import { PeerContext } from '@axe/core/network/peer-context';
import { ObjectStore } from '@axe/core/sync/object-store';
import { recipientsOf } from '@axe/domain/chat/whisper-recipients';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';

/** The least time between two typing notices of one writer, in milliseconds. */
export const WRITING_NOTICE_REST_MS = 200;

/** How long the others' chat keeps showing a writer typing after their last notice, in milliseconds. */
export const WRITING_MARK_HOLD_MS = 2000;

/**
 * How often a writer at work with no keys to press, as an AI, tells it, in milliseconds: twice in the
 * while the others' chat holds the mark ({@link WRITING_MARK_HOLD_MS}), so it shows without a gap,
 * and no oftener, as every notice goes over the room's network.
 */
export const WRITING_NOTICE_KEEP_MS = WRITING_MARK_HOLD_MS / 2;

/**
 * Whom a typing notice goes to for a line said to `recipients`, seats' cursors as `writeRecipients`
 * writes them, or empty for none: undefined, the whole room, for a line to nobody in particular; and
 * for a whisper the peers of those seats alone that are here, none where none of them is, as the
 * notice of a whisper never goes to the whole room.
 */
export function writingNoticePeersOf(recipients: string): string[] | undefined {
  const seats = recipientsOf(recipients);
  if (seats.length < 1) return undefined;
  return seats.flatMap((identifier) => {
    const seat = ObjectStore.instance.get(identifier);
    const peerId = seat instanceof PeerCursor ? PeerContext.parse(seat.peerId)?.peerId : null;
    return peerId ? [peerId] : [];
  });
}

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

  /**
   * Sends a notice, to each of `peers` alone or to the whole room where they are left out, unless one
   * went out too lately or there is nobody to tell; answers whether it went.
   */
  tell(tabIdentifier: string, peers?: readonly string[], speakerIdentifier?: string): boolean {
    if (this.resting || peers?.length === 0) return false;
    this.lastAt = Date.now();
    for (const peer of peers ?? [undefined]) this.send(tabIdentifier, peer, speakerIdentifier);
    return true;
  }
}
