import { OPPOSITE_SIDE, SIDE_STEPS } from '@axe/domain/tabletop/cell-steps';
import { generateDungeon } from '@axe/domain/tabletop/dungeon/dungeon-generator';
import { cellAt, DungeonCell, type DungeonLayout, plainWallOf } from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { standStairsByWalls } from '@axe/domain/tabletop/dungeon/stairs-by-walls';
import type { WallLook } from '@axe/domain/tabletop/wall-look';

/** One room of five cells by three in a board of solid rock, its way in at the middle, its walls worked as given. */
function oneRoom(worked: { x: number; y: number }[] = [], look: WallLook = 'window'): DungeonLayout {
  const [width, height] = [9, 7];
  const cells = new Uint8Array(width * height).fill(DungeonCell.Rock);
  for (let y = 2; y < 5; y++) for (let x = 2; x < 7; x++) cells[y * width + x] = DungeonCell.Room;
  return {
    width,
    height,
    cells,
    rooms: [{ index: 0, x: 2, y: 2, w: 5, h: 3, role: 'entrance', cells: undefined }],
    doors: [],
    entrance: { x: 4, y: 3 },
    exit: { x: 4, y: 3 },
    stones: worked.map((cell) => ({ ...cell, look })),
  } as unknown as DungeonLayout;
}

/** Every cell of a wall of that room, worked. */
const NORTH = [2, 3, 4, 5, 6].map((x) => ({ x, y: 1 }));
const SOUTH = [2, 3, 4, 5, 6].map((x) => ({ x, y: 5 }));
const WEST = [2, 3, 4].map((y) => ({ x: 1, y }));
const EAST = [2, 3, 4].map((y) => ({ x: 7, y }));

describe('standing the stairs against the walls', () => {
  it('stands the way in before the middle of the far wall, climbed from the room', () => {
    const layout = oneRoom();
    standStairsByWalls(layout);

    expect(layout.entrance).toEqual({ x: 4, y: 2 });
    expect(layout.stairsFrom).toEqual({ up: 's' });
  });

  it('moves the way out with it where the one stair is both', () => {
    const both = oneRoom();
    standStairsByWalls(both);

    expect(both.exit).toEqual(both.entrance);
    expect(both.stairsFrom).toEqual({ up: 's' });
  });

  it('takes a wall of its own nowhere broken, barred or seen through, and turns to the next where there is none', () => {
    const beside = oneRoom([{ x: 4, y: 1 }]);
    standStairsByWalls(beside);
    expect(beside.entrance).toEqual({ x: 2, y: 2 });

    for (const [worked, at, from] of [
      [NORTH, { x: 2, y: 3 }, 'e'],
      [[...NORTH, ...WEST], { x: 6, y: 3 }, 'w'],
      [[...NORTH, ...WEST, ...EAST], { x: 4, y: 4 }, 'n'],
    ] as const) {
      const layout = oneRoom([...worked]);
      standStairsByWalls(layout);
      expect([layout.entrance, layout.stairsFrom?.up]).toEqual([at, from]);
    }
  });

  it('leaves the way in where it was with no such wall, and in a place walked into through a tunnel', () => {
    const closed = oneRoom([...NORTH, ...SOUTH, ...WEST, ...EAST]);
    const tunnelled = { ...oneRoom(), mouth: { x: 4, y: 3 } };
    for (const layout of [closed, tunnelled]) {
      standStairsByWalls(layout);
      expect(layout.entrance).toEqual({ x: 4, y: 3 });
      expect(layout.stairsFrom?.up).toBeUndefined();
    }
  });

  it('stands both stairs of every floor of halls against whole walls, clear of every way through them', () => {
    let stood = 0;
    for (let seed = 1; seed <= 24; seed++) {
      const layout = generateDungeon({ atmosphere: 'cathedral', roomCount: 8, seed });
      const plain = plainWallOf(layout);
      expect(layout.stairsFrom?.up, `${seed}`).toBeDefined();
      for (const [{ x, y }, from] of [
        [layout.entrance, layout.stairsFrom?.up],
        [layout.exit, layout.stairsFrom?.down],
      ] as const) {
        expect(cellAt(layout, x, y), `${seed}`).toBe(DungeonCell.Room);
        if (!from) continue;
        stood++;
        const { dx, dy } = SIDE_STEPS[OPPOSITE_SIDE[from]];
        for (const off of [-1, 0, 1]) {
          expect(plain(x + dx + off * Math.abs(dy), y + dy + off * Math.abs(dx)), `${seed}`).toBe(true);
        }
      }
    }
    expect(stood).toBeGreaterThan(44);
  });

  it('moves no way in of a place whose stairs are pictures on its floor', () => {
    expect(generateDungeon({ atmosphere: 'illegalBar', roomCount: 8, seed: 3 }).stairsFrom).toBeUndefined();
  });
});
