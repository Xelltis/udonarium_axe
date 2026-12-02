import {
  asMoveRounding,
  DEFAULT_MOVE_ROUNDING,
  MOVE_ROUNDINGS,
  roundMoveCells,
} from '@axe/domain/tabletop/move/move-rounding';

describe('what becomes of the part cell a move leaves over', () => {
  /** Each way of rounding applied to one count, in the order the room offers them. */
  const rounded = (cells: number) => MOVE_ROUNDINGS.map((rounding) => roundMoveCells(cells, rounding));

  it('reads back the three answers a room may give, and nothing else', () => {
    expect(asMoveRounding('down')).toBe('down');
    expect(asMoveRounding('up')).toBe('up');
    expect(asMoveRounding('nearest')).toBe('nearest');
    expect(asMoveRounding('')).toBeNull();
    expect(asMoveRounding('Down')).toBeNull();
    expect(asMoveRounding('banker')).toBeNull();
    expect(asMoveRounding('四捨五入')).toBeNull();
    expect(asMoveRounding(1)).toBeNull();
    expect(asMoveRounding(null)).toBeNull();
    expect(asMoveRounding(undefined)).toBeNull();
  });

  it('starts a room where it has always been: the part cell is lost', () => {
    expect(DEFAULT_MOVE_ROUNDING).toBe('down');
    expect(MOVE_ROUNDINGS).toEqual(['down', 'up', 'nearest']);
  });

  it('leaves a whole count as it is, whichever way it rounds', () => {
    expect(rounded(3)).toEqual([3, 3, 3]);
    expect(rounded(1)).toEqual([1, 1, 1]);
  });

  it('loses a half cell rounding down, and counts it whole rounding up or to the nearest', () => {
    expect(rounded(2.5)).toEqual([2, 3, 3]);
  });

  it('counts a part cell short of a half whole only rounding up', () => {
    expect(rounded(2.4)).toEqual([2, 3, 2]);
    expect(rounded(2.01)).toEqual([2, 3, 2]);
  });

  it('counts a part cell past a half whole rounding up or to the nearest', () => {
    expect(rounded(2.6)).toEqual([2, 3, 3]);
    expect(rounded(2.99)).toEqual([2, 3, 3]);
  });

  it('reads a count a hair under a whole cell as that cell, rather than one short', () => {
    expect(rounded(2.9999999999)).toEqual([3, 3, 3]);
    expect(0.3 / 0.1).toBeLessThan(3);
    expect(rounded(0.3 / 0.1)).toEqual([3, 3, 3]);
  });

  it('reads a count a hair over a whole cell as that cell, rather than one more', () => {
    expect(rounded(3.0000000001)).toEqual([3, 3, 3]);
    expect((0.1 * 3) / 0.1).toBeGreaterThan(3);
    expect(rounded((0.1 * 3) / 0.1)).toEqual([3, 3, 3]);
  });

  it('reads a count a hair under a half cell as the half it is, rounding to the nearest', () => {
    expect(roundMoveCells(2.4999999999, 'nearest')).toBe(3);
    expect(0.35 / 0.1).toBeLessThan(3.5);
    expect(roundMoveCells(0.35 / 0.1, 'nearest')).toBe(4);
  });

  it('gives no cell at all for no movement, nor for a hair of one', () => {
    expect(rounded(0)).toEqual([0, 0, 0]);
    expect(rounded(1e-12)).toEqual([0, 0, 0]);
  });

  it('rounds up a part cell short of a whole one as one cell, and to the nearest only from a half', () => {
    expect(rounded(0.4)).toEqual([0, 1, 0]);
    expect(rounded(0.5)).toEqual([0, 1, 1]);
  });

  it('never gives fewer than no cells, however short the movement falls', () => {
    for (const cells of [-0.4, -0.5, -1.5, -3]) {
      for (const rounding of MOVE_ROUNDINGS) {
        expect(Object.is(roundMoveCells(cells, rounding), 0), `${rounding} ${cells}`).toBe(true);
      }
    }
  });
});
