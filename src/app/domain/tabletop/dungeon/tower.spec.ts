import { seededRandom } from '@axe/core/util/seeded-random';
import {
  countOpenCells,
  DungeonCell,
  type DungeonLayout,
  firstCellOf,
  reachableCells,
  roomCells,
} from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { buriedRock } from '@axe/domain/tabletop/dungeon/masonry';
import { generateTower, towerBoardFor } from '@axe/domain/tabletop/dungeon/tower';
import { GridType } from '@axe/domain/tabletop/grid-type';
import { cellCentre } from '@axe/domain/tabletop/map-grid';

const SEEDS = [1, 7, 42, 1234, 99999];
const GRIDS = [GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL];

function towerOf(roomCount: number, seed: number, gridType = GridType.SQUARE): DungeonLayout {
  const board = towerBoardFor(roomCount, gridType !== GridType.SQUARE);
  return generateTower({ ...board, roomCount, seed, gridType }, seededRandom(seed));
}

/** How many cells of the tower are its walls, leaving out what lies outside it. */
function wallsOf(layout: DungeonLayout): number {
  const buried = buriedRock(layout);
  return layout.cells.filter((cell, index) => cell === DungeonCell.Rock && !buried[index]).length;
}

describe('a floor of a round tower', () => {
  it('has as many rooms as are asked for, all of which can be come to, on every grid', () => {
    for (const gridType of GRIDS) {
      for (const roomCount of [3, 5, 6, 8, 13, 20]) {
        for (const seed of SEEDS) {
          const layout = towerOf(roomCount, seed, gridType);
          const at = `${gridType} ${roomCount} ${seed}`;

          expect(layout.rooms.length, at).toBe(roomCount);
          expect(reachableCells(layout, firstCellOf(layout, 0)).size, at).toBe(countOpenCells(layout));
        }
      }
    }
  });

  it('is rooms from wall to wall: no passage in it but under its arches, and far more floor than wall', () => {
    for (const roomCount of [6, 8, 13, 20]) {
      for (const seed of SEEDS) {
        const layout = towerOf(roomCount, seed);
        const arched = (layout.arches ?? []).reduce((sum, { w, h }) => sum + w * h, 0);
        const passages = layout.cells.filter((cell) => cell === DungeonCell.Corridor).length;
        const at = `${roomCount} ${seed}`;

        expect(passages, at).toBe(arched);
        expect(countOpenCells(layout) / wallsOf(layout), at).toBeGreaterThan(1.6);
      }
    }
  });

  it('gives every room floor enough to stand in, and none to two rooms at once', () => {
    for (const seed of SEEDS) {
      const layout = towerOf(20, seed);
      const all = layout.rooms.flatMap((room) => [...roomCells(layout, room)]);

      expect(new Set(all).size).toBe(all.length);
      for (const room of layout.rooms) expect([...roomCells(layout, room)].length).toBeGreaterThanOrEqual(13);
    }
  });

  it('is round, about the hall at its heart, on every grid', () => {
    for (const gridType of GRIDS) {
      const layout = towerOf(12, 7, gridType);
      const grid = { type: gridType, sizePx: 1 };
      const open = Array.from(layout.cells.keys())
        .filter((cell) => layout.cells[cell] !== DungeonCell.Rock)
        .map((cell) => cellCentre({ x: cell % layout.width, y: Math.floor(cell / layout.width) }, grid));
      const [xs, ys] = [open.map(({ x }) => x), open.map(({ y }) => y)];
      const [left, right, top, foot] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const middle = { x: (left + right) / 2, y: (top + foot) / 2 };
      const reach = Math.max(right - left, foot - top) / 2;

      expect(Math.abs(right - left - (foot - top)), `${gridType}`).toBeLessThan(2.5);
      for (const { x, y } of open) expect(Math.hypot(x - middle.x, y - middle.y)).toBeLessThan(reach + 1.2);
      const hall = layout.rooms.find(
        (room) => room.w === 9 && room.h === 9 && Math.abs(room.x + 4.5 - layout.width / 2) < 2
      );
      expect(hall, `${gridType}`).toBeDefined();
    }
  });

  it('stands whole, with windows in its outer wall alone', () => {
    for (const seed of SEEDS) {
      const layout = towerOf(12, seed);
      const buried = buriedRock(layout);
      const isPast = (x: number, y: number) =>
        x < 0 || y < 0 || x >= layout.width || y >= layout.height || buried[y * layout.width + x] === 1;
      const { stones = [] } = layout;

      expect(stones.length).toBeGreaterThan(3);
      for (const { x, y, look } of stones) {
        expect(look).toBe('window');
        expect(
          [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ].some(([dx, dy]) => isPast(x + dx, y + dy))
        ).toBe(true);
      }
    }
  });

  it('is the same for the same seed and another for another', () => {
    expect(towerOf(8, 7)).toEqual(towerOf(8, 7));
    expect(Array.from(towerOf(8, 7).cells)).not.toEqual(Array.from(towerOf(8, 42).cells));
  });
});
