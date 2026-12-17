import { seededRandom } from '@axe/core/util/seeded-random';
import {
  cellAt,
  countOpenCells,
  DungeonCell,
  type DungeonCellValue,
  type DungeonLayout,
  type DungeonRect,
  reachableCells,
} from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { waysByPassage } from '@axe/domain/tabletop/dungeon/room-roles';
import { generateVaults, vaultBoardFor } from '@axe/domain/tabletop/dungeon/vaults';

const SEEDS = Array.from({ length: 40 }, (_, index) => index * 37 + 1);
const ROOM_COUNTS = [3, 5, 8, 12, 16, 20];

/** A floor of vaults on the board a dungeon of this many rooms is given. */
function vaults(roomCount: number, seed: number): DungeonLayout {
  return generateVaults({ ...vaultBoardFor(roomCount), roomCount, seed }, seededRandom(seed));
}

function everyFloor(check: (layout: DungeonLayout, roomCount: number) => void): void {
  for (const roomCount of ROOM_COUNTS) for (const seed of SEEDS) check(vaults(roomCount, seed), roomCount);
}

/** The ways cut through the walls of a room, each the run of cells of it side by side along one wall. */
function mouthsOf(layout: DungeonLayout, { x, y, w, h }: DungeonRect): DungeonCellValue[][] {
  const walls: [number, number][][] = [
    Array.from({ length: w }, (_, along) => [x + along, y - 1]),
    Array.from({ length: w }, (_, along) => [x + along, y + h]),
    Array.from({ length: h }, (_, along) => [x - 1, y + along]),
    Array.from({ length: h }, (_, along) => [x + w, y + along]),
  ];
  const mouths: DungeonCellValue[][] = [];
  for (const wall of walls) {
    let run: DungeonCellValue[] = [];
    for (const [cx, cy] of [...wall, [-1, -1] as [number, number]]) {
      const cell = cellAt(layout, cx, cy);
      if (cell !== DungeonCell.Rock) run.push(cell);
      else if (run.length > 0) {
        mouths.push(run);
        run = [];
      }
    }
  }
  return mouths;
}

describe('generateVaults()', () => {
  it('digs as many rooms as it is asked for, every one of them reached on foot from the way in', () => {
    everyFloor((layout, roomCount) => {
      expect(layout.rooms).toHaveLength(roomCount);
      expect(reachableCells(layout, layout.entrance).size).toBe(countOpenCells(layout));
    });
  });

  it('shuts a room broken into in one place only with a door there, so that it can be locked', () => {
    everyFloor((layout) => {
      for (const room of layout.rooms) {
        const mouths = mouthsOf(layout, room);
        if (mouths.length === 1) expect(mouths).toEqual([[DungeonCell.Door]]);
      }
    });
  });

  it('leaves some rooms with but one way in, and more with more, once there are many', () => {
    everyFloor((layout, roomCount) => {
      if (roomCount < 12) return;
      const ways = layout.rooms.map((_, index) => waysByPassage(layout, index));
      expect(ways.filter((count) => count === 1).length).toBeLessThan(roomCount / 2);
    });
  });

  it('opens more than one way round oftener than not once there are many rooms', () => {
    const looped = SEEDS.filter((seed) => {
      const layout = vaults(16, seed);
      return layout.links.length > layout.rooms.length - 1;
    });
    expect(looped.length).toBeGreaterThan(SEEDS.length / 2);
  });

  it('keeps no more of the board than the place takes up, and cuts nothing of it away', () => {
    everyFloor((layout, roomCount) => {
      const board = vaultBoardFor(roomCount);
      expect(layout.width).toBeLessThanOrEqual(board.width);
      expect(layout.height).toBeLessThanOrEqual(board.height);
      const dug = [...layout.cells.keys()]
        .filter((at) => layout.cells[at] !== DungeonCell.Rock)
        .map((at) => ({ x: at % layout.width, y: Math.floor(at / layout.width) }));
      expect([1, 2]).toContain(Math.min(...dug.map(({ x }) => x)));
      expect([1, 2]).toContain(Math.min(...dug.map(({ y }) => y)));
      expect(Math.max(...dug.map(({ x }) => x))).toBe(layout.width - 2);
      expect(Math.max(...dug.map(({ y }) => y))).toBe(layout.height - 2);
      expect(layout.cells).toHaveLength(layout.width * layout.height);
      for (let x = 0; x < layout.width; x++) {
        expect([cellAt(layout, x, 0), cellAt(layout, x, layout.height - 1)]).toEqual([
          DungeonCell.Rock,
          DungeonCell.Rock,
        ]);
      }
      for (let y = 0; y < layout.height; y++) {
        expect([cellAt(layout, 0, y), cellAt(layout, layout.width - 1, y)]).toEqual([
          DungeonCell.Rock,
          DungeonCell.Rock,
        ]);
      }
    });
  });

  it('digs the same floor again for the same seed, and another for another', () => {
    expect(vaults(12, 4)).toEqual(vaults(12, 4));
    expect(vaults(12, 4).cells).not.toEqual(vaults(12, 5).cells);
  });
});

describe('vaultBoardFor()', () => {
  it('gives more rooms a board no smaller', () => {
    for (let rooms = 3; rooms < 20; rooms++) {
      const [less, more] = [vaultBoardFor(rooms), vaultBoardFor(rooms + 1)];
      expect(more.width * more.height).toBeGreaterThanOrEqual(less.width * less.height);
    }
  });
});
