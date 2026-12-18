import {
  BattleGround,
  cellsOfArea,
  coverBetween,
  feetBetween,
  footprintOf,
  GROUND,
  hasLine,
  hasRoom,
  openGround,
  reachOf,
  wayTo,
} from '@axe/domain/rules5e/battle-ground';

/** A board drawn in letters: `#` a wall, `%` bars, `+` a shut door, `~` rough, `o` a drop, `.` nothing. */
function drawn(...rows: string[]): BattleGround {
  const ground = openGround(rows[0].length, rows.length);
  const kinds: Record<string, number> = {
    '#': GROUND.solid | GROUND.opaque,
    '%': GROUND.solid | GROUND.barred,
    '+': GROUND.door | GROUND.opaque,
    '~': GROUND.rough,
    o: GROUND.gap,
    '.': 0,
  };
  rows.forEach((row, y) => [...row].forEach((one, x) => (ground.cells[y * row.length + x] = kinds[one])));
  return ground;
}

const one = (at: number): { at: number; span: number } => ({ at, span: 1 });

describe('the ground of a fight', () => {
  it('counts five feet a cell, across a corner as along a side, from the nearest edges', () => {
    const { grid } = openGround(10, 10);
    expect(feetBetween(grid, one(0), one(11))).toBe(5);
    expect(feetBetween(grid, one(0), one(33))).toBe(15);
    expect(feetBetween(grid, { at: 0, span: 2 }, one(2))).toBe(5);
    expect(feetBetween(grid, { at: 0, span: 2 }, one(11))).toBe(0);
  });

  it('gives a big creature as many cells as it is across', () => {
    const { grid } = openGround(10, 10);
    expect(footprintOf(grid, { at: 11, span: 2 })).toEqual([11, 12, 21, 22]);
  });

  it('lets nobody stand in a wall, over a drop or past the edge', () => {
    const ground = drawn('..#.', '..o.', '....');
    expect(hasRoom(ground, one(2))).toBe(false);
    expect(hasRoom(ground, one(6))).toBe(false);
    expect(hasRoom(ground, one(6), true)).toBe(true);
    expect(hasRoom(ground, { at: 3, span: 2 })).toBe(false);
    expect(hasRoom(ground, { at: 0, span: 2 })).toBe(true);
  });

  it('walks five feet a cell and ten into rough ground, unless it flies', () => {
    const ground = drawn('.~.', '###');
    expect(reachOf(ground, one(0), 30).feet[2]).toBe(15);
    expect(reachOf(ground, { ...one(0), flies: true }, 30).feet[2]).toBe(10);
  });

  it('does not cut the corner of a wall', () => {
    const ground = drawn('.#', '..');
    const reach = reachOf(ground, one(0), 30);
    expect(wayTo(reach, 3)).toEqual([0, 2, 3]);
  });

  it('keeps a big creature out of a way too narrow for it', () => {
    const ground = drawn('..#..', '.....', '..#..', '..#..');
    const reach = reachOf(ground, { at: 0, span: 2 }, 100);
    expect(reach.feet[3]).toBe(Infinity);
    expect(reachOf(ground, one(0), 100).feet[3]).toBeLessThan(Infinity);
  });

  it('passes a shut door only with a hand to open it', () => {
    const ground = drawn('.+.', '###');
    expect(reachOf(ground, one(0), 30).feet[2]).toBe(Infinity);
    expect(reachOf(ground, { ...one(0), opens: true }, 30).feet[2]).toBe(10);
    expect(hasLine(ground, one(0), one(2))).toBe(false);
  });

  it('passes by somebody it may not stop on, and not by somebody in its way', () => {
    const ground = drawn('...', '###');
    const through = reachOf(ground, one(0), 30, { taken: new Set([1]) });
    expect(through.feet[2]).toBe(10);
    expect(through.stops(1)).toBe(false);
    expect(through.stops(2)).toBe(true);
    expect(reachOf(ground, one(0), 30, { shut: new Set([1]) }).feet[2]).toBe(Infinity);
  });

  it('goes round what it dreads where there is another way, and counts only the feet walked', () => {
    const ground = openGround(3, 3);
    const dread = (_: number, to: number): number => (to === 4 ? 50 : 0);
    const reach = reachOf(ground, one(3), 60, { dread });
    expect(wayTo(reach, 5)).not.toContain(4);
    expect(reach.feet[5]).toBe(10);
    expect(reach.dread[5]).toBe(0);
  });

  it('sees past a corner but not through a wall', () => {
    const ground = drawn('..#..', '..#..', '.....');
    expect(hasLine(ground, one(0), one(4))).toBe(false);
    expect(hasLine(ground, one(10), one(14))).toBe(true);
  });

  it('counts cover by how much of somebody a corner hides, and bars as much as any', () => {
    const open = drawn('.....');
    expect(coverBetween(open, one(0), one(4))).toBe(0);
    expect(coverBetween(drawn('..%..', '#####'), one(0), one(4))).toBe(5);
    const corner = drawn('.....', '..#..', '.....');
    expect(coverBetween(corner, one(5), one(14))).toBeGreaterThan(0);
  });

  it('spreads a sphere round a cell, and a wall stops it', () => {
    const ground = drawn('.....', '.....', '.....', '#####', '.....');
    const cells = cellsOfArea(ground, { shape: 'sphere', size: 10, range: 60 }, one(0), 7);
    expect(cells).toContain(7);
    expect(cells).toContain(5);
    expect(cells.every((cell) => cell < 15)).toBe(true);
  });

  it('opens a cone out from a creature toward a cell, as wide as it is long', () => {
    const ground = openGround(9, 9);
    const cells = cellsOfArea(ground, { shape: 'cone', size: 15 }, one(4 * 9), 4 * 9 + 8);
    expect(cells).not.toContain(4 * 9);
    expect(cells).toContain(4 * 9 + 3);
    expect(cells).toContain(3 * 9 + 3);
    expect(cells).toContain(5 * 9 + 3);
    expect(cells).not.toContain(3 * 9 + 1);
    expect(cells).not.toContain(4 * 9 + 4);
  });

  it('draws a line as wide as it is said to be', () => {
    const ground = openGround(9, 9);
    expect(cellsOfArea(ground, { shape: 'line', size: 30, width: 5 }, one(36), 44).sort((a, b) => a - b)).toEqual([
      37, 38, 39, 40, 41, 42,
    ]);
  });

  it('goes out from a creature on every side of it, itself left out', () => {
    const ground = openGround(9, 9);
    const cells = cellsOfArea(ground, { shape: 'emanation', size: 5 }, { at: 30, span: 2 }, 30);
    expect(cells).toHaveLength(12);
    expect(cells).not.toContain(30);
  });

  it('puts a cube that starts from a creature beside it, the way it is turned', () => {
    const ground = openGround(9, 9);
    const cells = cellsOfArea(ground, { shape: 'cube', size: 15 }, one(36), 44);
    expect(cells).toHaveLength(9);
    expect(cells).toContain(37);
    expect(cells).toContain(28);
  });
});
