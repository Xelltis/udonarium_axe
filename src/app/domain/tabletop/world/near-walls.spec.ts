import { cellCenterOf, cellGridOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/grid-type';
import { cellsHungOn, nearWallsOf, standsInFront, towardEyeOf } from '@axe/domain/tabletop/world/near-walls';

describe('nearWallsOf()', () => {
  /** A board drawn as rows of cells: `#` wall, `+` a gap in it, `o` a post, anything else open ground. */
  function board(rows: readonly string[], type: GridType = GridType.SQUARE) {
    const grid = cellGridOf(rows[0].length, rows.length, 50, type);
    const cells = (mark: string) =>
      new Set(
        rows.flatMap((row, y) => [...row].flatMap((cell, x) => (cell === mark ? [cellIndexOf(grid, x, y)] : [])))
      );
    const low = (standing: [number, number][], rotateDeg: number) =>
      [
        ...nearWallsOf(
          grid,
          cells('#'),
          cells('+'),
          cells('o'),
          standing.map(([x, y]) => cellIndexOf(grid, x, y)),
          towardEyeOf(rotateDeg)
        ),
      ]
        .sort((a, b) => a - b)
        .map((index) => `${index % grid.cols},${Math.floor(index / grid.cols)}`);
    return { grid, low };
  }
  const ROOMS = ['#######', '#..#..#', '#..+..#', '#######'];

  it('lowers the two near sides of the room a piece stands in, seen cornerwise, and no wall of the next', () => {
    expect(board(ROOMS).low([[1, 1]], 45)).toEqual(['3,1', '3,2', '1,3', '2,3', '3,3']);
  });

  it('lowers the side nearest the eye alone, seen squarely, and the other sides once the board is turned', () => {
    const { low } = board(ROOMS);

    expect(low([[1, 1]], 0)).toEqual(['1,3', '2,3']);
    expect(low([[1, 1]], 180)).toEqual(['1,0', '2,0']);
    expect(low([[1, 1]], 90)).toEqual(['3,1', '3,2']);
  });

  it('lowers the walls of both rooms for a piece standing in the door between them', () => {
    expect(board(ROOMS).low([[3, 2]], 45)).toEqual([
      '3,1',
      '6,1',
      '3,2',
      '6,2',
      '1,3',
      '2,3',
      '3,3',
      '4,3',
      '5,3',
      '6,3',
    ]);
  });

  it('leaves the posts of a hall standing but for one right in front of a piece, a few cells off at the most', () => {
    const hall = board([
      '#########',
      ...Array<string>(3).fill('#.......#'),
      '#...o...#',
      ...Array<string>(3).fill('#.......#'),
    ]);
    const posts = (standing: [number, number][], rotateDeg: number) =>
      hall.low(standing, rotateDeg).filter((cell) => cell === '4,4');

    expect(posts([[4, 2]], 0)).toEqual(['4,4']);
    expect(posts([[4, 2]], 45)).toEqual([]);
    expect(posts([[3, 3]], 45)).toEqual(['4,4']);
    expect(posts([[4, 5]], 0)).toEqual([]);
    expect(posts([[5, 3]], 0)).toEqual([]);
    expect(posts([[1, 1]], 45)).toEqual([]);
  });

  it('follows no ground that is not shown, out through a wall that is not told of yet', () => {
    const grid = cellGridOf(8, 5, 50, GridType.SQUARE);
    const at = (x: number, y: number) => cellIndexOf(grid, x, y);
    const walls = new Set([at(1, 2), at(2, 2), at(3, 2), at(6, 0), at(6, 1), at(6, 2)]);
    const none = new Set<number>();
    const room = new Set([at(1, 1), at(2, 1), at(3, 1)]);
    const lowTowards = (rotateDeg: number, isShown?: (index: number) => boolean) =>
      nearWallsOf(grid, walls, none, none, [at(2, 1)], towardEyeOf(rotateDeg), isShown);

    expect(lowTowards(90).has(at(6, 1))).toBe(true);
    expect(lowTowards(90, (index) => room.has(index)).size).toBe(0);
    expect(lowTowards(0, (index) => room.has(index))).toEqual(new Set([at(1, 2), at(2, 2), at(3, 2)]));
  });

  it('lowers none where nobody stands', () => {
    expect(board(ROOMS).low([], 45)).toEqual([]);
  });

  it('lowers the near walls of a room of hexes, whichever way the hexes stand', () => {
    for (const type of [GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL]) {
      const lowered = board(['#####', '#...#', '#...#', '#...#', '#####'], type).low([[2, 2]], 0);

      expect(lowered).toEqual(expect.arrayContaining(['1,4', '2,4', '3,4']));
      expect(lowered.some((cell) => cell.endsWith(',0'))).toBe(false);
    }
  });
});

describe('cellsHungOn()', () => {
  it('takes in the cell a thing lies over and the one it is pushed up against, and no other', () => {
    const grid = cellGridOf(10, 10, 50, GridType.SQUARE);

    expect(cellsHungOn(grid, { x: 225, y: 225 })).toEqual([44]);
    expect(cellsHungOn(grid, { x: 245, y: 225 }).sort()).toEqual([44, 45]);
    expect(cellsHungOn(grid, { x: 225, y: 205 }).sort()).toEqual([34, 44]);
  });

  it('does so on hexes', () => {
    const grid = cellGridOf(10, 10, 50, GridType.HEX_VERTICAL);
    const middle = cellCenterOf(grid, 44);
    const beside = cellCenterOf(grid, 45);

    expect(cellsHungOn(grid, middle)).toEqual([44]);
    expect(
      cellsHungOn(grid, { x: middle.x + (beside.x - middle.x) * 0.4, y: middle.y + (beside.y - middle.y) * 0.4 })
    ).toContain(45);
  });
});

describe('standsInFront()', () => {
  const grid = cellGridOf(9, 9, 50, GridType.SQUARE);
  const piece = [cellIndexOf(grid, 4, 2)];
  const inFront = (x: number, y: number, reach: number, rotateDeg = 0) =>
    standsInFront(grid, { x: x * 50 + 25, y: y * 50 + 25 }, reach, piece, towardEyeOf(rotateDeg));

  it('tells a thing a few cells towards the eye from a piece, and no thing behind it or further off', () => {
    expect([inFront(4, 3, 0.5), inFront(4, 5, 0.5)]).toEqual([true, true]);
    expect([inFront(4, 6, 0.5), inFront(4, 1, 0.5), inFront(4, 2, 0.5)]).toEqual([false, false, false]);
    expect([inFront(5, 3, 0.5, 45), inFront(4, 5, 0.5, 90)]).toEqual([true, false]);
  });

  it('tells a thing beside the way towards the eye by how far it reaches to either side', () => {
    expect([inFront(5, 3, 0.5), inFront(5, 3, 1)]).toEqual([false, true]);
    expect([inFront(4.5, 3, 0), inFront(4.6, 3, 0.25), inFront(4.6, 3, 0.5)]).toEqual([true, false, true]);
  });
});

describe('towardEyeOf()', () => {
  it('points down the screen however the board is turned, alike for boards turned a little apart', () => {
    const rounded = (deg: number) => {
      const { x, y } = towardEyeOf(deg);
      return [x, y].map((value) => Math.round(value * 100) / 100 + 0);
    };

    expect(rounded(0)).toEqual([0, 1]);
    expect(rounded(45)).toEqual([0.71, 0.71]);
    expect(rounded(90)).toEqual([1, 0]);
    expect(rounded(48)).toEqual(rounded(45));
  });
});
