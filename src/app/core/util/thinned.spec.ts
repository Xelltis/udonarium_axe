import { thinned } from '@axe/core/util/thinned';

describe('thinned', () => {
  const list = Array.from({ length: 100 }, (_, at) => at);

  it('keeps so many of a list, spread evenly along it', () => {
    const kept = thinned(list, 10);

    expect(kept).toHaveLength(10);
    const gaps = kept.slice(1).map((value, at) => value - kept[at]);
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThanOrEqual(1);
  });

  it('is the list itself where there are no more than that, and empty where there is room for none', () => {
    expect(thinned(list, 100)).toBe(list);
    expect(thinned(list, 0)).toEqual([]);
    expect(thinned(list, -5)).toEqual([]);
  });
});
