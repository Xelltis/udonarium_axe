import { GridType } from '@axe/domain/tabletop/game-table';
import { computeHexMaskGeometry } from '@axe/domain/tabletop/hex-mask-geometry';
import { boardShapeOf, isOnBoardShape, nearestPointOnBoardShape } from '@axe/domain/tabletop/world/board-shape';

describe('the shape of a board', () => {
  it('stretches the picture of a square board over the whole board', () => {
    expect(boardShapeOf(20, 15, 50, GridType.SQUARE)).toEqual({
      box: { x: 0, y: 0, width: 1000, height: 750 },
      hexes: null,
    });
  });

  it('stretches the picture of a hex board past its cells, and cuts it to them', () => {
    const geo = computeHexMaskGeometry(4, 3, 50, GridType.HEX_HORIZONTAL)!;
    const shape = boardShapeOf(4, 3, 50, GridType.HEX_HORIZONTAL);

    expect(shape.box).toEqual({ x: -geo.offsetX, y: -geo.offsetY, width: geo.pixelW, height: geo.pixelH });
    expect(shape.hexes).toHaveLength(12);
    expect(shape.hexes![0]).toHaveLength(6);
    const xs = shape.hexes!.flat().map((corner) => corner.x);
    expect(Math.min(...xs)).toBeCloseTo(shape.box.x - 1, 0);
  });

  it('keeps a point on a square board to its box, as far as the cells the table counts run', () => {
    const shape = boardShapeOf(20, 15, 50, GridType.SQUARE);

    expect(isOnBoardShape(shape, { x: 1000, y: 750 })).toBe(true);
    expect(isOnBoardShape(shape, { x: 1000.5, y: 10 })).toBe(false);
    expect(nearestPointOnBoardShape(shape, { x: -30, y: 900 })).toEqual({ x: 0, y: 750 });
    expect(nearestPointOnBoardShape(shape, { x: 300, y: 200 })).toEqual({ x: 300, y: 200 });
  });

  it('keeps a point on a board of hexes to the cells it is cut to, short of as many squares as the table counts', () => {
    for (const gridType of [GridType.HEX_HORIZONTAL, GridType.HEX_VERTICAL]) {
      const shape = boardShapeOf(10, 10, 50, gridType);
      const middles = shape.hexes!.map((hex) => ({
        x: hex.reduce((sum, corner) => sum + corner.x, 0) / 6,
        y: hex.reduce((sum, corner) => sum + corner.y, 0) / 6,
      }));

      expect(
        middles.every((middle) => isOnBoardShape(shape, middle)),
        String(gridType)
      ).toBe(true);
      expect(isOnBoardShape(shape, { x: 490, y: 490 }), String(gridType)).toBe(false);
      const kept = nearestPointOnBoardShape(shape, { x: 490, y: 490 });
      expect(middles, String(gridType)).toContainEqual(kept);
      expect(nearestPointOnBoardShape(shape, middles[7]), String(gridType)).toEqual(middles[7]);
    }
    const pointy = boardShapeOf(10, 10, 50, GridType.HEX_HORIZONTAL);
    expect(isOnBoardShape(pointy, { x: -10, y: 0 })).toBe(true);
    expect(isOnBoardShape(pointy, { x: -10, y: 43.3 })).toBe(false);
  });
});
