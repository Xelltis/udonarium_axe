import { ASK_GAP_MS, LATE_CHECK_MS, LinkSilence, PONG_TIMEOUT_MS } from '@axe/core/network/server/link-silence';

describe('LinkSilence', () => {
  const HOUR = 60 * 60_000;
  let silence: LinkSilence;

  beforeEach(() => {
    silence = new LinkSilence();
  });

  it('takes the link as gone when nothing comes back to an ask by its deadline, checked in time', () => {
    silence.asked(1_000);

    expect(silence.deadline).toBe(1_000 + PONG_TIMEOUT_MS);
    expect(silence.check(1_000 + PONG_TIMEOUT_MS, 1_000 + PONG_TIMEOUT_MS)).toBe('lost');
    expect(silence.check(1_000 + PONG_TIMEOUT_MS, 1_000 + PONG_TIMEOUT_MS + LATE_CHECK_MS)).toBe('lost');
  });

  it('finds the link answered once anything came back, with nothing left to wait for', () => {
    silence.asked(0);
    silence.heard();

    expect(silence.deadline).toBeNull();
    expect(silence.check(PONG_TIMEOUT_MS, PONG_TIMEOUT_MS)).toBe('answered');
  });

  it('waits from the oldest ask still unanswered, not the latest', () => {
    silence.asked(0);
    silence.asked(ASK_GAP_MS);

    expect(silence.deadline).toBe(PONG_TIMEOUT_MS);
  });

  it('asks once more rather than take the link as gone at a check that ran late, as on a device waking', () => {
    silence.asked(0);

    expect(silence.check(PONG_TIMEOUT_MS, PONG_TIMEOUT_MS + LATE_CHECK_MS + 1)).toBe('confirm');
    expect(silence.check(PONG_TIMEOUT_MS, PONG_TIMEOUT_MS + HOUR)).toBe('confirm');
  });

  it('judges the link by the ask that made sure of it, however late its own check runs', () => {
    silence.asked(0);
    const woke = PONG_TIMEOUT_MS + HOUR;

    expect(silence.confirm(woke)).toBe(true);
    expect(silence.deadline).toBe(woke + PONG_TIMEOUT_MS);
    expect(silence.check(woke + PONG_TIMEOUT_MS, woke + PONG_TIMEOUT_MS + HOUR)).toBe('lost');
  });

  it('keeps a link that answers the ask made to make sure of it, and goes back to checking in time after', () => {
    silence.confirm(0);
    silence.heard();
    expect(silence.check(PONG_TIMEOUT_MS, PONG_TIMEOUT_MS)).toBe('answered');

    silence.asked(PONG_TIMEOUT_MS);
    const dueAt = 2 * PONG_TIMEOUT_MS;
    expect(silence.check(dueAt, dueAt + LATE_CHECK_MS + 1)).toBe('confirm');
  });

  it('has a check set for an earlier ask set again once the wait has moved on to a later one', () => {
    silence.asked(0);
    silence.confirm(ASK_GAP_MS);

    expect(silence.check(PONG_TIMEOUT_MS, PONG_TIMEOUT_MS)).toBe('waiting');
    expect(silence.check(ASK_GAP_MS + PONG_TIMEOUT_MS, ASK_GAP_MS + PONG_TIMEOUT_MS)).toBe('lost');
  });

  it('makes sure by an ask a moment ago rather than one the server would leave unanswered', () => {
    silence.asked(0);
    silence.asked(PONG_TIMEOUT_MS - 1_000);

    expect(silence.confirm(PONG_TIMEOUT_MS)).toBe(false);
    expect(silence.deadline).toBe(2 * PONG_TIMEOUT_MS - 1_000);
    expect(silence.check(2 * PONG_TIMEOUT_MS - 1_000, 2 * PONG_TIMEOUT_MS + HOUR)).toBe('lost');
  });

  it('needs no making sure of a link that answered an ask a moment ago', () => {
    silence.asked(0);
    silence.heard();

    expect(silence.confirm(ASK_GAP_MS - 1)).toBe(false);
    expect(silence.deadline).toBeNull();
  });

  it('tells an ask less than the gap ago from one longer ago', () => {
    silence.asked(0);

    expect(silence.askedLately(ASK_GAP_MS - 1)).toBe(true);
    expect(silence.askedLately(ASK_GAP_MS)).toBe(false);
  });

  it('forgets every ask once reset', () => {
    silence.asked(0);
    silence.confirm(ASK_GAP_MS);
    silence.reset();

    expect(silence.deadline).toBeNull();
    expect(silence.askedLately(1)).toBe(false);
    silence.asked(PONG_TIMEOUT_MS);
    expect(silence.check(2 * PONG_TIMEOUT_MS, 2 * PONG_TIMEOUT_MS + HOUR)).toBe('confirm');
  });
});
