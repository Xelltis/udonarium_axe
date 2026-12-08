import { ASK_GAP_MS, LATE_CHECK_MS, LinkSilence } from '@axe/core/network/server/link-silence';
import { PING } from '@axe/core/network/server/server-protocol';

/**
 * How long a connection waits between asking whether the server is still there. The server sends
 * nothing of its own on any schedule and closes no link for its silence, so a link gone silent without
 * a close is found only by asking, within this and PONG_TIMEOUT_MS of going: well inside the 25
 * seconds the protocol has each seat ask within, and longer than ASK_GAP_MS, so that every ask is
 * answered.
 */
export const PING_INTERVAL_MS = 15_000;
/**
 * How long it waits between asking while somebody looks at how the link is doing, to tell how long
 * an answer takes: as often as a room server spread over instances answers every ask.
 */
export const WATCHED_PING_INTERVAL_MS = ASK_GAP_MS;
/**
 * How long a connection waits to be let into the room after it says hello before it takes the
 * connection as lost: longer than a room server spread over instances looks for the one holding
 * the room (twice its 15-second lease), so that a holder gone silent does not keep it waiting.
 */
export const WELCOME_TIMEOUT_MS = 45_000;

/** A WebSocket's readyState while it is open. */
export const SOCKET_OPEN = 1;

/** What a heartbeat asks of the connection whose link it watches. */
export interface LinkHeartbeatHost {
  /** Whether the socket is still the connection's link. */
  isCurrent(socket: WebSocket): boolean;
  /** Whether the seat has been let into the room over the link. */
  welcomed(): boolean;
  /** Takes the link as lost, closing it with the code and reason given. */
  lost(socket: WebSocket, code: number, reason: string): void;
}

/**
 * Watches a link for the room server gone silent: it waits WELCOME_TIMEOUT_MS for the seat to be let
 * in, a little more where that wait runs out late, and asks every PING_INTERVAL_MS whether the server is still there, taking the link as lost when
 * nothing at all comes back to an ask, as {@link LinkSilence} judges it, rather than wait for a close
 * that a dead link may take a minute to report, or never does. How long the last answer took to come
 * back is kept, and asked for every WATCHED_PING_INTERVAL_MS while somebody looks.
 */
export class LinkHeartbeat {
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private checkTimer: ReturnType<typeof setTimeout> | null = null;
  private welcomeTimer: ReturnType<typeof setTimeout> | null = null;
  private socket: WebSocket | null = null;
  private interval = PING_INTERVAL_MS;
  private readonly silence = new LinkSilence();
  /** When the last ask that waits for its answer went, or null while none waits. */
  private askedAt: number | null = null;
  private answerMs = 0;

  constructor(private readonly host: LinkHeartbeatHost) {}

  /** How long the last answer to a ping took to come back, in milliseconds; 0 before any has on this link. */
  get roundTripMs(): number {
    return this.answerMs;
  }

  /** Starts watching a link just opened, in place of any watched before. */
  start(socket: WebSocket): void {
    this.stop();
    this.socket = socket;
    this.awaitWelcome(socket, WELCOME_TIMEOUT_MS, true);
    this.keepAsking();
  }

  /**
   * Waits the time given for the seat to be let in over a link, and takes the link as lost when it is
   * not by then. A wait that runs out late tells only that the page could not keep time, and that the
   * welcome may have come meanwhile without being heard yet: it waits LATE_CHECK_MS more, once, and
   * takes the link as lost after that however late that wait runs out.
   */
  private awaitWelcome(socket: WebSocket, ms: number, mayWaitAgain: boolean): void {
    const dueAt = Date.now() + ms;
    this.welcomeTimer = setTimeout(() => {
      this.welcomeTimer = null;
      if (!this.host.isCurrent(socket) || this.host.welcomed()) return;
      if (mayWaitAgain && Date.now() - dueAt > LATE_CHECK_MS) this.awaitWelcome(socket, LATE_CHECK_MS, false);
      else this.host.lost(socket, 4002, 'no welcome');
    }, ms);
  }

