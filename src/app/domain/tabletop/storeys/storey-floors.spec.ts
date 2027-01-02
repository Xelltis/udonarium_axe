import { GameTable } from '@axe/domain/tabletop/game-table';
import { FLAT_GROUND } from '@axe/domain/tabletop/ground/ground-surface';
import { floorSeenAt } from '@axe/domain/tabletop/storeys/floor-between';
import { storeyFloorsOf } from '@axe/domain/tabletop/storeys/storey-floors';
import { terrainCovers } from '@axe/domain/tabletop/terrain-box';
import { layUpperFloor } from '@axe/testing/upper-storey';

describe('the floors read off the blocks of a table', () => {
  it('are seen just where they are stood on, beside a stair they are cut along and however they are turned', () => {
    const table = new GameTable();
    Object.assign(table, { width: 10, height: 10, gridSize: 50 });
    const cut = [
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      { x: 0, y: 1 },
    ];
    const piece = layUpperFloor(table, { col: 3, row: 3, width: 2, height: 1 }, 2, 2, cut);

    for (const rotate of [0, 90, 200]) {
      piece.rotate = rotate;
      const floors = storeyFloorsOf([piece], 50, FLAT_GROUND);
      const told = { floor: 0, open: 0 };
      for (let x = 101.3; x < 300; x += 7) {
        for (let y = 101.3; y < 300; y += 7) {
          const isSeen = floorSeenAt(floors, x, y, 2).storey === 2;
          expect([x, y, isSeen]).toEqual([x, y, terrainCovers(piece, 50, x, y)]);
          told[isSeen ? 'floor' : 'open']++;
        }
      }
      expect(Math.min(told.floor, told.open)).toBeGreaterThan(20);
    }
  });
});
