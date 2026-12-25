import { BattlefieldBoard } from '@axe/domain/tabletop/battlefield/battlefield-board';
import { mountainLookOf, mountainsOf } from '@axe/domain/tabletop/battlefield/battlefield-mountains';
import { GridType } from '@axe/domain/tabletop/grid-type';
import type { MapRect } from '@axe/domain/tabletop/map-blocks';

/** A board with peaks on every cell of the rectangles given. */
function boardOf(gridType: GridType, ...peaks: MapRect[]): BattlefieldBoard {
  const board = new BattlefieldBoard(16, 12, gridType);
  for (const rect of peaks) board.layRect(rect, 'peak');
  return board;
}

function peaksOf(board: BattlefieldBoard): number[] {
  return Array.from({ length: board.cells }, (_, index) => index).filter((index) => board.at(index) === 'peak');
}

function sorted(cells: readonly number[]): number[] {
  return [...cells].sort((left, right) => left - right);
}

describe('where mountains stand on the peaks', () => {
  it('is on every cell of them once and on no other', () => {
    const board = boardOf(GridType.SQUARE, { x: 1, y: 1, w: 9, h: 7 }, { x: 12, y: 3, w: 1, h: 5 });

    for (const seed of [1, 2, 3]) {
      const covered = mountainsOf(board, seed).flatMap((rect) => board.cellsOf(rect));
      expect(sorted(covered), `seed ${seed}`).toEqual(peaksOf(board));
    }
  });

  it('is as few wide ones as there is room for, and ridges where it is narrow', () => {
    const wide = mountainsOf(boardOf(GridType.SQUARE, { x: 2, y: 2, w: 4, h: 4 }), 5);
    const narrow = mountainsOf(boardOf(GridType.SQUARE, { x: 2, y: 2, w: 6, h: 1 }), 5);

    expect(wide).toEqual([{ x: 2, y: 2, w: 4, h: 4 }]);
    expect(narrow.length).toBeLessThan(6);
    expect(narrow.some(({ w }) => w === 2)).toBe(true);
  });

  it('is drawn from the seed, the same for the same one', () => {
    const board = boardOf(GridType.SQUARE, { x: 0, y: 0, w: 14, h: 11 });

    expect(mountainsOf(board, 7)).toEqual(mountainsOf(board, 7));
    expect(mountainsOf(board, 7)).not.toEqual(mountainsOf(board, 8));
  });

  it.each([GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL])(
    'is on a cell and the six round it on hex board %i, and on single cells beside',
    (gridType) => {
      const board = boardOf(gridType, { x: 2, y: 2, w: 8, h: 6 });
      const mountains = mountainsOf(board, 3);
      const covered = mountains.flatMap(({ x, y, w }) => {
        const middle = w > 1 ? board.index(x + 1, y + 1) : board.index(x, y);
        return w > 1 ? [middle, ...board.aroundOf(middle)] : [middle];
      });

      expect(new Set(mountains.map(({ w, h }) => `${w}x${h}`))).toEqual(new Set(['3x3', '1x1']));
      expect(sorted(covered)).toEqual(sorted(board.cellsOf({ x: 2, y: 2, w: 8, h: 6 })));
    }
  );
});

describe('how a mountain is drawn', () => {
  it.each([
    [4, 4, 'mount_great'],
    [4, 3, 'mount_high'],
    [3, 3, 'mount_high'],
    [2, 3, 'mount_low'],
    [2, 2, 'mount_low'],
    [2, 1, 'mount_crag'],
    [1, 1, 'mount_crag'],
  ] as const)('is on %i by %i cells as the widest model made on no more, %s', (w, h, model) => {
    expect(mountainLookOf({ x: 3, y: 2, w, h }, 1, 16)).toMatchObject({ model });
  });

  it('is turned by quarters and near as steep as it was made, not every one alike', () => {
    const looks = Array.from({ length: 40 }, (_, at) => mountainLookOf({ x: at % 8, y: at >> 3, w: 1, h: 1 }, 1, 16));

    expect(new Set(looks.map(({ turn }) => turn))).toEqual(new Set([0, 90, 180, 270]));
    expect(new Set(looks.map(({ steep }) => steep)).size).toBeGreaterThan(8);
    for (const { steep } of looks) {
      expect(steep).toBeGreaterThan(0.8);
      expect(steep).toBeLessThan(1.2);
    }
  });
});
