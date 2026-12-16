import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/grid-type';
import { type LoweredBlock, loweredPickTarget } from '@axe/domain/tabletop/pick/lowered-pick';
import type { PickPrism } from '@axe/domain/tabletop/pick/pick-geometry';
import type { PickTarget } from '@axe/domain/tabletop/pick/pick-index';

describe('loweredPickTarget()', () => {
  const grid = cellGridOf(6, 6, 50, GridType.SQUARE);
  const outline = [
    { x: 50, y: 60 },
    { x: 150, y: 60 },
    { x: 150, y: 90 },
    { x: 50, y: 90 },
  ];
  const wall: PickTarget = {
    id: 'wall',
    layer: 'terrain',
    order: 0,
    shapes: [{ kind: 'prism', outline, base: 10, top: 110 }],
  };
  const block = (fields: Partial<LoweredBlock> = {}): LoweredBlock => ({
    grid,
    cells: [7, 8],
    low: new Set([7, 8]),
    away: false,
    ...fields,
  });
  const prisms = (target: PickTarget) => target.shapes as PickPrism[];

  it('is as high as a wall drawn low, over the block it was', () => {
    expect(prisms(loweredPickTarget(wall, block()))).toEqual([{ kind: 'prism', outline, base: 10, top: 27 }]);
  });

  it('is as high in each cell as that cell is drawn, where only some of them are low', () => {
    const [low, tall] = prisms(loweredPickTarget(wall, block({ low: new Set([7]) })));

    expect([low.top, tall.top]).toEqual([27, 110]);
    expect([Math.max(...low.outline.map(({ x }) => x)), Math.min(...tall.outline.map(({ x }) => x))]).toEqual([
      100, 100,
    ]);
  });

  it('is nothing at all for an arch drawn away, and the block itself for one no prism stands for', () => {
    expect(loweredPickTarget(wall, block({ away: true })).shapes).toEqual([]);
    const board: PickTarget = {
      ...wall,
      shapes: [{ kind: 'cylinder', centerX: 0, centerY: 0, radius: 1, base: 0, top: 1 }],
    };
    expect(loweredPickTarget(board, block())).toBe(board);
  });
});
