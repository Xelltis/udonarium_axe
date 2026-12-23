import { aimedAs, sharedAnew, sharedBest, sharedEvenly, shotsAt, worthOfShots } from '@axe/domain/rules5e/shots';

describe('the shots of a spell shared out', () => {
  const told = (shares: ReadonlyMap<string, number> | null): Record<string, number> | null =>
    shares && Object.fromEntries(shares);

  it('go round those they are aimed at in the order they are named, once for each time they are', () => {
    const at = (shots: number, aimed: string[]): number[] => ['a', 'b'].map((id) => shotsAt(shots, aimed, id));
    expect(at(3, ['a', 'b'])).toEqual([2, 1]);
    expect(at(3, ['a', 'b', 'b'])).toEqual([1, 2]);
    expect(at(3, ['b'])).toEqual([0, 3]);
    expect(at(3, [])).toEqual([0, 0]);
  });

  it('are even at first, and named one by one as they go', () => {
    expect(told(sharedEvenly(5, ['a', 'b', 'c']))).toEqual({ a: 2, b: 2, c: 1 });
    expect(aimedAs(sharedEvenly(5, ['a', 'b', 'c']))).toEqual(['a', 'a', 'b', 'b', 'c']);
  });

  it('are as many as before after one is moved, out of the one with the most or to the one with the fewest', () => {
    const shares = new Map([
      ['a', 1],
      ['b', 3],
      ['c', 2],
    ]);
    expect(told(sharedAnew(shares, 'a', 1))).toEqual({ a: 2, b: 2, c: 2 });
    expect(told(sharedAnew(shares, 'b', -1))).toEqual({ a: 2, b: 2, c: 2 });
    expect(told(sharedAnew(shares, 'c', -1))).toEqual({ a: 2, b: 3, c: 1 });
  });

  it('leave nobody they are aimed at without one, and are not moved where there is nobody else', () => {
    const two = new Map([
      ['a', 2],
      ['b', 1],
    ]);
    expect(sharedAnew(two, 'b', -1)).toBeNull();
    expect(sharedAnew(two, 'a', 1)).toBeNull();
    expect(sharedAnew(new Map([['a', 3]]), 'a', -1)).toBeNull();
    expect(sharedAnew(new Map([['a', 3]]), 'a', 1)).toBeNull();
  });

  it('are shared out for the most they are worth, and among the fewest where that is the same', () => {
    const capped =
      (caps: Record<string, number>) =>
      (id: string, shots: number): number =>
        Math.min(caps[id], shots);
    expect(told(sharedBest(4, ['a', 'b', 'c'], capped({ a: 1, b: 3, c: 1 })).shares)).toEqual({ b: 3, a: 1 });
    expect(sharedBest(4, ['a', 'b', 'c'], capped({ a: 1, b: 3, c: 1 })).worth).toBeCloseTo(4);
    expect(told(sharedBest(3, ['a', 'b'], capped({ a: 9, b: 9 })).shares)).toEqual({ a: 3 });
    expect(told(sharedBest(3, ['a', 'b', 'c'], capped({ a: 1, b: 2, c: 3 })).shares)).toEqual({ c: 3 });
    expect(told(sharedBest(3, ['a'], capped({ a: 0 })).shares)).toEqual({});
  });

  it('are first at the one each is worth the most at', () => {
    const worth = (id: string, shots: number): number => (id === 'b' ? Math.min(shots, 1) * 9 : shots);
    expect([...sharedBest(3, ['a', 'b'], worth).shares]).toEqual([
      ['b', 1],
      ['a', 2],
    ]);
  });

  it('are worth what those of them that land are', () => {
    expect(worthOfShots(3, 1, (landed) => landed)).toBeCloseTo(3);
    expect(worthOfShots(2, 0.5, (landed) => landed)).toBeCloseTo(1);
    expect(worthOfShots(2, 0.5, () => 1)).toBeCloseTo(0.75);
    expect(worthOfShots(2, 0, () => 1)).toBe(0);
  });
});
