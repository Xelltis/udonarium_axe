import { seededRandom } from '@axe/core/util/seeded-random';
import { cavernBoardFor, generateCaverns } from '@axe/domain/tabletop/dungeon/caverns';
import { MAX_BOARD_HEIGHT, MAX_BOARD_WIDTH } from '@axe/domain/tabletop/dungeon/dungeon-generator';
import {
  cellAt,
  countOpenCells,
  DungeonCell,
  type DungeonLayout,
  reachableCells,
} from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { describe, expect, it } from 'vitest';

const SEEDS = Array.from({ length: 30 }, (_, index) => index * 41 + 3);
const ROOM_COUNTS = [3, 6, 8, 12, 16, 20];

/** The board a dungeon of so many caverns is dug on, as a dungeon of them is given it. */
function boardFor(roomCount: number): { width: number; height: number } {
  const { width, height } = cavernBoardFor(roomCount);
  return { width: Math.min(MAX_BOARD_WIDTH, width), height: Math.min(MAX_BOARD_HEIGHT, height) };
}

function caverns(roomCount: number, seed: number): DungeonLayout {
  return generateCaverns({ ...boardFor(roomCount), roomCount, seed }, seededRandom(seed));
}

function everyFloor(check: (layout: DungeonLayout, roomCount: number) => void): void {
  for (const roomCount of ROOM_COUNTS) for (const seed of SEEDS) check(caverns(roomCount, seed), roomCount);
}

describe('generateCaverns', () => {
  it('digs as many chambers as were asked for, however many that is', () => {
    everyFloor((layout, roomCount) => expect(layout.rooms.length, `${roomCount}`).toBe(roomCount));
  });

  it('digs fewer, smaller chambers on a board smaller than so many are dug on, and as many as it can', () => {
    const board = boardFor(16);
    const small = { width: Math.round(board.width * 0.75), height: Math.round(board.height * 0.75) };
    const counts = SEEDS.map(
      (seed) => generateCaverns({ ...small, roomCount: 16, seed }, seededRandom(seed)).rooms.length
    );
    expect(Math.min(...counts)).toBeGreaterThanOrEqual(13);
    expect(counts.filter((count) => count === 16).length).toBeGreaterThan(SEEDS.length / 2);
  });

  it('comes to every part of the place from the way in', () => {
    everyFloor((layout) => expect(reachableCells(layout, layout.entrance).size).toBe(countOpenCells(layout)));
  });

  it('keeps no more of the board than it dug, with rock all round it', () => {
    everyFloor((layout, roomCount) => {
      const board = boardFor(roomCount);
      expect([layout.width <= board.width, layout.height <= board.height]).toEqual([true, true]);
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

  it('hangs every door in a palisade across a tunnel from rock to rock, and no other door', () => {
    let palisades = 0;
    everyFloor((layout) => {
      const { width } = layout;
      const grates = new Set(
        (layout.stones ?? []).filter(({ look }) => look === 'grate').map(({ x, y }) => y * width + x)
      );
      const doors = layout.doors;
      palisades += doors.length;
      for (const { x, y } of doors) {
        const across = [
          [1, 0],
          [0, 1],
        ].some(([dx, dy]) => {
          const at = (step: number): number => cellAt(layout, x + dx * step, y + dy * step);
          const isFence = (step: number): boolean => grates.has((y + dy * step) * width + x + dx * step);
          let [from, to] = [0, 0];
          while (isFence(from - 1)) from--;
          while (isFence(to + 1)) to++;
          const throughOpen = [-1, 1].every(
            (side) => cellAt(layout, x + dy * side, y + dx * side) !== DungeonCell.Rock
          );
          return to - from > 0 && at(from - 1) === DungeonCell.Rock && at(to + 1) === DungeonCell.Rock && throughOpen;
        });
        expect([cellAt(layout, x, y), across], `${layout.seed} ${x},${y}`).toEqual([DungeonCell.Door, true]);
      }
    });
    expect(palisades).toBeGreaterThan(SEEDS.length);
  });

  it('digs the same place out of the same seed', () => {
    const [one, two] = [caverns(12, 77), caverns(12, 77)];
    expect([two.width, two.height, [...two.cells]]).toEqual([one.width, one.height, [...one.cells]]);
  });

  it('asks for a board no smaller for more chambers', () => {
    for (let count = 3; count < 20; count++) {
      const [less, more] = [cavernBoardFor(count), cavernBoardFor(count + 1)];
      expect([more.width >= less.width, more.height >= less.height]).toEqual([true, true]);
    }
  });
});
