import {
  FirstPersonTableShape,
  FirstPersonWall,
  firstPersonWorldOf,
} from '@axe/domain/tabletop/first-person/first-person-world';
import { GridType } from '@axe/domain/tabletop/game-table';
import { storeyTold } from '@axe/domain/tabletop/storeys/storey-tag';
import { DoorStyle, Terrain, TerrainViewState } from '@axe/domain/tabletop/terrain';
import { describe, expect, it } from 'vitest';

const GRID = 50;

function tableOf(gridType: GridType = GridType.SQUARE): FirstPersonTableShape {
  return { width: 10, height: 8, gridSize: GRID, gridType, imageIdentifier: 'floor-picture' };
}

function block(width: number, depth: number, height: number, wall = 'stone', floor = 'slab'): Terrain {
  const terrain = Terrain.create('壁', width, depth, height, wall, floor);
  terrain.location = { name: 'table', x: 2 * GRID, y: 3 * GRID };
  return terrain;
}

function seenFromTheFront(wall: FirstPersonWall): boolean {
  return (wall.bx - wall.ax) * wall.ny - (wall.by - wall.ay) * wall.nx >= 0;
}

describe('firstPersonWorldOf', () => {
  it('stands four walls round a block on squares, however long it runs', () => {
    const world = firstPersonWorldOf(tableOf(), [block(3, 1, 1)]);

    expect(world.walls).toHaveLength(4);
    const north = world.walls.find((wall) => wall.id.endsWith(':north'))!;
    expect(north.ny).toBeCloseTo(-1);
    expect(Math.min(north.ax, north.bx)).toBeCloseTo(2 * GRID);
    expect(Math.max(north.ax, north.bx)).toBeCloseTo(5 * GRID);
    expect(north.basePx).toBe(0);
    expect(north.topPx).toBe(GRID);
  });

  it('lays every wall out left to right as it is seen from in front', () => {
    const world = firstPersonWorldOf(tableOf(GridType.HEX_VERTICAL), [block(1, 1, 1), block(1, 0.25, 1)]);

    expect(world.walls.length).toBeGreaterThan(0);
    expect(world.walls.every(seenFromTheFront)).toBe(true);
  });

  it('stands walls along the sides a piece of a floor is cut to beside a stair', () => {
    const piece = block(1, 1, 0.25);
    const cut = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 0, y: 1 },
    ];
    piece.storey = storeyTold(2, { cols: 10, rows: 8, cut });
    const { walls } = firstPersonWorldOf(tableOf(), [piece]);

    expect(walls).toHaveLength(3);
    const ends = walls.flatMap(({ ax, ay, bx, by }) => [
      [ax, ay],
      [bx, by],
    ]);
    expect(ends.some(([x, y]) => x > 2.9 * GRID && y > 3.9 * GRID)).toBe(false);
  });

  it('turns the walls of a turned block with it', () => {
    const terrain = block(1, 2, 1);
    terrain.rotate = 90;

    const north = firstPersonWorldOf(tableOf(), [terrain]).walls.find((wall) => wall.id.endsWith(':north'))!;

    expect(north.nx).toBeCloseTo(1);
    expect(north.ny).toBeCloseTo(0);
  });

  it('builds a block on a hex board as the hex prism the table draws', () => {
    const world = firstPersonWorldOf(tableOf(GridType.HEX_VERTICAL), [block(1, 1, 1)]);

    expect(world.walls).toHaveLength(6);
    const centre = { x: 2.5 * GRID, y: 3.5 * GRID };
    for (const wall of world.walls) {
      const outX = (wall.ax + wall.bx) / 2 - centre.x;
      const outY = (wall.ay + wall.by) / 2 - centre.y;
      expect(wall.nx * outX + wall.ny * outY).toBeGreaterThan(0);
      expect(Math.hypot(wall.nx, wall.ny)).toBeCloseTo(1);
    }
  });

  it('follows the flower of hexes a larger block covers', () => {
    const world = firstPersonWorldOf(tableOf(GridType.HEX_HORIZONTAL), [block(2, 2, 1)]);

    expect(world.walls).toHaveLength(18);
  });

  it('draws a slab thinner than a hex as the box the table draws it as', () => {
    const world = firstPersonWorldOf(tableOf(GridType.HEX_VERTICAL), [block(1, 0.25, 1)]);

    expect(world.walls).toHaveLength(4);
  });

  it('marks the walls of a shut door, and leaves an open one out', () => {
    const door = block(1, 0.25, 1);
    door.doorStyle = DoorStyle.SWING;

    expect(firstPersonWorldOf(tableOf(), [door]).walls.every((wall) => wall.door)).toBe(true);

    door.isDoorOpen = true;
    const opened = firstPersonWorldOf(tableOf(), [door]);
    expect(opened.walls).toHaveLength(0);
  });

  it('draws a block with no picture anywhere as glass, and one that lets sight through as such', () => {
    const blank = block(1, 1, 1, '', '');
    const window = block(1, 1, 1);
    window.blocksSight = false;

    const world = firstPersonWorldOf(tableOf(), [blank, window]);

    expect(world.walls.filter((wall) => wall.terrain === blank.identifier).every((wall) => wall.glass)).toBe(true);
    expect(world.walls.filter((wall) => wall.terrain === window.identifier).every((wall) => wall.seeThrough)).toBe(
      true
    );
    expect(world.walls.filter((wall) => wall.terrain === window.identifier).every((wall) => wall.glass)).toBe(false);
  });

  it('dresses each side in its own picture, and the rest in the wall picture', () => {
    const terrain = block(1, 1, 1, 'stone');
    terrain.setFaceImage('north', 'carved');

    const images = new Map(
      firstPersonWorldOf(tableOf(), [terrain]).walls.map((wall) => [wall.id.split(':')[1], wall.image])
    );

    expect(images.get('north')).toBe('carved');
    expect(images.get('south')).toBe('stone');
  });

  it('stands no walls round a floor that is only a floor', () => {
    const stair = block(1, 1, 0.1);
    stair.mode = TerrainViewState.FLOOR;

    expect(firstPersonWorldOf(tableOf(), [stair]).walls).toHaveLength(0);
  });

  it('starts the walls of a block hung above the floor where the block does', () => {
    const lintel = block(1, 1, 1);
    lintel.altitude = 1;

    const world = firstPersonWorldOf(tableOf(), [lintel]);

    expect(world.walls.every((wall) => wall.basePx === GRID && wall.topPx === 2 * GRID)).toBe(true);
  });

  it('leaves out what is not standing on the floor of the table', () => {
    const hung = block(1, 1, 1);
    hung.location = { ...hung.location, surface: 'north-wall' };

    expect(firstPersonWorldOf(tableOf(), [hung]).walls).toHaveLength(0);
  });

  it('stands the table walls that are shown round the edge, facing in', () => {
    const table = {
      ...tableOf(GridType.HEX_VERTICAL),
      wallHeight: 3,
      showNorthWall: true,
      showWestWall: true,
      northWallImageIdentifier: 'brick',
    };

    const perimeter = firstPersonWorldOf(table, []).walls;

    expect(perimeter.map((wall) => wall.id).sort()).toEqual(['table:north', 'table:west']);
    const north = perimeter.find((wall) => wall.id === 'table:north')!;
    expect(north.ny).toBe(1);
    expect(north.topPx).toBe(3 * GRID);
    expect(north.image).toBe('brick');
    expect(perimeter.every(seenFromTheFront)).toBe(true);
  });

  it('stands no table walls where the table is given no height for them', () => {
    const table = { ...tableOf(), wallHeight: 0, showNorthWall: true };

    expect(firstPersonWorldOf(table, []).walls).toHaveLength(0);
  });
});
