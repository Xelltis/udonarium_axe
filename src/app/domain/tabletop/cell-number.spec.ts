import { cellIndexOfNumber, cellLabelOf, cellNumberOf } from '@axe/domain/tabletop/cell-number';
import { describe, expect, it } from 'vitest';

describe('cell numbers as the grid writes them', () => {
  it('numbers a column or a row from one where it is kept from nought', () => {
    expect(cellNumberOf(0)).toBe(1);
    expect(cellNumberOf(4)).toBe(5);
  });

  it('reads the number the grid writes back to the column it is kept as', () => {
    expect(cellIndexOfNumber('5', 999)).toBe(4);
    expect(cellIndexOfNumber(2, 999)).toBe(1);
    expect(cellIndexOfNumber(' 1 ', 999)).toBe(0);
  });

  it('keeps what is read between the first cell and the most', () => {
    expect(cellIndexOfNumber('0', 999)).toBe(0);
    expect(cellIndexOfNumber('-3', 999)).toBe(0);
    expect(cellIndexOfNumber('5000', 999)).toBe(999);
    expect(cellIndexOfNumber('1000', 999)).toBe(999);
  });

  it('reads nothing, or what is not a number, as the first cell', () => {
    expect(cellIndexOfNumber('', 999)).toBe(0);
    expect(cellIndexOfNumber('abc', 999)).toBe(0);
    expect(cellIndexOfNumber(undefined, 999)).toBe(0);
  });

  it('writes a cell the way the grid writes it on the table', () => {
    expect(cellLabelOf(4, 1)).toBe('5-2');
    expect(cellLabelOf(0, 0)).toBe('1-1');
  });

  it('comes back to the same cell going there and back', () => {
    for (const index of [0, 3, 17, 999]) expect(cellIndexOfNumber(cellNumberOf(index), 999)).toBe(index);
  });
});
