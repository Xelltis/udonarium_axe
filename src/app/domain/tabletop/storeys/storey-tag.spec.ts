import {
  MOST_STOREYS,
  onGround,
  onStorey,
  storeyFloorOf,
  storeyOf,
  storeyTold,
} from '@axe/domain/tabletop/storeys/storey-tag';

describe('what a thing says of its storey', () => {
  it('is of the ground where it says nothing it can be read by', () => {
    expect(['', '1', '0', '-3', 'loft'].map((storey) => storeyOf({ storey }))).toEqual([1, 1, 1, 1, 1]);
    expect(storeyTold(1)).toBe('');
    expect(storeyTold(1, { cols: 20, rows: 15 })).toBe('');
  });

  it('is of the topmost storey there may be where it says a higher one, for no table to be built up without end', () => {
    expect(storeyOf({ storey: '100000000' })).toBe(MOST_STOREYS);
    expect(storeyOf({ storey: `${MOST_STOREYS}` })).toBe(MOST_STOREYS);
  });

  it('reads back which storey it is told, and the map a piece of a floor is of', () => {
    expect(storeyOf({ storey: storeyTold(3) })).toBe(3);
    expect(storeyFloorOf({ storey: storeyTold(3) })).toBeNull();
    const floor = storeyTold(2, { cols: 22, rows: 15 });
    expect(storeyOf({ storey: floor })).toBe(2);
    expect(storeyFloorOf({ storey: floor })).toEqual({ cols: 22, rows: 15 });
  });

  it('picks out the things of a storey, and hands the very list back where all of it is', () => {
    const [ground, bridge, wall] = [{ storey: '' }, { storey: '' }, { storey: '2' }];
    const flat = [ground, bridge];

    expect(onGround([ground, wall, bridge])).toEqual([ground, bridge]);
    expect(onStorey([ground, wall], 2)).toEqual([wall]);
    expect(onGround(flat)).toBe(flat);
  });
});
