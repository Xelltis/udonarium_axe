import { sameSyncData } from '@axe/core/sync/same-sync-data';

describe('sameSyncData', () => {
  it.each([
    [1, 1, true],
    [1, '1', true],
    ['1', 1, true],
    [0, '', false],
    [1, '01', false],
    [1, true, false],
    [NaN, NaN, true],
    [null, undefined, false],
    [{ x: 1, y: 2 }, { y: 2, x: 1 }, true],
    [{ x: 1 }, { x: 1, surface: undefined }, true],
    [{ x: 1 }, { x: 1, surface: 'a' }, false],
    [[1, { a: 1 }], [1, { a: 1 }], true],
    [[1, 2], [1], false],
    [[], {}, false],
  ])('%j against %j', (a, b, same) => {
    expect(sameSyncData(a, b)).toBe(same);
  });
});
