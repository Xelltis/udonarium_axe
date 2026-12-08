import {
  LinkHeartbeat,
  PING_INTERVAL_MS,
  SOCKET_OPEN,
  WATCHED_PING_INTERVAL_MS,
  WELCOME_TIMEOUT_MS,
} from '@axe/core/network/server/link-heartbeat';
import { ASK_GAP_MS, LATE_CHECK_MS, PONG_TIMEOUT_MS } from '@axe/core/network/server/link-silence';
import { PING } from '@axe/core/network/server/server-protocol';

describe('LinkHeartbeat', () => {
  let current: WebSocket | null;
  let welcomed: boolean;
  let lost: { code: number; reason: string }[];
  let heartbeat: LinkHeartbeat;

  function openSocket(): WebSocket & { sent: unknown[] } {
    const sent: unknown[] = [];
    const socket = { readyState: SOCKET_OPEN, sent, send: (data: unknown) => sent.push(data) };
    return socket as unknown as WebSocket & { sent: unknown[] };
  }

  beforeEach(() => {
    vi.useFakeTimers();
    current = null;
    welcomed = false;
    lost = [];
    heartbeat = new LinkHeartbeat({
      isCurrent: (socket) => socket === current,
      welcomed: () => welcomed,
      lost: (_socket, code, reason) => lost.push({ code, reason }),
    });
  });

  afterEach(() => {
    heartbeat.stop();
    vi.useRealTimers();
  });

  it('takes the link as lost when the seat is not let in in time', () => {
    current = openSocket();
    heartbeat.start(current);

    vi.advanceTimersByTime(WELCOME_TIMEOUT_MS - 1);
    expect(lost).not.toContainEqual({ code: 4002, reason: 'no welcome' });
    vi.advanceTimersByTime(1);
    expect(lost).toContainEqual({ code: 4002, reason: 'no welcome' });
  });

  it('waits no longer once the seat is let in', () => {
    current = openSocket();
    heartbeat.start(current);
    welcomed = true;
    heartbeat.heard();

    vi.advanceTimersByTime(WELCOME_TIMEOUT_MS);

    expect(lost).not.toContainEqual({ code: 4002, reason: 'no welcome' });
  });

  it('asks every while whether the server is there, and takes silence as a lost link', () => {
    welcomed = true;
    const socket = openSocket();
    current = socket;
    heartbeat.start(socket);

    vi.advanceTimersByTime(PING_INTERVAL_MS);
    expect(socket.sent).toEqual([PING]);
    vi.advanceTimersByTime(PONG_TIMEOUT_MS - 1);
    expect(lost).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(lost).toEqual([{ code: 4001, reason: 'no answer to ping' }]);
  });

  it('keeps the link while anything is heard from the server', () => {
    welcomed = true;
    const socket = openSocket();
    current = socket;
    heartbeat.start(socket);

    for (let ping = 0; ping < 3; ping++) {
      vi.advanceTimersByTime(PING_INTERVAL_MS);
      heartbeat.heard();
    }

    expect(socket.sent).toEqual([PING, PING, PING]);
    expect(lost).toEqual([]);
  });

  it('leaves a link alone once it is no longer the connection’s, or not open', () => {
    welcomed = true;
    const socket = openSocket();
    current = socket;
    heartbeat.start(socket);
    vi.advanceTimersByTime(PING_INTERVAL_MS);
    current = null;

    vi.advanceTimersByTime(PONG_TIMEOUT_MS + PING_INTERVAL_MS);

    expect(socket.sent).toEqual([PING]);
    expect(lost).toEqual([]);
  });

  it('tells how long the answer to a ping took, and nothing before one comes or on a link started afresh', () => {
    welcomed = true;
    const socket = openSocket();
    current = socket;
    heartbeat.start(socket);
    heartbeat.answered();
    expect(heartbeat.roundTripMs).toBe(0);

    vi.advanceTimersByTime(PING_INTERVAL_MS);
    vi.advanceTimersByTime(120);
    heartbeat.answered();
    expect(heartbeat.roundTripMs).toBe(120);

    heartbeat.start(socket);
    expect(heartbeat.roundTripMs).toBe(0);
  });

  it('keeps pinging while one ping waits, so one left unanswered ends no link, and times an answer from the last', () => {
    welcomed = true;
    const socket = openSocket();
    current = socket;
    heartbeat.start(socket);
    heartbeat.watch(true);

    vi.advanceTimersByTime(300);
    heartbeat.answered();
    expect(heartbeat.roundTripMs).toBe(300);

    vi.advanceTimersByTime(WATCHED_PING_INTERVAL_MS - 300);
    vi.advanceTimersByTime(WATCHED_PING_INTERVAL_MS);
    vi.advanceTimersByTime(80);
    heartbeat.answered();

    expect(heartbeat.roundTripMs).toBe(80);
    expect(socket.sent).toEqual([PING, PING, PING]);
    expect(lost).toEqual([]);
  });

  it('asks more often while somebody looks, at once unless it asked a moment ago, and as before once nobody does', () => {
    welcomed = true;
    const socket = openSocket();
    current = socket;
    heartbeat.watch(true);
    heartbeat.watch(false);
    heartbeat.start(socket);

    heartbeat.watch(true);
    expect(socket.sent).toEqual([PING]);
    heartbeat.answered();
    heartbeat.watch(false);
    heartbeat.watch(true);
    expect(socket.sent).toEqual([PING]);
    heartbeat.watch(true);

    vi.advanceTimersByTime(WATCHED_PING_INTERVAL_MS);
    expect(socket.sent).toEqual([PING, PING]);
    heartbeat.answered();

    heartbeat.watch(false);
    vi.advanceTimersByTime(PING_INTERVAL_MS - 1);
    expect(socket.sent).toEqual([PING, PING]);
    vi.advanceTimersByTime(1);
    expect(socket.sent).toEqual([PING, PING, PING]);
  });

  it('watches nothing once stopped', () => {
    const socket = openSocket();
    current = socket;
    heartbeat.start(socket);
    heartbeat.stop();

    vi.advanceTimersByTime(WELCOME_TIMEOUT_MS + PING_INTERVAL_MS);

    expect(socket.sent).toEqual([]);
    expect(lost).toEqual([]);
  });

  it('asks within the 25 seconds the protocol has each seat ping within, and no sooner than a room server answers', () => {
    expect(PING_INTERVAL_MS).toBeLessThanOrEqual(25_000);
    expect(PING_INTERVAL_MS).toBeGreaterThanOrEqual(ASK_GAP_MS);
    expect(WATCHED_PING_INTERVAL_MS).toBeGreaterThan(5_000);
    expect(PONG_TIMEOUT_MS).toBeGreaterThan(WATCHED_PING_INTERVAL_MS);
  });

  describe('a check that runs late, as on a device waking from sleep', () => {
    const HOUR = 60 * 60_000;

    /** Lets the clock run on while every timer waits, as a device asleep or a tab held back holds them. */
    function holdTimers(ms: number): void {
      vi.setSystemTime(Date.now() + ms);
    }

    function sleepAnHour(): void {
      holdTimers(HOUR);
    }

    it('asks once more rather than take the link as lost, and takes it as lost when that ask goes unanswered', () => {
      welcomed = true;
      const socket = openSocket();
      current = socket;
      heartbeat.start(socket);
      vi.advanceTimersByTime(PING_INTERVAL_MS);

      sleepAnHour();
      vi.advanceTimersByTime(PONG_TIMEOUT_MS);
      expect(lost).toEqual([]);
      expect(socket.sent.length).toBeGreaterThan(1);

      vi.advanceTimersByTime(PONG_TIMEOUT_MS - 1);
      expect(lost).toEqual([]);
      vi.advanceTimersByTime(1);
      expect(lost).toEqual([{ code: 4001, reason: 'no answer to ping' }]);
    });

    it('keeps the link when the answer comes in after waking', () => {
      welcomed = true;
      const socket = openSocket();
      current = socket;
      heartbeat.start(socket);
      vi.advanceTimersByTime(PING_INTERVAL_MS);

      sleepAnHour();
      vi.advanceTimersByTime(PONG_TIMEOUT_MS);
      heartbeat.answered();
      vi.advanceTimersByTime(PONG_TIMEOUT_MS);

      expect(lost).toEqual([]);
    });

    it('waits a little more for the welcome, and takes the link as lost when the seat is still not let in', () => {
      current = openSocket();
      heartbeat.start(current);

      sleepAnHour();
      vi.advanceTimersByTime(WELCOME_TIMEOUT_MS);
      expect(lost).not.toContainEqual({ code: 4002, reason: 'no welcome' });
      vi.advanceTimersByTime(LATE_CHECK_MS - 1);
      expect(lost).not.toContainEqual({ code: 4002, reason: 'no welcome' });
      vi.advanceTimersByTime(1);
      expect(lost).toContainEqual({ code: 4002, reason: 'no welcome' });
    });

    it('keeps the link when the welcome is heard after waking', () => {
      current = openSocket();
      heartbeat.start(current);

      sleepAnHour();
      vi.advanceTimersByTime(WELCOME_TIMEOUT_MS);
      welcomed = true;
      vi.advanceTimersByTime(LATE_CHECK_MS);

      expect(lost).not.toContainEqual({ code: 4002, reason: 'no welcome' });
    });

    it('waits for the welcome only once more, however late that wait runs out', () => {
      current = openSocket();
      heartbeat.start(current);

      holdTimers(60_000);
      vi.advanceTimersByTime(WELCOME_TIMEOUT_MS);
      holdTimers(60_000);
      vi.advanceTimersByTime(LATE_CHECK_MS);

      expect(lost).toContainEqual({ code: 4002, reason: 'no welcome' });
    });

    it('takes the link as lost in a tab whose timers are held back a minute, once the ask made to make sure goes unanswered', () => {
      welcomed = true;
      const socket = openSocket();
      current = socket;
      heartbeat.start(socket);
      vi.advanceTimersByTime(PING_INTERVAL_MS);

      holdTimers(60_000);
      vi.advanceTimersByTime(PONG_TIMEOUT_MS);
      expect(lost).toEqual([]);
      holdTimers(60_000);
      vi.advanceTimersByTime(PONG_TIMEOUT_MS);

      expect(lost).toEqual([{ code: 4001, reason: 'no answer to ping' }]);
    });
  });

  describe('making sure of the link at once, as the page or the network comes back', () => {
    it('asks at once, and takes the link as lost when nothing comes back to that ask', () => {
      welcomed = true;
      const socket = openSocket();
      current = socket;
      heartbeat.start(socket);
      vi.advanceTimersByTime(PING_INTERVAL_MS - ASK_GAP_MS);

      heartbeat.confirm();
      expect(socket.sent).toEqual([PING]);
      vi.advanceTimersByTime(PONG_TIMEOUT_MS - 1);
      expect(lost).toEqual([]);
      vi.advanceTimersByTime(1);

      expect(lost).toEqual([{ code: 4001, reason: 'no answer to ping' }]);
    });

    it('keeps a link that answers', () => {
      welcomed = true;
      const socket = openSocket();
      current = socket;
      heartbeat.start(socket);

      heartbeat.confirm();
      vi.advanceTimersByTime(40);
      heartbeat.answered();
      vi.advanceTimersByTime(PONG_TIMEOUT_MS);

      expect(lost).toEqual([]);
      expect(heartbeat.roundTripMs).toBe(40);
    });

    it('waits on an ask a moment ago rather than ask again, as a room server would leave the second unanswered', () => {
      welcomed = true;
      const socket = openSocket();
      current = socket;
      heartbeat.start(socket);
      vi.advanceTimersByTime(PING_INTERVAL_MS);
      vi.advanceTimersByTime(ASK_GAP_MS - 1);

      heartbeat.confirm();
      expect(socket.sent).toEqual([PING]);
      vi.advanceTimersByTime(PONG_TIMEOUT_MS - ASK_GAP_MS + 1);

      expect(lost).toEqual([{ code: 4001, reason: 'no answer to ping' }]);
    });

    it('asks nothing of a link not open yet, nor of one no longer the connection’s', () => {
      const connecting = { ...openSocket(), readyState: 0 } as unknown as WebSocket & { sent: unknown[] };
      current = connecting;
      heartbeat.start(connecting);
      heartbeat.confirm();
      expect(connecting.sent).toEqual([]);

      const socket = openSocket();
      heartbeat.start(socket);
      heartbeat.confirm();
      expect(socket.sent).toEqual([]);
    });

    it('holds no timer once stopped', () => {
      welcomed = true;
      const socket = openSocket();
      current = socket;
      heartbeat.start(socket);
      heartbeat.confirm();

      heartbeat.stop();

      expect(vi.getTimerCount()).toBe(0);
    });
  });
});
