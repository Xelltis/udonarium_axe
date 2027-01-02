import type { TableRay } from '@axe/domain/tabletop/camera/table-camera';
import { groundPointAlong, levelPointAlong } from '@axe/domain/tabletop/ground/ground-along';
import { FLAT_GROUND, type GroundSurface } from '@axe/domain/tabletop/ground/ground-surface';

const CELL = 50;

/** A ridge across the board two cells high from 4 to 6 cells down it, and a hollow one cell deep beyond it. */
const RIDGE: GroundSurface = {
  ...FLAT_GROUND,
  isFlat: false,
  extent: { i0: 0, j0: 0, i1: 40, j1: 40 },
  sampleAt: (_, j) => (j >= 8 && j <= 12 ? 2 : j >= 16 && j <= 24 ? -1 : 0),
  heightAt: (_, y) => (y >= 4 && y <= 6 ? 2 : y >= 8 && y <= 12 ? -1 : 0),
};

/** A look from over the near edge of the board, down it, as steep as a cell down for so many cells along. */
function look(fromY: number, height: number, cellsAlong: number): TableRay {
  const length = Math.hypot(cellsAlong, 1);
  return {
    origin: { x: 5 * CELL, y: fromY * CELL, z: height * CELL },
    direction: { x: 0, y: cellsAlong / length, z: -1 / length },
    from: 0,
  };
}

function cellsOf(point: { x: number; y: number } | null) {
  return point && [point.x / CELL, Math.round((point.y / CELL) * 10) / 10];
}

describe('groundPointAlong()', () => {
  it('meets the bare board where the floor is', () => {
    expect(cellsOf(groundPointAlong(look(0, 3, 1), FLAT_GROUND, CELL))).toEqual([5, 3]);
  });

  it('meets the near side and the top of a rise, and not the board behind it', () => {
    expect(cellsOf(groundPointAlong(look(0, 5, 1), RIDGE, CELL))).toEqual([5, 4]);
    expect(cellsOf(groundPointAlong(look(0, 4.5, 2), RIDGE, CELL))).toEqual([5, 5]);
    expect(cellsOf(levelPointAlong(look(0, 4.5, 2), 0))).toEqual([5, 9]);
  });

  it('goes on into a hollow under the board', () => {
    expect(cellsOf(groundPointAlong(look(7, 2, 1), RIDGE, CELL))).toEqual([5, 10]);
  });

  it('meets nothing over the horizon or behind the eye', () => {
    const up = { ...look(0, 3, 1), direction: { x: 0, y: 0.7, z: 0.7 } };
    expect(groundPointAlong(up, RIDGE, CELL)).toBeNull();
    expect(groundPointAlong({ ...up, direction: { x: 0, y: 1, z: 0 } }, RIDGE, CELL)).toBeNull();
  });
});
