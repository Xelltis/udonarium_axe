import {
  type FloorPiece,
  floorSeenAt,
  isFloorBetween,
  isOverFloorSeen,
  storeyFloorsAmong,
  storeyStoodOn,
} from '@axe/domain/tabletop/storeys/floor-between';

/** A piece of the floor of a storey a quarter of a cell thick, over a square of the board, all in table pixels. */
function piece(storey: number, topPx: number, [minX, minY, maxX, maxY]: readonly number[]): FloorPiece {
  return { storey, topPx, footPx: topPx - 12.5, minX, minY, maxX, maxY };
}

/** Two storeys over the ground, the first open where it is not laid, between 300 and 400 across. */
const HOUSE = storeyFloorsAmong([
  piece(2, 100, [0, 0, 300, 500]),
  piece(2, 100, [400, 0, 500, 500]),
  piece(3, 200, [0, 0, 200, 500]),
]);

describe('the floors of storeys', () => {
  it('says how many storeys there are and what each is built over', () => {
    expect(HOUSE.count).toBe(3);
    expect(HOUSE.storeys.get(2)).toEqual({ minX: 0, minY: 0, maxX: 500, maxY: 500, topPx: 100 });
    expect(storeyFloorsAmong([]).count).toBe(1);
  });

  it('tells which storey a thing stands on by how high it stands within what is built', () => {
    const on = (x: number, z: number, within = 4) => storeyStoodOn(HOUSE, { x, y: 50, z }, within);

    expect([on(50, 0), on(50, 100), on(50, 200)]).toEqual([1, 2, 3]);
    // Coming up a stair in the open part it is on the storey it comes up to once it is as high as told.
    expect([on(350, 60), on(350, 60, 50), on(350, 97)]).toEqual([1, 2, 2]);
    // As high as the topmost floor, but out past where that is built.
    expect(on(450, 200)).toBe(2);
    expect(storeyStoodOn(HOUSE, { x: 900, y: 50, z: 500 }, 4)).toBe(1);
  });

  it('comes between what is over it and what is under it, and not through where it is open', () => {
    expect(isFloorBetween(HOUSE, { x: 50, y: 50, z: 25 }, { x: 60, y: 60, z: 125 })).toBe(true);
    expect(isFloorBetween(HOUSE, { x: 50, y: 50, z: 125 }, { x: 250, y: 60, z: 125 })).toBe(false);
    expect(isFloorBetween(HOUSE, { x: 350, y: 50, z: 25 }, { x: 350, y: 60, z: 125 })).toBe(false);
    // Down through the open part at a slant, the floor met on the way.
    expect(isFloorBetween(HOUSE, { x: 350, y: 50, z: 125 }, { x: 250, y: 50, z: 25 })).toBe(false);
    expect(isFloorBetween(HOUSE, { x: 250, y: 50, z: 125 }, { x: 350, y: 50, z: 25 })).toBe(true);
  });

  it('is no more of a cell than a stair leaves of it, for whoever looks through it and down on it', () => {
    const outline = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 0, y: 100 },
    ];
    const cut = storeyFloorsAmong([{ ...piece(2, 100, [0, 0, 100, 100]), outline }]);
    const [on, off] = [20, 80];
    const isBetween = (at: number) => isFloorBetween(cut, { x: at, y: at, z: 25 }, { x: at, y: at, z: 125 });
    expect([isBetween(on), isBetween(off)]).toEqual([true, false]);
    expect([on, off].map((at) => floorSeenAt(cut, at, at, 2).storey)).toEqual([2, 1]);
  });

  it('is what is seen from above, up to the storey shown, and the ground where it is open', () => {
    expect(floorSeenAt(HOUSE, 50, 50, 3)).toEqual({ storey: 3, topPx: 200 });
    expect(floorSeenAt(HOUSE, 50, 50, 2)).toEqual({ storey: 2, topPx: 100 });
    expect(floorSeenAt(HOUSE, 50, 50, 1)).toEqual({ storey: 1, topPx: 0 });
    expect(floorSeenAt(HOUSE, 350, 50, 3)).toEqual({ storey: 1, topPx: 0 });
  });

  it('keeps out of view what is under a floor shown, and what is over one that is not', () => {
    const inView = (z: number, upTo: number, x = 50) => isOverFloorSeen(HOUSE, { x, y: 50, z }, upTo);

    expect([inView(25, 1), inView(25, 2), inView(125, 2), inView(125, 1)]).toEqual([true, false, true, false]);
    expect([inView(25, 3, 350), inView(150, 1, 350)]).toEqual([true, true]);
  });
});
