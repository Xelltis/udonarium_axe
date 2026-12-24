import {
  asleepAt,
  type Camper,
  hoursTranced,
  readWatches,
  SLEEPS_THROUGH,
  watchAt,
  watchesOf,
} from '@axe/domain/adventure/watches';

const HOUR_S = 3600;

describe('the watches of a night', () => {
  const sleeper = (mark: string, serves = true): Camper => ({ mark, repose: 'sleeps', serves });
  const elf: Camper = { mark: 'elf', repose: 'trances', serves: true };
  const golem: Camper = { mark: 'golem', repose: 'wakes', serves: false };
  const four = ['a', 'b', 'c', 'd'].map((mark) => sleeper(mark));

  it('has each of four who sleep stand one of the four', () => {
    expect(watchesOf(four)).toEqual([['a'], ['b'], ['c'], ['d']]);
  });

  it('has nobody stand two, which would cost them the rest, and leaves none told off once each has somebody', () => {
    expect(watchesOf(four.slice(0, 2))).toEqual([['a'], ['b'], [], []]);
    expect(watchesOf([...four, sleeper('e')])).toEqual([['a'], ['b'], ['c'], ['d']]);
  });

  it('has whoever chose one stand that, and the others what is left', () => {
    expect(watchesOf(four, { a: 3, b: 3 })).toEqual([['c'], ['d'], [], ['a', 'b']]);
    expect(watchesOf(four, { a: SLEEPS_THROUGH })).toEqual([['b'], ['c'], ['d'], []]);
  });

  it('tells nobody off who came with the party, but for what they choose', () => {
    expect(watchesOf([sleeper('a'), sleeper('wolf', false)])).toEqual([['a'], [], [], []]);
    expect(watchesOf([sleeper('a'), sleeper('wolf', false)], { wolf: 2 })).toEqual([['a'], [], ['wolf'], []]);
  });

  it('has an elf up from the fifth hour, and one who needs no sleep all night', () => {
    expect(watchesOf([sleeper('a'), sleeper('b'), elf])).toEqual([['a'], ['b'], ['elf'], ['elf']]);
    expect(watchesOf([sleeper('a'), golem])).toEqual([['golem'], ['golem'], ['golem'], ['golem']]);
    expect(watchesOf([golem], { golem: 1 })[1]).toEqual(['golem']);
  });

  it('tells which of them the time falls into', () => {
    expect([0, 1.99, 2, 5, 7.9, 9].map((hours) => watchAt(hours * HOUR_S))).toEqual([0, 0, 1, 2, 3, 3]);
  });

  it('has all asleep but those on watch, those in a trance and those who need no sleep', () => {
    const campers = [...four.slice(0, 3), elf, golem];
    expect(asleepAt(campers, HOUR_S, { a: 0, b: 1, c: 2 })).toEqual(['b', 'c']);
    expect(asleepAt(campers, 3 * HOUR_S, { a: 0, b: 1, c: 2 })).toEqual(['a', 'c']);
    expect(asleepAt([sleeper('a')], 5 * HOUR_S)).toEqual(['a']);
  });

  it('has an elf who stands watch early be so much later done with its trance', () => {
    expect(hoursTranced('elf', 4 * HOUR_S)).toBe(4);
    expect(hoursTranced('elf', 4 * HOUR_S, { elf: 1 })).toBe(2);
    expect(hoursTranced('elf', 6 * HOUR_S, { elf: 0 })).toBe(4);
    expect(hoursTranced('elf', HOUR_S, { elf: 1 })).toBe(1);
    expect(hoursTranced('elf', 8 * HOUR_S, { elf: 3 })).toBe(8);
    expect(hoursTranced('elf', 6 * HOUR_S, { elf: 2 })).toBe(6);
    expect(hoursTranced('elf', 4 * HOUR_S, { elf: SLEEPS_THROUGH })).toBe(4);
  });

  it('reads the watches chosen, and none that is no watch', () => {
    expect(readWatches({ a: 0, b: 3, c: SLEEPS_THROUGH, d: 4, e: -2, f: 1.5, g: '1' })).toEqual({ a: 0, b: 3, c: -1 });
    expect(readWatches(undefined)).toEqual({});
  });
});
