import { GameTable, GridType } from '@axe/domain/tabletop/game-table';
import { FLAT_GROUND, type GroundSurface } from '@axe/domain/tabletop/ground/ground-surface';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { boardGroundOf, floorGroundOf } from '@axe/domain/tabletop/world/board-ground';
import {
  EMPTY_TABLE_WORLD,
  sameTableWorld,
  sameThrowers,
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
    expect(boardGroundOf(frozen)).toBeNull();
    expect(Math.min(...heightsOf(floorGroundOf(frozen)!.points))).toBeCloseTo(30);

    const open = tableWorldOf(
      table(),
      () => '',
      [],
      () => null,
      ice
    ).board!;
    expect(floorGroundOf(open)).toBe(boardGroundOf(open));
    expect(floorGroundOf(tableWorldOf(table()).board!)).toBeNull();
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
      const { board } = tableWorldOf(
        over,
        () => '',
        [],
        () => null,
        surface
      );
      return boardGroundOf(board!)!;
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

  it('tells whether what throws a shadow is the same, built again or not, whatever throws none has come or gone', () => {
    const [wall, lamp] = [
      { id: 'wall', x: 1 },
      { id: 'lamp', x: 2, dark: true },
    ];
    const same = (a: (typeof lamp | typeof wall)[], b: (typeof lamp | typeof wall)[]) =>
      sameThrowers<{ id: string; x: number; dark?: boolean }>(a, b, ({ dark }) => !dark);

    expect(same([wall, lamp], [{ ...wall }])).toBe(true);
    expect(same([wall, lamp], [{ ...wall, x: 3 }, lamp])).toBe(false);
    expect(same([wall], [wall, { ...wall, id: 'other' }])).toBe(false);
  });

  it('draws nothing for no table', () => {
    expect(tableWorldOf(null)).toBe(EMPTY_TABLE_WORLD);
    expect(EMPTY_TABLE_WORLD.board).toBeNull();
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

    it('tells apart a board over another ground though the two read the same, and takes one built again for the same', () => {
      const over = (surface: GroundSurface): TableWorld => ({
        ...scene,
        board: tableWorldOf(
          table(),
          () => '',
          [],
          () => null,
          surface
        ).board,
      });
      const raised = (height: number): GroundSurface => ({
        isFlat: false,
        sampleAt: () => height,
        paintAt: () => null,
        heightAt: () => height,
        extent: { i0: 0, j0: 0, i1: 40, j1: 30 },
      });
      const low = raised(1);

      expect(sameTableWorld(over(low), over(low))).toBe(true);
      expect(sameTableWorld(over(low), over(raised(2)))).toBe(false);
      expect(sameTableWorld(over(low), { ...scene, board: null })).toBe(false);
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
