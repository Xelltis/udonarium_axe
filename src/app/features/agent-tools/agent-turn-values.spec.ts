import { turnSortValuesFor } from '@axe/features/agent-tools/agent-turn-values';

describe('turnSortValuesFor', () => {
  it('hands the values the pieces hold round again in the order given, where they already tell them apart', () => {
    expect(turnSortValuesFor([8, 12, 10], [], true)).toEqual([12, 10, 8]);
    expect(turnSortValuesFor([3, 1, 2], [], false)).toEqual([1, 2, 3]);
  });

  it('keeps those values only where each stays ahead of every piece left out', () => {
    expect(turnSortValuesFor([8, 12], [5], true)).toEqual([12, 8]);
    expect(turnSortValuesFor([8, 12], [10], true)).toEqual([12, 11]);
    expect(turnSortValuesFor([4, 1], [6], false)).toEqual([1, 4]);
    expect(turnSortValuesFor([4, 1], [3], false)).toEqual([1, 2]);
  });

  it('numbers the pieces anew where values tie, are missing or are text, from the count down or from 1 up', () => {
    expect(turnSortValuesFor([10, 10, 10], [], true)).toEqual([3, 2, 1]);
    expect(turnSortValuesFor([10, 10, 10], [], false)).toEqual([1, 2, 3]);
    expect(turnSortValuesFor([null, '速い', 5], [], true)).toEqual([3, 2, 1]);
  });

  it('counts on past the numbers of the pieces left out, passing over those holding text or nothing', () => {
    expect(turnSortValuesFor([1, 1], [7.5, '遅い', null], true)).toEqual([9, 8]);
    expect(turnSortValuesFor([9, 9], [2.5, null], false)).toEqual([1, 2]);
    expect(turnSortValuesFor([1, 1], ['遅い', null], true)).toEqual([2, 1]);
  });
});
