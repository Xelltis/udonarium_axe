import { darkenGround, groundOfTable, locksOfTable } from '@axe/domain/adventure/table-ground';
import { type BattleGround, GROUND } from '@axe/domain/rules5e/battle-ground';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { TableMoveCost } from '@axe/domain/tabletop/table-move-cost';
import { TableTrigger } from '@axe/domain/tabletop/table-trigger';
import { DoorStyle, Terrain, TerrainViewState } from '@axe/domain/tabletop/terrain';
import { afterEach, describe, expect, it } from 'vitest';

describe('groundOfTable', () => {
  const GRID = cellGridOf(6, 4, 50, GridType.SQUARE);
  const made: (Terrain | TableMoveCost | TableTrigger)[] = [];

  afterEach(() => {
    for (const one of made.splice(0)) one.destroy();
  });

  function block(col: number, row: number, { width = 1, depth = 1, height = 2 } = {}): Terrain {
    const terrain = Terrain.create('壁', width, depth, height, '', '');
    terrain.location = { name: 'table', x: col * 50, y: row * 50 };
    made.push(terrain);
    return terrain;
  }

  function at(ground: BattleGround, col: number, row: number): number {
    return ground.cells[row * 6 + col];
  }

  it('makes a wall of what stands in the way and keeps eyes out, over every cell it covers', () => {
    const ground = groundOfTable(GRID, [block(1, 1, { width: 2 })]);
    expect([at(ground, 1, 1), at(ground, 2, 1), at(ground, 3, 1), at(ground, 1, 2)]).toEqual([
      GROUND.solid | GROUND.opaque,
      GROUND.solid | GROUND.opaque,
      0,
      0,
    ]);
  });

  it('lets a shut door be opened, a locked one be a wall, and an open one be nothing', () => {
    const doors = [0, 1, 2].map((col) => {
      const door = block(col, 0);
      door.setDoor(DoorStyle.SWING, col === 2);
      return door;
    });
    doors[1].isDoorLocked = true;
    const ground = groundOfTable(GRID, doors);
    expect([0, 1, 2].map((col) => at(ground, col, 0))).toEqual([
      GROUND.door | GROUND.opaque,
      GROUND.solid | GROUND.opaque,
      0,
    ]);
  });

  it('knows the lock of each door shut by one, the leaves side by side being of one door', () => {
    const doors = [
      [0, 0],
      [1, 0],
      [4, 0],
      [0, 3],
      [2, 3],
    ].map(([col, row]) => {
      const door = block(col, row);
      door.setDoor(DoorStyle.SWING, false);
      door.isDoorLocked = true;
      return door;
    });
    doors[3].isDoorOpen = true;
    doors[4].isDoorLocked = false;
    expect(locksOfTable(GRID, [...doors, block(5, 3)])).toEqual([{ cells: [0, 1] }, { cells: [4] }]);
  });

  it('has a tall thing that is seen through shot through too, and a low one shot over', () => {
    const grating = block(0, 0);
    const tomb = block(1, 0, { height: 0.5 });
    for (const one of [grating, tomb]) one.blocksSight = false;
    const ground = groundOfTable(GRID, [grating, tomb]);
    expect([at(ground, 0, 0), at(ground, 1, 0)]).toEqual([GROUND.solid | GROUND.barred, GROUND.solid]);
  });

  it('takes no account of a floor laid down flat, nor of what hangs on a wall', () => {
    const rug = block(0, 0);
    rug.mode = TerrainViewState.FLOOR;
    const hung = [block(1, 0), block(2, 0)];
    for (const one of hung) one.location = { ...one.location, surface: 'north-wall' };
    hung[1].setDoor(DoorStyle.SWING, false);
    const ground = groundOfTable(GRID, [rug, ...hung]);
    expect([0, 1, 2].map((col) => at(ground, col, 0))).toEqual([0, 0, 0]);
  });

  it('knows how high up each thing that stands in the way comes, the tallest over a cell alone counting there', () => {
    const low = block(1, 1, { width: 2, height: 0.8 });
    const tall = block(2, 1, { height: 3 });
    const { blocks = [] } = groundOfTable(GRID, [low, tall]);
    expect(blocks.map(({ high, marks }) => [high, [...marks.keys()]])).toEqual([
      [15, [8]],
      [5, [7]],
    ]);
    expect(groundOfTable(GRID, []).blocks).toBeUndefined();
  });

  it('counts what one thing stands on into how high up it comes, and any part of a cell as the whole of it', () => {
    const raised = block(3, 2, { height: 1 });
    raised.altitude = 1;
    const odd = block(5, 2, { height: 1.2 });
    const { blocks = [] } = groundOfTable(GRID, [raised, odd]);
    expect(blocks).toEqual([{ high: 10, marks: expect.any(Map) }]);
    expect([...blocks[0].marks.keys()].sort((a, b) => a - b)).toEqual([15, 17]);
  });

  it('makes ground that costs more slow, and no road so', () => {
    const [mire, road] = [false, true].map((halves, at) => {
      const cost = new TableMoveCost();
      cost.col = at * 2;
      cost.row = 3;
      cost.halves = halves;
      cost.initialize();
      made.push(cost);
      return cost;
    });
    const ground = groundOfTable(GRID, [], [mire, road]);
    expect([0, 1, 2].map((col) => at(ground, col, 3))).toEqual([GROUND.rough, 0, 0]);
  });

  it('walks round ground that burns whoever stays in it, and through ground that only hurts to cross', () => {
    const traps = [
      { moment: 'turnStart', amount: '2d6' },
      { moment: 'turnStart', amount: '-1d6' },
      { moment: 'turnStart', amount: '' },
      { moment: 'enter', amount: '1d6' },
      { moment: 'turnStart', amount: '1d6', repeat: 'once', spent: true },
    ].map(({ moment, amount, repeat = '', spent = false }, col) => {
      const trap = new TableTrigger();
      trap.col = col;
      trap.row = 2;
      trap.width = 1;
      trap.height = 2;
      trap.moment = moment;
      trap.amount = amount;
      trap.repeat = repeat;
      trap.spent = spent;
      trap.initialize();
      made.push(trap);
      return trap;
    });
    const ground = groundOfTable(GRID, [], [], traps);
    expect([0, 1, 2, 3, 4].map((col) => at(ground, col, 2))).toEqual([GROUND.gap, 0, 0, 0, 0]);
    expect(at(ground, 0, 3)).toBe(GROUND.gap);
  });

  it('marks the dark and the dim light on the floor alone, leaving the ground it was given as it was', () => {
    const ground = groundOfTable(GRID, [block(0, 0)]);
    const dark = darkenGround(ground, (cell) => (cell < 2 ? 'dark' : cell < 3 ? 'dim' : 'bright'));
    expect([0, 1, 2, 3].map((col) => at(dark, col, 0))).toEqual([
      GROUND.solid | GROUND.opaque,
      GROUND.dark,
      GROUND.dim,
      0,
    ]);
    expect(at(ground, 1, 0)).toBe(0);
  });
});
