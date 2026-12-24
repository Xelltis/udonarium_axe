import { GridType } from '@axe/domain/tabletop/grid-type';
import { GROUND_CHUNK_SAMPLE_COUNT } from '@axe/domain/tabletop/ground/ground-chunk-data';
import { FLAT_GROUND, groundSurfaceOf } from '@axe/domain/tabletop/ground/ground-surface';
import { boardShapeOf } from '@axe/domain/tabletop/world/board-shape';
import type { TableWorldFloorPicture } from '@axe/domain/tabletop/world/floor-pictures';
import { squareGroundMesh } from '@axe/domain/tabletop/world/ground-mesh';
import { type TableWorldBoard } from '@axe/domain/tabletop/world/table-world';
import { floorPictureShape } from '@axe/infrastructure/table-3d/floor-picture-geometry';
import type { BufferGeometry } from 'three/webgpu';

/** A board of cells 50 pixels across, flat and square unless told otherwise. */
function boardOf(cols: number, rows: number, options: Partial<TableWorldBoard> = {}): TableWorldBoard {
  return {
    widthPx: cols * 50,
    depthPx: rows * 50,
    gridSize: 50,
    gridType: GridType.SQUARE,
    shape: boardShapeOf(cols, rows, 50, GridType.SQUARE),
    pictureUrl: '',
    veiled: true,
    seesUnder: false,
    ground: null,
    floorGround: null,
    floorSurface: FLAT_GROUND,
    ...options,
  };
}

function pictureAt(x: number, y: number, options: Partial<TableWorldFloorPicture> = {}): TableWorldFloorPicture {
  return { id: 'p', pictureUrl: 'map.png', x, y, widthPx: 100, depthPx: 50, rotateDeg: 0, opacity: 1, ...options };
}

/** The corners of a shape's triangles, across, up and down the board, three to a corner, one after another. */
function cornersOf(geometry: BufferGeometry): number[][] {
  const position = geometry.getAttribute('position');
  const index = geometry.getIndex();
  const count = index ? index.count : position.count;
  return Array.from({ length: count }, (_, at) => {
    const point = index ? index.getX(at) : at;
    return [position.getX(point), position.getY(point), position.getZ(point)];
  });
}

/** Where on its picture each corner of a shape's triangles stands. */
function placesOf(geometry: BufferGeometry): number[][] {
  const uv = geometry.getAttribute('uv');
  const index = geometry.getIndex();
  const count = index ? index.count : uv.count;
  return Array.from({ length: count }, (_, at) => {
    const point = index ? index.getX(at) : at;
    return [uv.getX(point), uv.getY(point)];
  });
}

describe('what a picture laid on the floor is drawn over', () => {
  describe('on a flat square board', () => {
    it('is its own outline, lying flat, with its picture laid over it from the north-west corner', () => {
      const shape = floorPictureShape(pictureAt(200, 100), boardOf(10, 10))!;

      expect(shape.boardsOwn).toBe(false);
      const corners = cornersOf(shape.geometry);
      expect(corners.every(([, height]) => height === 0)).toBe(true);
      expect(Math.min(...corners.map(([x]) => x))).toBeCloseTo(150);
      expect(Math.max(...corners.map(([x]) => x))).toBeCloseTo(250);
      expect(Math.min(...corners.map(([, , y]) => y))).toBeCloseTo(75);
      expect(Math.max(...corners.map(([, , y]) => y))).toBeCloseTo(125);
      const places = placesOf(shape.geometry);
      corners.forEach(([x, , y], at) => {
        expect(places[at][0]).toBeCloseTo((x - 150) / 100);
        expect(places[at][1]).toBeCloseTo(1 - (y - 75) / 50);
      });
    });

    it('is cut to the board where it lies past its edge, and is nothing where it lies off it', () => {
      const cut = floorPictureShape(pictureAt(0, 0), boardOf(10, 10))!;
      const corners = cornersOf(cut.geometry);

      expect(Math.min(...corners.map(([x]) => x))).toBeCloseTo(0);
      expect(Math.min(...corners.map(([, , y]) => y))).toBeCloseTo(0);
      expect(floorPictureShape(pictureAt(-200, 100), boardOf(10, 10))).toBeNull();
    });

    it('wears its picture turned as it is turned, its north side to the east a quarter turn round', () => {
      const shape = floorPictureShape(pictureAt(200, 200, { rotateDeg: 90 }), boardOf(10, 10))!;
      const corners = cornersOf(shape.geometry);
      const places = placesOf(shape.geometry);

      expect(Math.max(...corners.map(([x]) => x)) - Math.min(...corners.map(([x]) => x))).toBeCloseTo(50);
      expect(Math.max(...corners.map(([, , y]) => y)) - Math.min(...corners.map(([, , y]) => y))).toBeCloseTo(100);
      corners.forEach(([x], at) => {
        if (Math.abs(x - 225) < 1e-6) expect(places[at][1]).toBeCloseTo(1);
        if (Math.abs(x - 175) < 1e-6) expect(places[at][1]).toBeCloseTo(0);
      });
    });
  });

  describe('on a board of hexes', () => {
    const board = boardOf(8, 8, {
      gridType: GridType.HEX_VERTICAL,
      shape: boardShapeOf(8, 8, 50, GridType.HEX_VERTICAL),
    });

    it('is the cells of the board it reaches into, corner for corner as the board lies, and none past the board', () => {
      const shape = floorPictureShape(pictureAt(0, 0), board)!;
      const hexCorners = new Set(
        board.shape.hexes!.flat().map((point) => `${Math.fround(point.x)},${Math.fround(point.y)}`)
      );

      expect(shape.boardsOwn).toBe(true);
      const corners = cornersOf(shape.geometry);
      expect(corners.length).toBeGreaterThan(0);
      expect(corners.length).toBeLessThan(board.shape.hexes!.length * 12);
      for (const [x, height, y] of corners) {
        expect(height).toBe(0);
        expect(hexCorners.has(`${x},${y}`)).toBe(true);
      }
    });

    it('is nothing where the picture lies off every cell', () => {
      expect(floorPictureShape(pictureAt(-500, -500), board)).toBeNull();
    });
  });

  describe('over raised ground', () => {
    const box = { x: 0, y: 0, width: 500, height: 500 };
    const ground = squareGroundMesh(
      box,
      groundSurfaceOf([{ cx: 0, cy: 0, heights: new Int16Array(GROUND_CHUNK_SAMPLE_COUNT).fill(64), paint: null }]),
      50
    );
    const board = boardOf(10, 10, { ground });

    it('is those of the ground’s own triangles it reaches into, each corner at the height the board lies at', () => {
      const shape = floorPictureShape(pictureAt(200, 100), board)!;
      const points = new Set<string>();
      for (let at = 0; at < ground.points.length; at += 3) {
        points.add(`${ground.points[at]},${ground.points[at + 2]},${ground.points[at + 1]}`);
      }

      expect(shape.boardsOwn).toBe(true);
      const corners = cornersOf(shape.geometry);
      expect(corners.length).toBeGreaterThan(0);
      expect(corners.length).toBeLessThan(ground.triangles.length);
      for (const corner of corners) expect(points.has(corner.join(','))).toBe(true);
      expect(Math.min(...corners.map(([x]) => x))).toBeGreaterThanOrEqual(150 - 25);
      expect(Math.max(...corners.map(([x]) => x))).toBeLessThanOrEqual(250 + 25);
    });
  });
});
