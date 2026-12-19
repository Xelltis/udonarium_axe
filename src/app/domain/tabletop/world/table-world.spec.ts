import { GameTable, GridType } from '@axe/domain/tabletop/game-table';
import { FLAT_GROUND, type GroundSurface } from '@axe/domain/tabletop/ground/ground-surface';
import { computeHexMaskGeometry } from '@axe/domain/tabletop/hex-mask-geometry';
import { Terrain } from '@axe/domain/tabletop/terrain';
import {
  boardShapeOf,
  EMPTY_TABLE_WORLD,
  isOnBoardShape,
  nearestPointOnBoardShape,
  sameTableWorld,
  type TableWorld,
  tableWorldOf,
} from '@axe/domain/tabletop/world/table-world';

describe('the table world', () => {
  function table(gridType = GridType.SQUARE): GameTable {
    const made = new GameTable();
    made.width = 20;
    made.height = 15;
    made.gridSize = 60;
    made.gridType = gridType;
    made.imageIdentifier = 'board-picture';
    return made;
  }

  it('lays the board out as wide and deep as its cells run, with its picture and a veil over it', () => {
    const board = tableWorldOf(table(GridType.HEX_VERTICAL), (identifier) => `blob:${identifier}`).board!;

    expect(board).toMatchObject({
      widthPx: 1200,
      depthPx: 900,
      gridSize: 60,
      gridType: GridType.HEX_VERTICAL,
      pictureUrl: 'blob:board-picture',
      veiled: true,
      seesUnder: false,
    });
  });

  it('lays the board over the ground, and what is laid on the floor over the ground as it is stood on, over the ice', () => {
    const ice: GroundSurface = {
      isFlat: false,
      sampleAt: () => 0.5,
      paintAt: () => null,
      heightAt: () => 0.5,
      extent: { i0: 0, j0: 0, i1: 1000, j1: 1000 },
    };

    const frozen = tableWorldOf(
      table(),
      () => '',
      [],
      () => null,
      FLAT_GROUND,
      ice
    ).board!;
    expect(frozen.ground).toBeNull();
    expect(Math.min(...heightsOf(frozen.floorGround!.points))).toBeCloseTo(30);

    const open = tableWorldOf(
      table(),
      () => '',
      [],
      () => null,
      ice
    ).board!;
    expect(open.floorGround).toBe(open.ground);
    expect(tableWorldOf(table()).board!.floorGround).toBeNull();
  });

  describe('the mesh of the board over the ground', () => {
    function hill(): GroundSurface {
      return {
        isFlat: false,
        sampleAt: () => 1,
        paintAt: () => null,
        heightAt: (x) => x / 10,
        extent: { i0: 0, j0: 0, i1: 1000, j1: 1000 },
      };
    }

    function groundOf(over: GameTable, surface: GroundSurface) {
      return tableWorldOf(
        over,
        () => '',
        [],
        () => null,
        surface
      ).board!.ground!;
    }

    it('is the same mesh for the same board over the same ground, so the canvas builds it once', () => {
      const ground = hill();

      expect(groundOf(table(), ground)).toBe(groundOf(table(), ground));
      expect(groundOf(table(GridType.HEX_VERTICAL), ground)).toBe(groundOf(table(GridType.HEX_VERTICAL), ground));
    });

    it('is laid afresh over ground read again', () => {
      expect(groundOf(table(), hill())).not.toBe(groundOf(table(), hill()));
    });

    it('is laid afresh for a board of another size or grid over the same ground', () => {
      const ground = hill();
      const wider = table();
      wider.width = 30;
      const square = groundOf(table(), ground);

      const widened = groundOf(wider, ground);
      const hexed = groundOf(table(GridType.HEX_VERTICAL), ground);

      expect(widened).not.toBe(square);
      expect(Math.max(...xsOf(widened.points))).toBe(1800);
      expect(hexed).not.toBe(square);
      expect(groundOf(table(), ground).points).toEqual(square.points);
    });
  });

  it('cuts the clear parts of the board out only where the table asks to show what is under its floor', () => {
    const holed = table();
    holed.seesUnderFloor = true;

    expect(tableWorldOf(holed).board!.seesUnder).toBe(true);
    expect(tableWorldOf(table()).board!.seesUnder).toBe(false);
  });

  it('gives a board no picture where its picture cannot be read', () => {
    expect(tableWorldOf(table()).board!.pictureUrl).toBe('');
  });

  it('draws nothing for no table', () => {
    expect(tableWorldOf(null)).toBe(EMPTY_TABLE_WORLD);
    expect(EMPTY_TABLE_WORLD.board).toBeNull();
  });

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

  describe('the faces of the blocks and of the table', () => {
    const made: Terrain[] = [];
    afterEach(() => made.splice(0).forEach((terrain) => terrain.destroy()));

    function block(wallPicture: string, topPicture = ''): Terrain {
      const terrain = Terrain.create('block', 2, 1, 3, wallPicture, topPicture);
      terrain.location = { name: 'table', x: 100, y: 50 };
      made.push(terrain);
      return terrain;
    }

    const picture = (identifier: string) => (identifier ? `blob:${identifier}` : '');

    it('stands the sides of a block from its foot to its top, wearing its pictures', () => {
      const world = tableWorldOf(table(), picture, [block('stone', 'grass')]);
      const sides = world.walls.filter((wall) => !wall.id.startsWith('table:'));

      expect(sides).toHaveLength(4);
      expect(sides.every((wall) => wall.basePx === 0 && wall.topPx === 180 && wall.pictureUrl === 'blob:stone')).toBe(
        true
      );
      expect(world.caps.find((cap) => cap.facing === 'up')).toMatchObject({ zPx: 180, pictureUrl: 'blob:grass' });
    });

    it('makes a block with no picture on any face glass', () => {
      const world = tableWorldOf(table(), picture, [block('')]);
      expect(world.walls.filter((wall) => !wall.id.startsWith('table:')).every((wall) => wall.glass)).toBe(true);
    });

    it('stands a wall of the table only where it has a picture, as the page does', () => {
      const walled = table();
      walled.wallHeight = 4;
      walled.showNorthWall = true;
      walled.showEastWall = true;
      walled.northWallImageIdentifier = 'brick';
      walled.eastWallImageIdentifier = '';

      const tableWalls = tableWorldOf(walled, picture).walls.filter((wall) => wall.id.startsWith('table:'));

      expect(tableWalls.map((wall) => wall.id)).toEqual(['table:north']);
      expect(tableWalls[0]).toMatchObject({ topPx: 240, pictureUrl: 'blob:brick' });
    });
  });

  describe('whether two scenes draw the same', () => {
    const wall = { id: 'w:1' } as unknown as TableWorld['walls'][number];
    const sprite = {
      id: 'a#picture',
      owner: 'a',
      centre: { x: 1, y: 2, z: 0 },
    } as unknown as TableWorld['sprites'][number];
    const scene: TableWorld = { ...EMPTY_TABLE_WORLD, walls: [wall], sprites: [sprite] };

    it('takes a scene built again with the same faces and pieces of the same values for the same', () => {
      expect(
        sameTableWorld(scene, { ...scene, walls: [wall], sprites: [{ ...sprite, centre: { x: 1, y: 2, z: 0 } }] })
      ).toBe(true);
    });

    it('tells apart a piece moved, and faces built afresh, though they read the same', () => {
      expect(sameTableWorld(scene, { ...scene, sprites: [{ ...sprite, centre: { x: 1, y: 3, z: 0 } }] })).toBe(false);
      expect(sameTableWorld(scene, { ...scene, walls: [{ ...wall }] })).toBe(false);
    });

    it('weighs the pieces one at a time, telling apart one more or fewer, or one of many moved', () => {
      const other = { ...sprite, id: 'b#picture', owner: 'b' };
      const many: TableWorld = { ...scene, sprites: [sprite, other] };

      expect(sameTableWorld(scene, many)).toBe(false);
      expect(sameTableWorld(many, scene)).toBe(false);
      expect(sameTableWorld(many, { ...many, sprites: [sprite, { ...other, centre: { x: 9, y: 2, z: 0 } }] })).toBe(
        false
      );
      expect(sameTableWorld(many, { ...many, sprites: [sprite, { ...other }] })).toBe(true);
    });

    it('tells apart a picture laid on the floor moved, turned or put under another, and not one built again the same', () => {
      const picture = { id: 'p', pictureUrl: 'blob:p', x: 1, y: 2, widthPx: 3, depthPx: 4, rotateDeg: 0, opacity: 1 };
      const other = { ...picture, id: 'q' };
      const laid: TableWorld = { ...scene, floorPictures: [picture, other] };

      expect(sameTableWorld(laid, { ...laid, floorPictures: [{ ...picture }, { ...other }] })).toBe(true);
      expect(sameTableWorld(laid, scene)).toBe(false);
      expect(sameTableWorld(laid, { ...laid, floorPictures: [{ ...picture, x: 5 }, other] })).toBe(false);
      expect(sameTableWorld(laid, { ...laid, floorPictures: [{ ...picture, rotateDeg: 15 }, other] })).toBe(false);
      expect(sameTableWorld(laid, { ...laid, floorPictures: [other, picture] })).toBe(false);
    });
  });
});

/** The heights of the points of a mesh, every third figure from the third. */
function heightsOf(points: Float32Array): number[] {
  return [...points].filter((_, index) => index % 3 === 2);
}

/** How far across each point of a mesh lies, in table pixels. */
function xsOf(points: Float32Array): number[] {
  return [...points].filter((_, index) => index % 3 === 0);
}
