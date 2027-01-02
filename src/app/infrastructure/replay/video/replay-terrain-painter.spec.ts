import type { ReplayBoardPiece } from '@axe/domain/replay/replay-board-view';
import { GridType } from '@axe/domain/tabletop/grid-type';
import { paintTerrain } from '@axe/infrastructure/replay/video/replay-terrain-painter';
import { recorder } from '@axe/testing/canvas-recorder';

const GRID = 50;
const picture = { width: 600, height: 400 } as CanvasImageSource & { width: number; height: number };

function pieceAt(over: Partial<ReplayBoardPiece>): ReplayBoardPiece {
  return {
    ...{ x: 100, y: 50, rotate: 0, width: 2, height: 3, elevation: 0.25, view: 3 },
    ...{ door: null, tile: null },
    ...over,
  } as ReplayBoardPiece;
}

describe('paintTerrain()', () => {
  it('draws a piece of the floor of a storey as its part of the picture over all of the map', () => {
    const { ctx, images } = recorder();

    paintTerrain(
      ctx,
      pieceAt({ floorOf: { cols: 12, rows: 8 } }),
      picture,
      null,
      ...([-GRID, -75, 2 * GRID, 3 * GRID] as const),
      GRID,
      GridType.SQUARE,
      1
    );

    // The middle of the piece is what is drawn from, so the map begins as far back as the piece lies in it.
    expect(images).toHaveLength(1);
    expect(images[0]).toMatchObject({ x: -150, y: -125, width: 600, height: 400 });
  });

  it('draws a piece of a floor within what it is cut to beside a stair', () => {
    const { ctx } = recorder();
    const corners: number[][] = [];
    Object.assign(ctx, {
      moveTo: (x: number, y: number) => corners.push([x, y]),
      lineTo: (x: number, y: number) => corners.push([x, y]),
    });
    const cut = [
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      { x: 0, y: 3 },
    ];

    const box = [-GRID, -75, 2 * GRID, 3 * GRID] as const;
    paintTerrain(
      ctx,
      pieceAt({ floorOf: { cols: 12, rows: 8, cut } }),
      picture,
      null,
      ...box,
      GRID,
      GridType.HEX_VERTICAL,
      1
    );

    expect(corners).toEqual([
      [-50, -75],
      [50, -75],
      [-50, 75],
    ]);
  });
});
