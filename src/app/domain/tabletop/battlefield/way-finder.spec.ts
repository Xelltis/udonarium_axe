import { BattlefieldBoard } from '@axe/domain/tabletop/battlefield/battlefield-board';
import { findWay, type WayRules } from '@axe/domain/tabletop/battlefield/way-finder';
import { GridType } from '@axe/domain/tabletop/grid-type';

const board = new BattlefieldBoard(8, 6, GridType.SQUARE);
const at = (x: number, y: number) => board.index(x, y);
const only = (goal: number) => (index: number) => index === goal;

function rules(shut: readonly number[] = [], spanned: readonly number[] = []): WayRules {
  return {
    costOf: (index) => (shut.includes(index) || spanned.includes(index) ? Infinity : 1),
    turnCost: 0.5,
    spanCostOf: (index) => (spanned.includes(index) ? 3 : Infinity),
  };
}

describe('findWay', () => {
  it('goes straight, with no turn it need not make', () => {
    const way = findWay(board, [at(1, 2)], only(at(6, 2)), rules());

    expect(way?.steps).toEqual([at(1, 2), at(2, 2), at(3, 2), at(4, 2), at(5, 2), at(6, 2)]);
    expect(way?.spans).toEqual([]);
  });

  it('starts from whichever of its starts is nearest', () => {
    const way = findWay(board, [at(0, 0), at(5, 5)], only(at(7, 5)), rules());

    expect(way?.steps[0]).toBe(at(5, 5));
  });

  it('goes round what it may not go over', () => {
    const wall = [0, 1, 2, 3, 4].map((y) => at(3, y));
    const way = findWay(board, [at(1, 1)], only(at(5, 1)), rules(wall));

    expect(way?.steps).toContain(at(3, 5));
  });

  it('is carried straight over what it may be, where going round costs more', () => {
    const water = [0, 1, 2, 3, 4, 5].flatMap((y) => [at(3, y), at(4, y)]);
    const way = findWay(board, [at(1, 1)], only(at(6, 1)), rules([], water));

    expect(way?.steps).toEqual([at(1, 1), at(2, 1), at(5, 1), at(6, 1)]);
    expect(way?.spans).toEqual([[at(3, 1), at(4, 1)]]);
  });

  it('is none where nothing leads there', () => {
    const wall = [0, 1, 2, 3, 4, 5].map((y) => at(3, y));

    expect(findWay(board, [at(1, 1)], only(at(5, 1)), rules(wall))).toBeNull();
  });
});
