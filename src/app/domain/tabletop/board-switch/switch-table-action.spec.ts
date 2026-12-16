import {
  areaLineAtOnce,
  areaReaches,
  movedCellOf,
  switchTurnStep,
  wholeTurn,
} from '@axe/domain/tabletop/board-switch/switch-table-action';
import { cellGridOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/grid-type';

const square = cellGridOf(10, 10, 50, GridType.SQUARE);

describe('what a switch does to the table and the pieces on it', () => {
  it('turns what each piece would say of itself on the pieces it is said at, all at once', () => {
    expect(areaLineAtOnce(':HP-2d6')).toBe('t:HP-2d6 t:範囲');
    expect(areaLineAtOnce('落石だ :HP-2d6 &毒+3')).toBe('落石だ t:HP-2d6 t&毒+3 t:範囲');
    expect(areaLineAtOnce(':HP-1:MP-2')).toBe('t:HP-1 t:MP-2 t:範囲');
    expect(areaLineAtOnce('s:HP-1')).toBe('st:HP-1 t:範囲');
    expect(areaLineAtOnce('t:HP-1')).toBe('t:HP-1 t:範囲');
    expect(areaLineAtOnce('2d6')).toBe('2d6 t:範囲');
  });

  it('reaches anybody, the presser’s side, the rest, the master’s pieces or the players’', () => {
    const friend = { isNpc: false, side: 'pc' };
    const foe = { isNpc: true, side: 'npc' };
    const loner = { isNpc: false, side: null };

    expect([friend, foe, loner].map((piece) => areaReaches('all', piece, 'pc'))).toEqual([true, true, true]);
    expect([friend, foe, loner].map((piece) => areaReaches('allies', piece, 'pc'))).toEqual([true, false, false]);
    expect([friend, foe, loner].map((piece) => areaReaches('others', piece, 'pc'))).toEqual([false, true, true]);
    expect([friend, foe, loner].map((piece) => areaReaches('npc', piece, 'pc'))).toEqual([false, true, false]);
    expect([friend, foe, loner].map((piece) => areaReaches('pc', piece, 'pc'))).toEqual([true, false, true]);
    expect(areaReaches('allies', loner, null)).toBe(false);
    expect(areaReaches('others', friend, null)).toBe(true);
  });

  it('moves a thing to the cell named, or so many across and down, and leaves it where it is', () => {
    const from = cellIndexOf(square, 3, 3);
    const move = { place: 'by' as const, col: 0, row: 0, dx: 2, dy: -1 };

    expect(movedCellOf(square, from, move)).toBe(cellIndexOf(square, 5, 2));
    expect(movedCellOf(square, from, { ...move, place: 'to', col: 8, row: 9 })).toBe(cellIndexOf(square, 8, 9));
    expect(movedCellOf(square, -1, { ...move, place: 'to', col: 8, row: 9 })).toBe(cellIndexOf(square, 8, 9));
    expect(movedCellOf(square, from, { ...move, place: 'keep' })).toBe(from);
    expect(movedCellOf(square, from, { ...move, dx: 7 })).toBe(-1);
    expect(movedCellOf(square, from, { ...move, place: 'to', col: 10, row: 0 })).toBe(-1);
    expect(movedCellOf(square, -1, move)).toBe(-1);
    expect(movedCellOf(square, -1, { ...move, place: 'keep' })).toBe(-1);
  });

  it('turns a quarter a step on squares and a sixth on hexes, brought round within a whole turn', () => {
    expect(switchTurnStep(square)).toBe(90);
    expect(switchTurnStep(cellGridOf(10, 10, 50, GridType.HEX_VERTICAL))).toBe(60);
    expect(wholeTurn(-90)).toBe(270);
    expect(wholeTurn(450)).toBe(90);
  });
});
