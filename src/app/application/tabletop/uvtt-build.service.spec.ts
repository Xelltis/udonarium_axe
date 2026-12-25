import { TestBed } from '@angular/core/testing';
import { MoveRangeService } from '@axe/application/tabletop/move-range.service';
import { type UvttBuildOptions, UvttBuildService } from '@axe/application/tabletop/uvtt-build.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import type { UvttMap } from '@axe/domain/map-import/uvtt';
import { cellGridOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import type { GameTable } from '@axe/domain/tabletop/game-table';
import { FLAT_GROUND } from '@axe/domain/tabletop/ground/ground-surface';
import { LightSource } from '@axe/domain/tabletop/light-source';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { collectSegments } from '@axe/domain/tabletop/vision-scene-standing';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const at = (x: number, y: number) => ({ x, y });

const MAP: UvttMap = {
  cols: 10,
  rows: 8,
  pixelsPerSquare: 70,
  picture: '',
  walls: [
    { from: at(0, 3), to: at(2, 3) },
    { from: at(2, 3), to: at(4, 3) },
    { from: at(6, 1), to: at(8, 3) },
  ],
  things: [{ from: at(9, 5), to: at(9, 6) }],
  doors: [{ from: at(4, 3), to: at(5, 3), isOpen: false }],
  lights: [{ at: at(2.5, 1.5), range: 6, color: '#eccd8b' }],
  skipped: 0,
};
const ALL: UvttBuildOptions = {
  name: '洞窟',
  imageIdentifier: 'map-picture',
  walls: true,
  things: true,
  doors: true,
  lights: true,
  standing: false,
  dark: false,
};

describe('UvttBuildService', () => {
  let builder: UvttBuildService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    builder = TestBed.inject(UvttBuildService);
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  const build = (over: Partial<UvttBuildOptions> = {}) => builder.build(MAP, { ...ALL, ...over });
  const wallsOf = (table: GameTable) => table.terrains.filter((terrain) => !terrain.isDoor);

  it('makes a table the size of the map with its picture on the floor, one block to a straight wall', async () => {
    const table = await build();

    expect([table.name, table.width, table.height, table.imageIdentifier]).toEqual(['洞窟', 10, 8, 'map-picture']);
    expect(wallsOf(table)).toHaveLength(3);
    const [long] = wallsOf(table);
    expect([long.width, long.rotate, long.location.x]).toEqual([4, 0, 0]);
    expect(long.location.y + (long.depth * table.gridSize) / 2).toBeCloseTo(3 * table.gridSize);
  });

  it('stands a wall that runs aslant with its middle where the map has it, turned as the line runs', async () => {
    const slanted = wallsOf(await build()).find((wall) => wall.rotate !== 0 && wall.width > 1.1)!;

    expect(slanted.rotate).toBeCloseTo(45);
    expect(slanted.location.x + (slanted.width * 50) / 2).toBeCloseTo(7 * 50);
    expect(slanted.location.y + (slanted.depth * 50) / 2).toBeCloseTo(2 * 50);
  });

  it('stops moves, sight and light at a wall that only the picture shows', async () => {
    const table = await build();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    const [wall] = wallsOf(table);
    expect([wall.hasFaceImage, wall.wallImage?.url]).toEqual([true, 'assets/images/clear.png']);

    const { sight, light } = collectSegments(table, 50, 500, 400, FLAT_GROUND);
    const alongRow3 = (segments: readonly { y1: number; y2: number; x1: number; x2: number }[]) =>
      segments.some(
        ({ x1, x2, y1, y2 }) => Math.abs(y1 - 150) < 5 && Math.abs(y2 - 150) < 5 && Math.abs(x1 - x2) > 150
      );
    expect([alongRow3(sight), alongRow3(light)]).toEqual([true, true]);

    const piece = GameCharacter.create('コマ', 1, '');
    piece.location = { name: 'table', x: 50, y: 100 };
    const grid = cellGridOf(10, 8, 50, table.gridType);
    const range = TestBed.inject(MoveRangeService);
    expect(range.canStepTo(piece, cellIndexOf(grid, 1, 3))).toBe(false);
    expect(range.canStepTo(piece, cellIndexOf(grid, 1, 1))).toBe(true);
  });

  it('hangs a door that opens in its place, and lights a lamp as far and in the colour the map says', async () => {
    const table = await build();
    const [door] = table.terrains.filter((terrain) => terrain.isDoor);
    const [lamp] = table.children.filter((child): child is LightSource => child instanceof LightSource);

    expect([door.isDoorOpen, door.width, door.blocksSightNow]).toEqual([false, 1, true]);
    door.isDoorOpen = true;
    expect(door.blocksSightNow).toBe(false);
    expect([lamp.lightEnabled, lamp.lightDimRadius, lamp.lightBrightRadius, lamp.lightColor]).toEqual([
      true,
      6,
      3,
      '#eccd8b',
    ]);
    expect([lamp.location.x + 25, lamp.location.y + 25]).toEqual([125, 75]);
  });

  it('brings only what was asked for, and shows the walls and darkens the table where asked', async () => {
    const bare = await build({ walls: false, things: false, doors: false, lights: false });
    expect(bare.children).toEqual([]);

    const standing = await build({ standing: true, dark: true, things: false, doors: false, lights: false });
    expect(wallsOf(standing)).toHaveLength(2);
    expect(wallsOf(standing)[0].wallImage?.url).toContain('walls');
    expect(standing.darknessEnabled).toBe(true);
  });
});
