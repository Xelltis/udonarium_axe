import { MAX_SWITCH_CELL, readSwitchCell } from '@axe/domain/tabletop/board-switch/switch-read';

describe('reading what a switch stored', () => {
  it('reads a cell as a whole number from nought to the farthest a switch names, else nought', () => {
    expect(readSwitchCell(3)).toBe(3);
    expect(readSwitchCell(' 7 ')).toBe(7);
    expect(readSwitchCell(2.6)).toBe(3);
    expect(readSwitchCell(-4)).toBe(0);
    expect(readSwitchCell(MAX_SWITCH_CELL + 1)).toBe(MAX_SWITCH_CELL);
    expect(readSwitchCell('')).toBe(0);
    expect(readSwitchCell('east')).toBe(0);
    expect(readSwitchCell(Infinity)).toBe(0);
    expect(readSwitchCell(null)).toBe(0);
  });
});
