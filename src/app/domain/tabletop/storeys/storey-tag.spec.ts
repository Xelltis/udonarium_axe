import {
  cutAsTold,
  floorCutOf,
  isOnCut,
  MOST_STOREYS,
  onGround,
  onStorey,
  storeyFloorOf,
  storeyOf,
  storeyStairOf,
  storeyStepTold,
  storeyTold,
} from '@axe/domain/tabletop/storeys/storey-tag';

const SQUARE = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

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

  it('reads back what a piece of a floor is cut to, and nothing of a cut that is none', () => {
    const cut = [
      { x: 0, y: 0.2887 },
      { x: 1, y: 0 },
      { x: 0.5, y: 0.9 },
    ];
    const storey = storeyTold(2, { cols: 22, rows: 15, cut });
    expect(storeyFloorOf({ storey })).toEqual({ cols: 22, rows: 15, cut });
    expect(floorCutOf({ storey })).toEqual(cut);
    expect(cutAsTold([{ x: 0.123456, y: -2 }])).toEqual([{ x: 0.1235, y: -2 }]);

    const others = ['', '2', '2 floor 22x15', '2 floor 22x15 cut 0,0 1,1', '2 floor 22x15 cut 0,0 1,1 x', undefined];
    expect(others.map((one) => floorCutOf({ storey: one as string }))).toEqual(others.map(() => null));
  });

  it('is on a piece of a floor within the sides of it and along them, for none to fall between two pieces', () => {
    const cut = floorCutOf({ storey: storeyTold(2, { cols: 9, rows: 9, cut: SQUARE }) })!;
    expect([isOnCut(cut, 0.5, 0.5), isOnCut(cut, 1, 0.5), isOnCut(cut, 1.001, 0.5)]).toEqual([true, true, false]);
  });

  it('tells which stair a step is of, over the ground alone', () => {
    const storey = storeyStepTold(3, 'a stair');
    expect([storeyOf({ storey }), storeyStairOf({ storey }), storeyFloorOf({ storey })]).toEqual([3, 'a stair', null]);
    expect([storeyStepTold(1, 'a stair'), storeyStairOf({ storey: '3' })]).toEqual(['', null]);
  });

  it('picks out the things of a storey, and hands the very list back where all of it is', () => {
    const [ground, bridge, wall] = [{ storey: '' }, { storey: '' }, { storey: '2' }];
    const flat = [ground, bridge];

    expect(onGround([ground, wall, bridge])).toEqual([ground, bridge]);
    expect(onStorey([ground, wall], 2)).toEqual([wall]);
    expect(onGround(flat)).toBe(flat);
  });
});
