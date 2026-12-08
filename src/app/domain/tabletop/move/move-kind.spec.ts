import {
  cellsByKind,
  MoveKind,
  moveKindNamed,
  parseMoveKinds,
  PLAIN_MOVE_KIND,
} from '@axe/domain/tabletop/move/move-kind';
import { MOVE_ROUNDINGS } from '@axe/domain/tabletop/move/move-rounding';

describe('move-kind', () => {
  describe('parseMoveKinds', () => {
    it('reads name:factor:cap rows, the cap left empty for none', () => {
      expect(parseMoveKinds('駆け足:3:, 歩き:1, そろり:1:3')).toEqual([
        { name: '駆け足', factor: 3, capM: null },
        { name: '歩き', factor: 1, capM: null },
        { name: 'そろり', factor: 1, capM: 3 },
      ]);
    });

    it('leaves out a row with no name, a factor of nothing, a cap it cannot read and a name given twice', () => {
      expect(parseMoveKinds(':2,速:0,遅:1:x,歩:1,歩:2')).toEqual([{ name: '歩', factor: 1, capM: null }]);
    });

    it('gives the plain kind alone where nothing can be read', () => {
      expect(parseMoveKinds('')).toEqual([PLAIN_MOVE_KIND]);
    });
  });

  it('finds a kind by name, or the first', () => {
    const kinds = parseMoveKinds('a:3,b:1');

    expect(moveKindNamed(kinds, 'b').factor).toBe(1);
    expect(moveKindNamed(kinds, 'none').name).toBe('a');
    expect(moveKindNamed([], null)).toEqual(PLAIN_MOVE_KIND);
  });

  describe('cellsByKind', () => {
    it('multiplies the movement and holds it to the cap, in whole cells', () => {
      expect(cellsByKind({ name: 'a', factor: 3, capM: null }, 10, 1)).toBe(30);
      expect(cellsByKind({ name: 'c', factor: 1, capM: 3 }, 10, 1)).toBe(3);
      expect(cellsByKind({ name: 'c', factor: 1, capM: 3 }, 2, 1)).toBe(2);
      expect(cellsByKind({ name: 'c', factor: 1, capM: 3 }, 10, 1.5)).toBe(2);
    });

    it('does not lose a cell to a fraction a binary number cannot hold', () => {
      expect(cellsByKind({ name: 'c', factor: 1, capM: 0.3 }, 10, 0.1)).toBe(3);
    });

    describe('the part cell left over, as the room rounds it', () => {
      const dash: MoveKind = { name: 'dash', factor: 1.5, capM: null };
      const byEach = (kind: MoveKind, walk: number, metresPerCell: number) =>
        MOVE_ROUNDINGS.map((rounding) => cellsByKind(kind, walk, metresPerCell, rounding));

      it('drops it where the room has not said', () => {
        expect(cellsByKind(dash, 3, 1)).toBe(4);
      });

      it('drops it, counts it whole, or counts it whole from a half, as the room says', () => {
        expect(byEach(dash, 3, 1)).toEqual([4, 5, 5]);
        expect(byEach({ name: 'a', factor: 1.1, capM: null }, 3, 1)).toEqual([3, 4, 3]);
        expect(byEach({ name: 'a', factor: 1.2, capM: null }, 3, 1)).toEqual([3, 4, 4]);
      });

      it('rounds the count a cap holds a kind to', () => {
        expect(byEach({ name: 'c', factor: 3, capM: 5 }, 10, 2)).toEqual([2, 3, 3]);
        expect(byEach({ name: 'c', factor: 3, capM: 5 }, 0.5, 2)).toEqual([1, 2, 2]);
      });

      it('gains no cell from a cap a binary number cannot hold, rounding up', () => {
        expect(byEach({ name: 'c', factor: 1, capM: 0.1 * 3 }, 10, 0.1)).toEqual([3, 3, 3]);
        expect(byEach({ name: 'c', factor: 1, capM: 0.3 }, 10, 0.1)).toEqual([3, 3, 3]);
      });

      it('gives no cell at all for no movement, whichever way it rounds', () => {
        expect(byEach(dash, 0, 1)).toEqual([0, 0, 0]);
        expect(byEach(dash, -2, 1)).toEqual([0, 0, 0]);
      });
    });
  });
});
