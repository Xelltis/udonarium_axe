import {
  brokenOff,
  type BrokenRest,
  goesOnResting,
  readBrokenRest,
  restLeft,
  strained,
} from '@axe/domain/adventure/broken-rest';

const HOUR_S = 3600;

describe('a long rest that was broken off', () => {
  const after = (rested: number, over: Partial<BrokenRest> = {}): BrokenRest => ({
    began: 0,
    rested: rested * HOUR_S,
    cuts: 0,
    strained: 0,
    done: [],
    ...over,
  });
  const hoursLeft = (rest: BrokenRest | undefined, edition: '5.1' | '5.2.1') => restLeft(rest, edition) / HOUR_S;

  it('is as long as any where none was broken off', () => {
    expect([hoursLeft(undefined, '5.1'), hoursLeft(undefined, '5.2.1')]).toEqual([8, 8]);
    expect([goesOnResting(undefined, '5.1'), goesOnResting(undefined, '5.2.1')]).toEqual([false, false]);
  });

  it('goes on by the older rules as if nothing had been, till an hour of anything else has gone by', () => {
    const fought = strained(after(3), 60, true);
    expect([hoursLeft(fought, '5.1'), goesOnResting(fought, '5.1')]).toEqual([5, true]);
    const nearly = strained(fought, HOUR_S - 61, false);
    expect(hoursLeft(nearly, '5.1')).toBe(5);
    const over = strained(nearly, 1, false);
    expect([hoursLeft(over, '5.1'), goesOnResting(over, '5.1')]).toEqual([8, false]);
  });

  it('takes an hour more by the newer rules for each fight, and each whole hour of exertion', () => {
    const once = strained(after(5), 60, true);
    expect(hoursLeft(once, '5.2.1')).toBe(4);
    expect(hoursLeft(strained(once, 60, true), '5.2.1')).toBe(5);
    expect(hoursLeft(strained(once, HOUR_S - 60, false), '5.2.1')).toBe(5);
    expect(hoursLeft(strained(once, 2 * HOUR_S, false), '5.2.1')).toBe(6);
  });

  it('has nothing left once all of it was had', () => {
    expect([restLeft(after(8), '5.1'), restLeft(after(9), '5.2.1')]).toEqual([0, 0]);
  });

  it('is begun anew where that is as good as going on', () => {
    const early = strained(after(1), 60, true);
    expect([hoursLeft(early, '5.2.1'), goesOnResting(early, '5.2.1')]).toEqual([8, false]);
    expect(hoursLeft(strained(after(0.5), 60, true), '5.2.1')).toBe(8);
  });

  it('keeps what was had of it, how often it was broken off and who was done, as it is broken off again', () => {
    const first = strained(brokenOff(undefined, { began: 100, slept: 2 * HOUR_S, done: ['a'] }), 90, true);
    expect(first).toEqual({ began: 100, rested: 2 * HOUR_S, cuts: 1, strained: 90, done: ['a'] });
    const second = brokenOff(first, { began: 9 * HOUR_S, slept: 3 * HOUR_S, done: ['a', 'b'] });
    expect(second).toEqual({ began: 100, rested: 5 * HOUR_S, cuts: 1, strained: 0, done: ['a', 'b'] });
  });

  it('is read as it was written, and is none where it does not say when it began or what was had of it', () => {
    const rest = after(3, { cuts: 2, strained: 40, done: ['a'] });
    expect(readBrokenRest(JSON.parse(JSON.stringify(rest)))).toEqual(rest);
    expect(readBrokenRest({ ...rest, cuts: 1.5 })?.cuts).toBe(1);
    expect(readBrokenRest({ began: 5, rested: 6 })).toEqual({ began: 5, rested: 6, cuts: 0, strained: 0, done: [] });
    expect(readBrokenRest({ began: 5, rested: 6, cuts: -1, strained: 'x', done: [1, 'a'] })).toEqual({
      began: 5,
      rested: 6,
      cuts: 0,
      strained: 0,
      done: ['a'],
    });
    expect([undefined, 'x', { began: 5 }, { rested: 5 }, { began: -1, rested: 5 }].map(readBrokenRest)).toEqual(
      Array(5).fill(undefined)
    );
  });
});
