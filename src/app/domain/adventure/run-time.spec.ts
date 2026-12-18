import {
  DAY_S,
  dayOf,
  FRESH_RUN_TIME,
  HOUR_S,
  longRestWait,
  readRunTime,
  restBarOf,
  RUN_DAWN_S,
  timeOn,
  walkSeconds,
  writeRunTime,
} from '@axe/domain/adventure/run-time';
import { describe, expect, it } from 'vitest';

describe('the time of an adventure', () => {
  it('reads one that was never kept, or cannot be read, as one just begun at eight on the first morning', () => {
    for (const raw of ['', undefined, null, '{', '[]', '{"now":"8"}', '{"now":-1}', 0]) {
      expect(readRunTime(raw)).toEqual(FRESH_RUN_TIME);
    }
    expect(dayOf(FRESH_RUN_TIME.now)).toEqual({ day: 1, minutes: 8 * 60, time: '8:00' });
  });

  it('reads back what it writes, midnight before the first day being a time like any other', () => {
    const time = { now: 0, longBegan: 0, longEnded: RUN_DAWN_S, wakes: { 戦士: HOUR_S } };
    expect(readRunTime(writeRunTime(time))).toEqual(time);
    expect(readRunTime(JSON.stringify({ now: 10, longEnded: 'x', wakes: { a: 5, b: 'no', c: -3 } }))).toEqual({
      now: 10,
      wakes: { a: 5 },
    });
  });

  it('tells the day and the minutes past its midnight', () => {
    expect(dayOf(DAY_S + 14 * HOUR_S + 5 * 60 + 59)).toEqual({ day: 2, minutes: 14 * 60 + 5, time: '14:05' });
  });

  it('has a walk take a minute for 300 feet, and for 200 for those who go quietly', () => {
    expect([walkSeconds(300, false), walkSeconds(200, true), walkSeconds(0, false), walkSeconds(-5, true)]).toEqual([
      60, 60, 0, 0,
    ]);
  });

  it('has the next long rest wait sixteen hours after the last was finished by the later rules, a day after it was begun by the earlier', () => {
    const fresh = { now: RUN_DAWN_S, wakes: {} };
    expect([longRestWait(fresh, '5.2.1'), longRestWait(fresh, '5.1')]).toEqual([0, 0]);
    const rested = { now: 20 * HOUR_S, longBegan: 10 * HOUR_S, longEnded: 19 * HOUR_S, wakes: {} };
    expect(longRestWait(rested, '5.2.1')).toBe(15 * HOUR_S);
    expect(longRestWait(rested, '5.1')).toBe(14 * HOUR_S);
    expect(longRestWait({ ...rested, now: 40 * HOUR_S }, '5.2.1')).toBe(0);
  });

  it('has no rest while a fight is on, nor while a foe is in sight', () => {
    expect(restBarOf({ fighting: true, foesInSight: true })).toBe('fight');
    expect(restBarOf({ fighting: false, foesInSight: true })).toBe('foesInSight');
    expect(restBarOf({ fighting: false, foesInSight: false })).toBeNull();
  });

  it('goes on, those who come round by then waking, and never back', () => {
    const time = { now: HOUR_S, wakes: { a: 2 * HOUR_S, b: 4 * HOUR_S } };
    expect(timeOn(time, 2 * HOUR_S)).toEqual({ time: { now: 3 * HOUR_S, wakes: { b: 4 * HOUR_S } }, woken: ['a'] });
    expect(timeOn(time, -HOUR_S)).toEqual({ time, woken: [] });
  });
});
