import { seededRandom } from '@axe/core/util/seeded-random';
import { MAX_BOARD_HEIGHT, MAX_BOARD_WIDTH } from '@axe/domain/tabletop/dungeon/dungeon-generator';
import {
  cellAt,
  countOpenCells,
  DungeonCell,
  type DungeonLayout,
  reachableCells,
} from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { generateKeep, keepBoardFor } from '@axe/domain/tabletop/dungeon/keep';
import { describe, expect, it } from 'vitest';

const SEEDS = Array.from({ length: 30 }, (_, index) => index * 41 + 3);
const ROOM_COUNTS = [3, 6, 8, 12, 16, 20];

/** The board a dungeon of a keep of so many rooms is dug on, as a dungeon of one is given it. */
function boardFor(roomCount: number): { width: number; height: number } {
  const { width, height } = keepBoardFor(roomCount);
  return { width: Math.min(MAX_BOARD_WIDTH, width), height: Math.min(MAX_BOARD_HEIGHT, height) };
}

function keep(roomCount: number, seed: number): DungeonLayout {
  return generateKeep({ ...boardFor(roomCount), roomCount, seed }, seededRandom(seed));
}

function everyFloor(check: (layout: DungeonLayout, roomCount: number) => void): void {
  for (const roomCount of ROOM_COUNTS) for (const seed of SEEDS) check(keep(roomCount, seed), roomCount);
}

/** Every cell of a floor as open or rock, and as its mirror is, one way and the other. */
function mirrorsOf(layout: DungeonLayout): { cell: boolean; across: boolean; down: boolean }[] {
  const isOpen = (x: number, y: number): boolean => cellAt(layout, x, y) !== DungeonCell.Rock;
  const cells = [];
  for (let y = 0; y < layout.height; y++) {
    for (let x = 0; x < layout.width; x++) {
      cells.push({
        cell: isOpen(x, y),
        across: isOpen(layout.width - 1 - x, y),
        down: isOpen(x, layout.height - 1 - y),
      });
    }
  }
  return cells;
}

describe('generateKeep', () => {
  it('digs about as many rooms as were asked for, never more than one over them past the first five', () => {
    for (const roomCount of ROOM_COUNTS) {
      const counts = SEEDS.map((seed) => keep(roomCount, seed).rooms.length);
      const mean = counts.reduce((sum, count) => sum + count, 0) / counts.length;
      expect([Math.max(...counts) <= Math.max(5, roomCount + 1), mean >= roomCount - 1], `${roomCount}`).toEqual([
        true,
        true,
      ]);
    }
  });

  it('digs fewer rooms on a board smaller than so many are dug on, and keeps to it', () => {
    const board = boardFor(16);
    const small = { width: Math.round(board.width * 0.75), height: Math.round(board.height * 0.75) };
    const counts = SEEDS.map(
      (seed) => generateKeep({ ...small, roomCount: 16, seed }, seededRandom(seed)).rooms.length
    );
    expect(Math.max(...counts)).toBeLessThan(16);
    expect(Math.min(...counts)).toBeGreaterThanOrEqual(5);
  });

  it('is open where its mirror is, left to right and north to south', () => {
    everyFloor((layout) => {
      const unlike = mirrorsOf(layout).filter(({ cell, across, down }) => cell !== across || cell !== down);
      expect(unlike, `${layout.seed}`).toEqual([]);
    });
  });

  it('hangs a door where its mirror hangs one', () => {
    everyFloor((layout) => {
      const doors = new Set(layout.doors.map(({ x, y }) => `${x},${y}`));
      const unmirrored = layout.doors.filter(
        ({ x, y }) => !doors.has(`${layout.width - 1 - x},${y}`) || !doors.has(`${x},${layout.height - 1 - y}`)
      );
      expect(unmirrored, `${layout.seed}`).toEqual([]);
    });
  });

  it('holds up the hall at its heart on piers', () => {
    everyFloor((layout) => {
      const piers = (layout.stones ?? []).filter(({ look }) => look === 'pier' || look === 'stump');
      expect(piers.length, `${layout.seed}`).toBeGreaterThanOrEqual(4);
    });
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

  it('digs the same place out of the same seed', () => {
    const [one, two] = [keep(12, 77), keep(12, 77)];
    expect([two.width, two.height, [...two.cells]]).toEqual([one.width, one.height, [...one.cells]]);
  });

  it('asks for a board no smaller for more rooms', () => {
    for (let count = 3; count < 20; count++) {
      const [less, more] = [keepBoardFor(count), keepBoardFor(count + 1)];
      expect([more.width >= less.width, more.height >= less.height]).toEqual([true, true]);
    }
  });
});
