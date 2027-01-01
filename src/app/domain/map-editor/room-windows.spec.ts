import { roomBuilt } from '@axe/domain/map-editor/room-making';
import { roomStyleOf } from '@axe/domain/map-editor/room-styles';
import { dressedAs, windowsClosedUp, windowsLetIn, windowsTurnedToGarden } from '@axe/domain/map-editor/room-windows';
import { builtOn, roomAt } from '@axe/domain/map-editor/rooms';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { bundledThing } from '@axe/domain/map-editor/thing-catalogue';
import { cellCenterOf, cellColRow, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { placeableModelOf } from '@axe/domain/tabletop/placeable-models';
import { roomBuilder } from '@axe/testing/room-builder';

const BOX = { col: 4, row: 4, width: 9, height: 7 };

describe.each([GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL])(
  'the windows of a room that looks out, on a grid of kind %s',
  (gridType) => {
    const builder = roomBuilder(gridType);
    const { grid } = builder;
    const lit = (things: readonly SceneThing[], styleId: string, kindId: string) => {
      const style = roomStyleOf(styleId);
      const room = roomAt(builtOn(things, grid), grid, cellIndexOf(grid, 8, 7))!;
      return windowsLetIn(
        things,
        room,
        style,
        style.kinds.find(({ id }) => id === kindId)!,
        builder
      );
    };
    const windowsOf = (things: readonly SceneThing[]) =>
      [...builtOn(things, grid)]
        .filter(([, { thing }]) => thing.look.wallLook === 'window')
        .map(([cell]) => cellColRow(grid, cell));

    it('are all in the one wall across from where it is come into, and none of them at the end of it', () => {
      const bare = roomBuilt([], BOX, roomStyleOf('school'), 2, builder);
      const windows = windowsOf(lit(bare, 'school', 'classroom'));
      expect(windows.length).toBeGreaterThan(3);
      expect(windows.every(({ row }) => row <= 5)).toBe(true);
      expect(windows.every(({ col }) => col > 4 && col < 12)).toBe(true);
    });

    it('are let in once, and let nobody see through where they are of paper', () => {
      const bare = roomBuilt([], BOX, roomStyleOf('mattedHouse'), 2, builder);
      const once = lit(bare, 'mattedHouse', 'parlour');
      const papered = once.filter(({ look }) => look.wallLook === 'window');
      expect(papered.length).toBeGreaterThan(0);
      expect(papered.every(({ look }) => look.blocksSight && !look.blocksLight)).toBe(true);
      expect(lit(once, 'mattedHouse', 'parlour')).toEqual(once);
    });

    it('are turned to a garden laid beside it, the tall furniture before them put across the room and the rest left be', () => {
      const bare = roomBuilt([], BOX, roomStyleOf('mattedHouse'), 2, builder);
      const { x, y } = cellCenterOf(grid, cellIndexOf(grid, 8, 9));
      const stood = { x: x / grid.sizePx, y: y / grid.sizePx, turn: 180, fitting: true } as const;
      const piece = (id: string, model: string, more: Partial<SceneThing>): SceneThing => ({
        ...bundledThing(placeableModelOf(model)!, model),
        id,
        ...stood,
        ...more,
      });
      const alcove = piece('alcove', 'prop_tokonoma', {});
      const table = piece('table', 'prop_zataku', { x: stood.x - 2.6 });
      const own = piece('own', 'prop_byobu', { x: stood.x + 2.6, fitting: undefined });
      const across = cellCenterOf(grid, cellIndexOf(grid, 8, 5));
      const lamp = piece('lamp', 'prop_andon', { y: across.y / grid.sizePx, turn: 0 });
      const inside = [...lit(bare, 'mattedHouse', 'parlour'), alcove, table, own, lamp];
      const room = roomAt(builtOn(inside, grid), grid, cellIndexOf(grid, 8, 7))!;
      const isGarden = (cell: number) => cellColRow(grid, cell).row > 10;
      const turned = windowsTurnedToGarden(inside, room, { ...builder, isGarden });

      expect(windowsOf(turned).every(({ row }) => row >= 9)).toBe(true);
      expect(windowsOf(turned).length).toBeGreaterThan(3);
      const [now] = turned.filter(({ id }) => id === 'alcove');
      expect(now.turn).toBe(0);
      expect(now.y).toBeLessThan(alcove.y - 2);
      // The lamp that stood there stands where that did.
      expect(turned.find(({ id }) => id === 'lamp')).toMatchObject({ x: alcove.x, y: alcove.y });
      expect([table, own].every((one) => turned.includes(one))).toBe(true);
      const again = roomAt(builtOn(turned, grid), grid, cellIndexOf(grid, 8, 7))!;
      expect(windowsTurnedToGarden(turned, again, { ...builder, isGarden })).toBe(turned);
      expect(windowsTurnedToGarden(inside, room, builder)).toBe(inside);
    });

    it('are small ones set apart in a house of mud brick, and lattices as large as doors on the side of its court alone', () => {
      const bare = roomBuilt([], BOX, roomStyleOf('mudHouse'), 2, builder);
      const inside = lit(bare, 'mudHouse', 'salon');
      const small = windowsOf(inside);
      expect(small.length).toBeGreaterThan(1);
      const cols = small.map(({ col }) => col).sort((one, other) => one - other);
      expect(cols.every((col, at) => at === 0 || col - cols[at - 1] > 1)).toBe(true);
      const room = roomAt(builtOn(inside, grid), grid, cellIndexOf(grid, 8, 7))!;
      const isGarden = (cell: number) => cellColRow(grid, cell).row > 10;
      const turned = windowsTurnedToGarden(inside, room, { ...builder, isGarden });
      expect(windowsOf(turned)).toEqual([]);
      const lattices = turned.filter(({ look }) => look.wallLook === 'grate');
      expect(lattices.length).toBeGreaterThan(1);
      expect(lattices.every(({ y, look }) => y > 8 && !look.blocksSight)).toBe(true);
      const again = roomAt(builtOn(turned, grid), grid, cellIndexOf(grid, 8, 7))!;
      expect(windowsTurnedToGarden(turned, again, { ...builder, isGarden })).toBe(turned);
    });

    it('are spaced out along every side of a room of a house standing by itself that no other room lies past', () => {
      const style = roomStyleOf('mansion');
      const bare = roomBuilt([], BOX, style, 2, builder);
      const sidesWith = (things: readonly SceneThing[]) => {
        const spots = windowsOf(lit(things, 'mansion', 'drawingRoom'));
        const on = {
          n: spots.filter(({ row, col }) => row <= 5 && col > 4 && col < 12).map(({ col }) => col),
          s: spots.filter(({ row, col }) => row >= 9 && col > 4 && col < 12).map(({ col }) => col),
          w: spots.filter(({ col }) => col === 4).map(({ row }) => row),
          e: spots.filter(({ col }) => col === 12).map(({ row }) => row),
        };
        return on;
      };
      const alone = sidesWith(bare);
      for (const along of Object.values(alone)) {
        expect(along.length).toBeGreaterThan(0);
        const sorted = [...along].sort((one, other) => one - other);
        expect(sorted.every((at, i) => i === 0 || at - sorted[i - 1] >= 2)).toBe(true);
      }
      const beside = roomBuilt(bare, { col: 4, row: 0, width: 9, height: 5 }, style, 2, builder);
      expect(sidesWith(beside)).toEqual({ ...alone, n: [] });
    });

    it('are wall again where another room comes to lie past them, but not those held there or let in after', () => {
      const style = roomStyleOf('school');
      const was = lit(roomBuilt([], BOX, style, 2, builder), 'school', 'classroom');
      const now = roomBuilt(was, { col: 4, row: 0, width: 9, height: 5 }, style, 2, builder);
      const closed = windowsClosedUp(now, was, new Map(), builder);

      expect(windowsOf(now).length).toBeGreaterThan(3);
      expect(windowsOf(closed)).toEqual([]);
      expect(builtOn(closed, grid).size).toBe(builtOn(now, grid).size);

      const held = was.map((thing) => (thing.look.wallLook === 'window' ? { ...thing, pinned: true as const } : thing));
      const besideHeld = roomBuilt(held, { col: 4, row: 0, width: 9, height: 5 }, style, 2, builder);
      expect(windowsClosedUp(besideHeld, held, new Map(), builder)).toBe(besideHeld);

      const shared = cellIndexOf(grid, 8, 4);
      const letIn = dressedAs(closed, [shared], 'window', builder);
      expect(windowsOf(windowsClosedUp(letIn, closed, new Map(), builder))).toEqual([cellColRow(grid, shared)]);
      const slides = new Map([...builtOn(now, grid).keys()].map((cell) => [cell, 'panel']));
      expect(windowsOf(windowsClosedUp(now, was, slides, builder))).toEqual([]);

      const matted = roomStyleOf('mattedHouse');
      const papered = lit(roomBuilt([], BOX, matted, 2, builder), 'mattedHouse', 'parlour');
      const house = roomBuilt(papered, { col: 4, row: 0, width: 9, height: 5 }, matted, 2, builder);
      expect(windowsClosedUp(house, papered, slides, builder)).toBe(house);
    });

    it('are none in a room kept for things, nor in the wall it shares with another room', () => {
      const style = roomStyleOf('school');
      const bare = roomBuilt([], BOX, style, 2, builder);
      expect(lit(bare, 'school', 'gymStore')).toBe(bare);
      const beside = roomBuilt(bare, { col: 4, row: 0, width: 9, height: 5 }, style, 2, builder);
      expect(windowsOf(lit(beside, 'school', 'science')).some(({ row }) => row <= 5)).toBe(false);
    });
  }
);
