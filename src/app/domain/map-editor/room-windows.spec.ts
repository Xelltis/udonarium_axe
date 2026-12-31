import { roomBuilt } from '@axe/domain/map-editor/room-making';
import { roomStyleOf } from '@axe/domain/map-editor/room-styles';
import { windowsLetIn } from '@axe/domain/map-editor/room-windows';
import { builtOn, roomAt } from '@axe/domain/map-editor/rooms';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { cellColRow, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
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

    it('are none in a room kept for things, nor in the wall it shares with another room', () => {
      const style = roomStyleOf('school');
      const bare = roomBuilt([], BOX, style, 2, builder);
      expect(lit(bare, 'school', 'gymStore')).toBe(bare);
      const beside = roomBuilt(bare, { col: 4, row: 0, width: 9, height: 5 }, style, 2, builder);
      expect(windowsOf(lit(beside, 'school', 'science')).some(({ row }) => row <= 5)).toBe(false);
    });
  }
);
