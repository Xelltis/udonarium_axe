import {
  openedAt,
  type Opening,
  openingAt,
  OPENINGS,
  openingsOf,
  roomBuilt,
  roomMoved,
  roomRemoved,
  roomRestyled,
  roomStep,
  withoutBuilt,
} from '@axe/domain/map-editor/room-making';
import { roomStyleOf } from '@axe/domain/map-editor/room-styles';
import { builtOn, cellsUnderThing, roomAt } from '@axe/domain/map-editor/rooms';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { bundledThing } from '@axe/domain/map-editor/thing-catalogue';
import { besideCell } from '@axe/domain/tabletop/cell-sides';
import { cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { placeableModelOf } from '@axe/domain/tabletop/placeable-models';
import { roomBuilder } from '@axe/testing/room-builder';

const STONE = roomStyleOf('stoneDungeon');
const BOX = { col: 4, row: 3, width: 7, height: 6 };
const GRIDS = [GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL];

function crate(x: number, y: number, over: Partial<SceneThing> = {}): SceneThing {
  return { ...bundledThing(placeableModelOf('prop_crate')!, '木箱'), id: `crate ${x},${y}`, x, y, ...over };
}

describe.each(GRIDS)('building rooms on a grid of kind %s', (gridType) => {
  const builder = roomBuilder(gridType);
  const { grid } = builder;
  const at = (col: number, row: number) => cellIndexOf(grid, col, row);
  const beside = (cell: number) => besideCell(grid, cell).filter((one) => one >= 0);
  const middle = at(7, 5);
  const one = roomBuilt([], BOX, STONE, STONE.height, builder);
  const roomIn = (things: readonly SceneThing[], cell = middle) => roomAt(builtOn(things, grid), grid, cell);

  it('leans on the walls standing there rather than building over them, and clears its floor of others', () => {
    const cellsOf = (things: readonly SceneThing[]) => things.flatMap((thing) => cellsUnderThing(thing, grid));
    const two = roomBuilt(one, { ...BOX, col: 10 }, STONE, 2, builder);
    expect(new Set(cellsOf(two)).size).toBe(cellsOf(two).length);
    const over = roomBuilt(one, { ...BOX, col: 6 }, STONE, 2, builder);
    expect(builtOn(over, grid).has(at(10, 5))).toBe(false);
    expect(roomIn(over, at(8, 5))).not.toBeNull();
  });

  it('makes any opening of a cell of wall and wall of it again, the room closed off all the while but for a gap', () => {
    const cell = at(4, 5);
    let things = one;
    for (const opening of [...OPENINGS, 'wall'] as Opening[]) {
      if (opening === 'gap') continue;
      things = openedAt(things, cell, opening, beside(cell), builder);
      expect(openingAt(builtOn(things, grid), cell)).toBe(opening);
      expect(roomIn(things)).not.toBeNull();
      const over = things.filter((thing) => cellsUnderThing(thing, grid).includes(cell));
      expect(over).toHaveLength(1);
      expect(over[0].look.height).toBeGreaterThan(0);
    }
    const open = openedAt(things, cell, 'gap', beside(cell), builder);
    expect(builtOn(open, grid).has(cell)).toBe(false);
    expect(builtOn(open, grid).size).toBe(builtOn(one, grid).size - 1);
  });

  it('hangs a door and an arch along the wall they stand in, in steps the walls are joined by', () => {
    for (const cell of [at(4, 5), at(7, 3)]) {
      const [door] = openedAt(one, cell, 'door', beside(cell), builder).slice(-1);
      expect(door.turn % 60).toBe(0);
      expect([door.width, door.depth].sort()).toEqual([0.25, 1]);
      const [arch] = openedAt(one, cell, 'arch', beside(cell), builder).slice(-1);
      expect(arch.lift).toBeGreaterThan(1);
      expect(arch.look).toMatchObject({ wallLook: 'arch', blocksClimb: false, blocksSight: false });
    }
  });

  it('builds a room again in another style with its windows and its doors where they were', () => {
    const [window, door] = [at(4, 5), at(10, 5)];
    let things = openedAt(one, window, 'window', beside(window), builder);
    things = openedAt(things, door, 'door', beside(door), builder);
    things = things.map((thing) =>
      thing.look.doorStyle === 'none' ? thing : { ...thing, look: { ...thing.look, doorLocked: true } }
    );
    const ice = roomStyleOf('iceCave');
    const again = roomRestyled(things, roomIn(things)!, ice, 3, builder);
    const built = builtOn(again, grid);

    expect(openingAt(built, window)).toBe('window');
    expect(openingAt(built, door)).toBe('door');
    expect(built.get(door)!.thing.look.doorLocked).toBe(true);
    const border = [...roomIn(again)!.border];
    expect(border.every((cell) => built.get(cell)!.thing.look.height === 3)).toBe(true);
    expect(
      border
        .filter((cell) => built.get(cell)!.kind === 'wall')
        .every((cell) => built.get(cell)!.thing.look.model === ice.wall)
    ).toBe(true);
    expect(built.size).toBe(builtOn(one, grid).size);
  });

  it('moves a room with what stands in it, and comes back just as it was', () => {
    const chest = crate(7.5, 5.5);
    const things = [...one, chest];
    const { cols, rows } = roomStep(grid, 4, 2);
    const moved = roomMoved(things, roomIn(things)!, cols, rows, builder)!;
    const there = roomIn(moved.things, moved.to(middle))!;
    expect(there.cells.size).toBe(roomIn(things)!.cells.size);
    expect(moved.things.find(({ id }) => id === chest.id)).not.toEqual(chest);
    expect(roomIn(moved.things)?.cells ?? null).not.toEqual(roomIn(things)!.cells);

    const back = roomMoved(moved.things, there, -cols, -rows, builder)!;
    expect(roomIn(back.things)!.cells).toEqual(roomIn(things)!.cells);
    const home = back.things.find(({ id }) => id === chest.id)!;
    expect([home.x, home.y].map((value) => Math.round(value * 1000) / 1000)).toEqual([7.5, 5.5]);
    expect(roomMoved(things, roomIn(things)!, -20, 0, builder)).toBeNull();
  });

  it('keeps its walls held in place and as high up as they were where it comes to lean on others', () => {
    const own = one.map((thing) => ({ ...thing, pinned: true as const, group: 'house', lift: 0.25 }));
    const other = roomBuilt([], { ...BOX, col: 12, row: 6 }, STONE, 2, builder).map((thing) => ({
      ...thing,
      group: 'other',
    }));
    const things = [...own, ...other];
    const { cols, rows } = roomStep(grid, 4, 2);
    const moved = roomMoved(things, roomIn(things)!, cols, rows, builder)!;
    const walls = moved.things.filter(({ group }) => group !== 'other');
    expect(builtOn(walls, grid).size).toBeLessThan(builtOn(own, grid).size);
    for (const wall of walls) expect(wall).toMatchObject({ pinned: true, group: 'house', lift: 0.25 });
  });

  it('leaves a neighbour whole as a room is moved away from it, or taken off the map', () => {
    const two = roomBuilt(one, { ...BOX, col: 10 }, STONE, 2, builder);
    const other = at(13, 5);
    const before = roomIn(two, other)!;
    const { cols, rows } = roomStep(grid, 0, 6);
    const moved = roomMoved(two, roomIn(two)!, cols, rows, builder)!;
    expect(roomIn(moved.things, other)!.cells).toEqual(before.cells);
    expect(roomIn(moved.things, moved.to(middle))).not.toBeNull();

    const removed = roomRemoved(two, roomIn(two)!, builder);
    expect(roomIn(removed.things, other)!.cells).toEqual(before.cells);
    expect(roomIn(removed.things)).toBeNull();
  });
});

describe('building rooms', () => {
  const builder = roomBuilder();
  const { grid } = builder;
  const at = (col: number, row: number) => cellIndexOf(grid, col, row);

  it('cuts a long wall round the cells taken out of it, each part as it was', () => {
    const [wall] = roomBuilt([], BOX, STONE, 2, builder);
    expect(wall).toMatchObject({ width: 7, depth: 1 });
    const cut = withoutBuilt([{ ...wall, lift: 1 }], new Set([at(6, 3)]), builder);
    expect(cut.map(({ x, width, lift, look }) => [x, width, lift, look === wall.look])).toEqual([
      [5, 2, 1, true],
      [9, 4, 1, true],
    ]);
  });

  it('leaves what is held in place where it stands, as a room is cleared, built again or taken away', () => {
    const [wall, ...rest] = roomBuilt([], BOX, STONE, 2, builder);
    const held: SceneThing = { ...wall, pinned: true };
    const statue = crate(7.5, 5.5, { pinned: true });
    const things = [held, ...rest, statue];
    const room = roomAt(builtOn(things, grid), grid, at(7, 5))!;
    expect(roomRestyled(things, room, roomStyleOf('crypt'), 2, builder)).toContain(held);
    const { things: left } = roomRemoved(things, room, builder);
    expect(left).toEqual(expect.arrayContaining([held, statue]));
  });

  it('gives a wall without the parts for it a way through alone, and one of plain blocks a door of wood', () => {
    expect(openingsOf('wall_crypt')).toEqual(
      OPENINGS.filter((one) => !['panel', 'port', 'stall', 'shut'].includes(one))
    );
    expect(openingsOf('ship_wall')).toEqual(['wall', 'window', 'port', 'door', 'gap']);
    expect(openingsOf('plaster_wall')).toEqual(['wall', 'window', 'panel', 'door', 'gap']);
    expect(openingsOf('shop_wall')).toEqual(['wall', 'window', 'stall', 'shut', 'door', 'gap']);
    expect(openingsOf('timber_frame_wall')).toEqual(['wall', 'door', 'gap']);
    expect(openingsOf('')).toEqual(['wall', 'door', 'gap']);
    const house = roomBuilt([], BOX, roomStyleOf('timberHouse'), 2, builder);
    const [door] = openedAt(house, at(7, 3), 'door', [at(6, 3)], builder).slice(-1);
    expect(door.look).toMatchObject({ model: 'door_wood', doorStyle: 'swing' });
  });
});