  /**
   * Asks every WATCHED_PING_INTERVAL_MS while somebody looks at how the link is doing, and every
   * PING_INTERVAL_MS again once nobody does. Looking afresh asks at once, unless it asked a moment ago.
   */
  watch(closely: boolean): void {
    const interval = closely ? WATCHED_PING_INTERVAL_MS : PING_INTERVAL_MS;
    if (interval === this.interval) return;
    this.interval = interval;
    if (this.pingTimer == null) return;
    this.keepAsking();
    if (closely && !this.silence.askedLately(Date.now())) this.ask();
  }

  /** Anything from the server shows it is there, a pong or otherwise. */
  heard(): void {
    this.silence.heard();
    this.stopChecking();
  }

  /**
   * The answer to a ping came, which tells how long it took, timed from the last ping. A ping goes
   * every while though one waits for its answer, so that, while the link is watched closely, one left
   * unanswered is followed by another within PONG_TIMEOUT_MS and does not end a link still there.
   * Which ping an answer is to cannot be told, so one slower than the pings are apart reads as the
   * time since the last ping, and one left unanswered does not stretch the next.
   */
  answered(): void {
    if (this.askedAt !== null) this.answerMs = Date.now() - this.askedAt;
    this.askedAt = null;
    this.heard();
  }

  /**
   * Makes sure at once that the link is still there, as the page comes back to its reader or the
   * network comes back, after which a link that looks open may have gone without a word: asks now,
   * unless it asked a moment ago, and takes the link as lost when nothing comes back to that ask.
   */
  confirm(): void {
    const socket = this.socket;
    if (!socket || !this.host.isCurrent(socket) || socket.readyState !== SOCKET_OPEN) return;
    const at = Date.now();
    if (this.silence.confirm(at)) this.sendPing(socket, at);
    this.checkInTime(socket);
  }

  /** Stops watching, forgetting the link and every ask on it. */
  stop(): void {
    if (this.pingTimer != null) clearInterval(this.pingTimer);
    this.pingTimer = null;
    if (this.welcomeTimer != null) clearTimeout(this.welcomeTimer);
    this.welcomeTimer = null;
    this.stopChecking();
    this.silence.reset();
    this.socket = null;
    this.askedAt = null;
    this.answerMs = 0;
  }

  private keepAsking(): void {
    if (this.pingTimer != null) clearInterval(this.pingTimer);
    this.pingTimer = setInterval(() => this.ask(), this.interval);
  }

  private ask(): void {
    const socket = this.socket;
    if (!socket || !this.host.isCurrent(socket) || socket.readyState !== SOCKET_OPEN) return;
    const at = Date.now();
    this.silence.asked(at);
    this.sendPing(socket, at);
    if (this.checkTimer == null) this.checkInTime(socket);
  }

  private sendPing(socket: WebSocket, at: number): void {
    socket.send(PING);
    this.askedAt = at;
  }

  /** Sets the check of the link for when the wait for the ask still unanswered runs out, in place of any set before. */
  private checkInTime(socket: WebSocket): void {
    this.stopChecking();
    const dueAt = this.silence.deadline;
    if (dueAt === null) return;
    this.checkTimer = setTimeout(
      () => {
        this.checkTimer = null;
        this.check(socket, dueAt);
      },
      Math.max(0, dueAt - Date.now())
    );
  }

  private check(socket: WebSocket, dueAt: number): void {
    if (!this.host.isCurrent(socket)) return;
    const verdict = this.silence.check(dueAt, Date.now());
    if (verdict === 'waiting') {
      this.checkInTime(socket);
    } else if (verdict === 'confirm' && socket.readyState === SOCKET_OPEN) {
      this.confirm();
    } else if (verdict !== 'answered') {
      this.host.lost(socket, 4001, 'no answer to ping');
    }
  }

  private stopChecking(): void {
    if (this.checkTimer != null) clearTimeout(this.checkTimer);
    this.checkTimer = null;
  }
}
