import { BattlefieldBoard } from '@axe/domain/tabletop/battlefield/battlefield-board';
import { keepOpen, reachedOnFoot } from '@axe/domain/tabletop/battlefield/battlefield-open';
import { roadRules } from '@axe/domain/tabletop/battlefield/battlefield-roads';
import { GridType } from '@axe/domain/tabletop/grid-type';

const GRIDS = [GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL];

/** A bare board twelve cells by seven, with a place at either end of its middle row. */
function bareBoard(gridType: GridType): { board: BattlefieldBoard; places: number[][] } {
  const board = new BattlefieldBoard(12, 7, gridType);
  return { board, places: [[board.index(0, 3)], [board.index(11, 3)]] };
}

describe('keepOpen', () => {
  it.each(GRIDS)('cuts a road through mountains that shut a side off, on grid %s', (gridType) => {
    const { board, places } = bareBoard(gridType);
    board.layRect({ x: 4, y: 0, w: 4, h: 7 }, 'peak');
    expect(reachedOnFoot(board, places[0])[places[1][0]]).toBe(0);

    keepOpen(board, places, roadRules(board, 1));

    expect(reachedOnFoot(board, places[0])[places[1][0]]).toBe(1);
    expect(board.count('road')).toBeGreaterThanOrEqual(4);
  });

  it.each(GRIDS)('bridges water that shuts a side off, and tells the bridge, on grid %s', (gridType) => {
    const { board, places } = bareBoard(gridType);
    board.layRect({ x: 5, y: 0, w: 2, h: 7 }, 'river');

    const crossings = keepOpen(board, places, roadRules(board, 1));

    expect(reachedOnFoot(board, places[0])[places[1][0]]).toBe(1);
    expect(crossings).toEqual([{ kind: 'bridge', rect: { x: 5, y: expect.any(Number), w: 2, h: 1 }, along: 'x' }]);
  });

  it('bridges its way about where nothing straight goes over the water', () => {
    const { board, places } = bareBoard(GridType.SQUARE);
    board.layRect({ x: 1, y: 0, w: 11, h: 7 }, 'river');
    board.lay(board.index(11, 6), 'plain');
    board.layRect({ x: 3, y: 1, w: 1, h: 6 }, 'rampart');
    board.layRect({ x: 6, y: 0, w: 1, h: 6 }, 'rampart');
    const far = [board.index(11, 6)];

    const crossings = keepOpen(board, [places[0], far], roadRules(board, 1));

    expect(reachedOnFoot(board, places[0])[far[0]]).toBe(1);
    expect(crossings.length).toBeGreaterThan(1);
  });

  it('lays nothing where every place is reached already', () => {
    const { board, places } = bareBoard(GridType.SQUARE);
    board.layRect({ x: 4, y: 0, w: 4, h: 3 }, 'peak');

    expect(keepOpen(board, places, roadRules(board, 1))).toEqual([]);
    expect(board.count('road')).toBe(0);
  });
});
