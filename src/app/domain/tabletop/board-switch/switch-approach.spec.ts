import {
  answersApproach,
  answersHand,
  answersWords,
  approachMomentsOf,
  goesOffAt,
  gridCellsHolding,
} from '@axe/domain/tabletop/board-switch/switch-approach';
import { cellGridOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GameTable, GridType } from '@axe/domain/tabletop/game-table';
import { moveGridOf } from '@axe/domain/tabletop/move/move-grid';

describe('a switch a piece comes near', () => {
  it('goes off as a walk ends on what it hangs over, as it is stepped onto from off it, and as a walk ends beside it', () => {
    expect(approachMomentsOf(null, 0, true)).toEqual(['stop', 'enter']);
    expect(approachMomentsOf(1, 0, false)).toEqual(['enter']);
    expect(approachMomentsOf(0, 0, false)).toEqual([]);
    expect(approachMomentsOf(0, 0, true)).toEqual(['stop']);
    expect(approachMomentsOf(null, 1, true)).toEqual(['adjacent']);
    expect(approachMomentsOf(0, 1, true)).toEqual(['adjacent']);
    expect(approachMomentsOf(null, 1, false)).toEqual([]);
    expect(approachMomentsOf(1, null, true)).toEqual([]);
  });

  it('goes off at a moment it names, and listens for a piece only where it names one besides a press', () => {
    expect(goesOffAt(['press', 'stop'], ['stop', 'enter'])).toBe(true);
    expect(goesOffAt(['press', 'adjacent'], ['stop', 'enter'])).toBe(false);
    expect(answersApproach(['press'])).toBe(false);
    expect(answersApproach(['press', 'enter'])).toBe(true);
  });

  it('answers neither a piece nor a hand where it does nothing but listen for what is said', () => {
    expect(answersApproach(['heard'])).toBe(false);
    expect(answersHand(['heard'])).toBe(false);
    expect(answersHand(['press', 'heard'])).toBe(true);
    expect(answersHand(['stop'])).toBe(true);
    expect(answersWords(['stop', 'heard'])).toBe(true);
    expect(answersWords(['press'])).toBe(false);
  });

  it('lies on the cells of the table it covers, or on every square holding one of them', () => {
    const cells = cellGridOf(6, 6, 50, GridType.SQUARE);
    const covered = [cellIndexOf(cells, 1, 1), cellIndexOf(cells, 2, 1)];
    expect([...gridCellsHolding(cells, covered)]).toEqual(covered);

    const table = new GameTable();
    table.width = 6;
    table.height = 6;
    table.gridSize = 50;
    table.squareSpan = 2;
    const squares = moveGridOf(table);
    expect([...gridCellsHolding(squares, [...covered, cellIndexOf(cells, 5, 5)])]).toEqual([
      cellIndexOf(squares, 0, 0),
      cellIndexOf(squares, 1, 0),
      cellIndexOf(squares, 2, 2),
    ]);
  });
});
