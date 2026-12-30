import { wallBehindPx, type WallThere } from '@axe/domain/tabletop/world/wall-hung';

/** A wall on the cells west of 100 on a table of cells of 50, drawn so thick from its middle, or to the edge of its cell. */
const wallToTheWest =
  (halfPx: number | null) =>
  ({ x, y }: { x: number; y: number }): WallThere | null =>
    x < 100 ? { middle: { x: Math.floor(x / 50) * 50 + 25, y: Math.floor(y / 50) * 50 + 25 }, halfPx } : null;

describe('wallBehindPx', () => {
  it('tells how far behind a thing the edge of the cell of a wall drawn whole is', () => {
    expect(wallBehindPx({ x: 105, y: 75 }, 0, 50, wallToTheWest(null))).toBeCloseTo(5, 1);
    expect(wallBehindPx({ x: 125, y: 75 }, 0, 50, wallToTheWest(null))).toBeCloseTo(25, 1);
  });

  it('tells how far the face of a wall drawn thinner than its cell is, back from the edge of it', () => {
    expect(wallBehindPx({ x: 105, y: 75 }, 0, 50, wallToTheWest(10))).toBeCloseTo(20);
    expect(wallBehindPx({ x: 125, y: 75 }, 0, 50, wallToTheWest(10))).toBeCloseTo(40);
  });

  it('takes a wall run into just at its edge for the one behind the edge, not for the cell before it', () => {
    const edged = ({ x, y }: { x: number; y: number }) =>
      x <= 100 ? { middle: { x: Math.floor(x / 50) * 50 + 25, y: Math.floor(y / 50) * 50 + 25 }, halfPx: 10 } : null;

    expect(wallBehindPx({ x: 105, y: 75 }, 0, 50, edged)).toBeCloseTo(20);
    expect(wallBehindPx({ x: 125, y: 75 }, 0, 50, edged)).toBeCloseTo(40);
  });

  it('finds none beside a thing or before it, none past the next cell, and none for a thing standing in one', () => {
    for (const facing of [90, 180, 270]) {
      expect(wallBehindPx({ x: 125, y: 75 }, facing, 50, wallToTheWest(null)), `${facing}`).toBeNull();
    }
    expect(wallBehindPx({ x: 175, y: 75 }, 0, 50, wallToTheWest(null))).toBeNull();
    expect(wallBehindPx({ x: 90, y: 75 }, 0, 50, wallToTheWest(null))).toBeNull();
  });
});
