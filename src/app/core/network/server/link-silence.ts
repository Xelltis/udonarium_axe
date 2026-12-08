/**
 * The least time between two asks whether the room server is still there for both to be answered:
 * longer than the 5 seconds a room server spread over instances waits before it passes the next ping
 * of a socket on to the instance holding the room, answering none that comes sooner.
 */
export const ASK_GAP_MS = 6_000;

/**
 * How long an ask waits for anything at all to come back before the link is taken as gone: longer
 * than ASK_GAP_MS, so that an ask a room server spread over instances let go unanswered is followed
 * by another in time.
 */
export const PONG_TIMEOUT_MS = 10_000;

/**
 * How late a check of the link may run and still be taken as one the page ran in time: twice the
 * second a hidden tab's timers are held to. A check any later ran on a page held back harder, kept
 * aside or on a device asleep, where what came back meanwhile may not have been heard yet.
 */
export const LATE_CHECK_MS = 2_000;

/**
 * What a check of the link finds: that something came back since the ask it was set for, that the
 * wait has moved on to a later ask and the check is to be set again, that the link is to be made sure
 * of by asking once more, or that it is gone.
 */
export type SilenceVerdict = 'answered' | 'waiting' | 'confirm' | 'lost';

/**
 * Judges a link to the room server by what comes back to the asks whether the server is still there,
 * by the times it is handed rather than a clock of its own. The server answers every ask at once but
 * sends nothing of its own on any schedule, so a link gone silent without a close shows only as an ask
 * left unanswered: anything at all that comes back answers it.
 *
 * The wait runs from the oldest ask still unanswered. A check of it that runs late tells only that the
 * page could not keep time, as a tab in the background, a page kept aside or a device asleep cannot,
 * and that an answer may be on its way in still: it takes nothing as gone, but has the link made sure
 * of by an ask made then, as the page coming back to the reader has, and the link is judged by that
 * ask however late its own check runs.
 */
export class LinkSilence {
  /** When the oldest ask still unanswered went, or null while none waits. */
  private waitingSince: number | null = null;
  /** Whether that ask went to make sure of the link. */
  private confirming = false;
  private lastAskedAt = -Infinity;

  /** When the wait for the ask still unanswered runs out, or null while none waits. */
  get deadline(): number | null {
    return this.waitingSince === null ? null : this.waitingSince + PONG_TIMEOUT_MS;
  }

  /** Whether an ask went less than ASK_GAP_MS before the time given, so that another then would go unanswered. */
  askedLately(at: number): boolean {
    return at - this.lastAskedAt < ASK_GAP_MS;
  }

  /** Notes an ask that went at the time given. */
  asked(at: number): void {
    this.lastAskedAt = at;
    this.waitingSince ??= at;
  }

  /** Something came from the server, which answers whatever was asked. */
  heard(): void {
    this.waitingSince = null;
    this.confirming = false;
  }

  /**
   * Makes sure of the link by an ask at the time given, and tells whether that ask is to go. None goes
   * after an ask a moment ago: the link is judged by that one instead, or, answered already, needs no
   * making sure of.
   */
  confirm(at: number): boolean {
    if (this.askedLately(at)) {
      if (this.waitingSince !== null) {
        this.waitingSince = this.lastAskedAt;
        this.confirming = true;
      }
      return false;
    }
    this.lastAskedAt = at;
    this.waitingSince = at;
    this.confirming = true;
    return true;
  }

  /**
   * What a check set for the deadline given finds, run at the time given. It runs no sooner than the
   * deadline it was set for, so a check of the deadline still waited on finds the link gone, unless it
   * ran late on an ask that was not making sure of the link.
   */
  check(dueAt: number, at: number): SilenceVerdict {
    const deadline = this.deadline;
    if (deadline === null) return 'answered';
    if (dueAt < deadline) return 'waiting';
    if (at - dueAt > LATE_CHECK_MS && !this.confirming) return 'confirm';
    return 'lost';
  }

  /** Forgets every ask, as for a link opened afresh or let go. */
  reset(): void {
    this.waitingSince = null;
    this.confirming = false;
    this.lastAskedAt = -Infinity;
  }
}
