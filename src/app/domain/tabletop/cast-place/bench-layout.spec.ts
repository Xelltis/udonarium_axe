import { type BenchedPiece, benchLayout, deepenedBench } from '@axe/domain/tabletop/cast-place/bench-layout';
import { whiteBoardFrame } from '@axe/domain/tabletop/white-board-frame';

const CELL = 50;

function at(id: string, col: number, row: number, size = 1): BenchedPiece {
  return { id, size, x: col * CELL, y: row * CELL };
}

function cells(pieces: readonly BenchedPiece[], width: number): Record<string, [number, number]> {
  const { spots } = benchLayout(pieces, width, CELL);
  return Object.fromEntries(spots.map(({ id, x, y }) => [id, [x / CELL, y / CELL]]));
}

describe('benchLayout()', () => {
  it('stands the pieces from the top left, a row at a time', () => {
    expect(cells([at('a', 0, 0), at('b', 3, 0), at('c', 5, 0), at('d', 1, 1)], 3)).toEqual({
      a: [0, 0],
      b: [1, 0],
      c: [2, 0],
      d: [0, 1],
    });
  });

  it('closes the gap a piece left and takes one in where it was put down', () => {
    expect(cells([at('a', 0, 0), at('c', 2, 0)], 4)).toEqual({ a: [0, 0], c: [1, 0] });
    expect(cells([at('a', 0, 0), at('b', 1, 0), { id: 'new', size: 1, x: 0.4 * CELL, y: 8 }], 4)).toEqual({
      a: [0, 0],
      new: [1, 0],
      b: [2, 0],
    });
  });

  it('gives a large piece as many cells as it is across, and fills the room left beside it', () => {
    expect(cells([at('giant', 0, 0, 2), at('a', 2, 0), at('b', 3, 0), at('c', 0, 2)], 3)).toEqual({
      giant: [0, 0],
      a: [2, 0],
      b: [2, 1],
      c: [0, 2],
    });
  });

  it('stands a piece smaller than a cell in the middle of one', () => {
    expect(cells([at('fairy', 0, 0, 0.5)], 4)).toEqual({ fairy: [0.25, 0.25] });
  });

  it('says how many rows are filled, a piece wider than the bench taking rows of its own', () => {
    expect(benchLayout([], 4, CELL).rows).toBe(0);
    expect(benchLayout([at('a', 0, 0), at('b', 1, 0), at('c', 2, 0)], 2, CELL).rows).toBe(2);
    expect(benchLayout([at('dragon', 0, 0, 4), at('a', 0, 4)], 2, CELL).rows).toBe(5);
  });

  it('leaves every piece where it is, laid out again where it was put', () => {
    const sizes = [1, 3, 1, 2, 1, 1, 2, 0.5, 1, 3, 1, 1];
    for (const width of [3, 4, 5, 7]) {
      const pieces = sizes.map((size, index) => at(`p${index}`, index % width, Math.floor(index / width), size));
      const first = benchLayout(pieces, width, CELL).spots;
      const settled = pieces.map((piece) => ({ ...piece, ...first.find((spot) => spot.id === piece.id)! }));

      expect(byId(benchLayout(settled, width, CELL).spots)).toEqual(byId(first));
    }
  });

  it('stands nobody on a table whose cells have no size', () => {
    expect(benchLayout([at('a', 0, 0)], 4, 0).spots).toEqual([]);
  });
});

describe('deepenedBench()', () => {
  it('keeps the first row where it lies however the bench is turned', () => {
    for (const rotate of [0, 30, 90, 180, 250]) {
      const bench = { width: 6, height: 1, pitch: 0, rotate, posZ: 0, location: { x: 100, y: 900 } };
      const { height, x, y } = deepenedBench(bench, 3, CELL);
      const before = whiteBoardFrame(bench, CELL);
      const after = whiteBoardFrame({ ...bench, height, location: { x, y } }, CELL);

      expect(after.origin.x).toBeCloseTo(before.origin.x);
      expect(after.origin.y).toBeCloseTo(before.origin.y);
      expect(after.v.x).toBeCloseTo(before.v.x);
      expect(after.v.y).toBeCloseTo(before.v.y);
    }
  });
});

function byId(spots: readonly { readonly id: string }[]): unknown[] {
  return [...spots].sort((a, b) => (a.id < b.id ? -1 : 1));
}
