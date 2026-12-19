import { MAX_CARRY_HEIGHT, readCarryHeight, writeCarryHeight } from '@axe/domain/tabletop/move/carry-height';
import { describe, expect, it } from 'vitest';

describe('the height a forced carry sets a piece down at', () => {
  it('reads nothing stored, as ground and switches made before had, as on top of what stands there', () => {
    expect(readCarryHeight('')).toBeNull();
    expect(readCarryHeight('  ')).toBeNull();
    expect(readCarryHeight(undefined)).toBeNull();
    expect(readCarryHeight(null)).toBeNull();
  });

  it('reads anything but a number as on top of what stands there, never as the floor', () => {
    expect(readCarryHeight('abc')).toBeNull();
    expect(readCarryHeight({})).toBeNull();
    expect(readCarryHeight(Number.NaN)).toBeNull();
  });

  it('reads a number of cells, nought among them, kept within the most either way', () => {
    expect(readCarryHeight('0')).toBe(0);
    expect(readCarryHeight(3)).toBe(3);
    expect(readCarryHeight('-2')).toBe(-2);
    expect(readCarryHeight('1.256')).toBe(1.26);
    expect(readCarryHeight(500)).toBe(MAX_CARRY_HEIGHT);
    expect(readCarryHeight(-500)).toBe(-MAX_CARRY_HEIGHT);
  });

  it('writes on top of what stands there as nothing, and a height as its number', () => {
    expect(writeCarryHeight(null)).toBe('');
    expect(writeCarryHeight(0)).toBe('0');
    expect(writeCarryHeight(2.5)).toBe('2.5');
    expect(readCarryHeight(writeCarryHeight(0))).toBe(0);
    expect(readCarryHeight(writeCarryHeight(null))).toBeNull();
  });
});
