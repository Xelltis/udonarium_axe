import { roomFitted } from '@axe/domain/map-editor/room-fitting';
import { roomBuilt } from '@axe/domain/map-editor/room-making';
import { cellsOn } from '@axe/domain/map-editor/room-sills';
import { roomStyleOf } from '@axe/domain/map-editor/room-styles';
import { builtOn, cellsUnderThing, roomAt, wallLinesIn } from '@axe/domain/map-editor/rooms';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { bundledNameOf } from '@axe/domain/map-editor/thing-catalogue';
import { cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { roomBuilder } from '@axe/testing/room-builder';

const BOX = { col: 4, row: 4, width: 11, height: 9 };

describe.each([GridType.SQUARE, GridType.HEX_VERTICAL])(
  'what stands at the windows of a room of a ship, on a grid of kind %s',
  (gridType) => {
    const builder = roomBuilder(gridType);
    const { grid } = builder;
    const style = roomStyleOf('sailingShip');
    const fitted = (kindId: string) => {
      const bare = roomBuilt([], BOX, style, 1.5, builder);
      const room = roomAt(builtOn(bare, grid), grid, cellIndexOf(grid, 9, 8))!;
      const kind = style.kinds.find(({ id }) => id === kindId)!;
      return { room, things: roomFitted(bare, room, style, kind, 1.5, 7, builder)! };
    };
    const named = (things: readonly SceneThing[], name: string) =>
      things.filter(({ look }) => bundledNameOf(look.model) === name);
    const openCells = (things: readonly SceneThing[], look: string) =>
      things.filter((thing) => thing.look.wallLook === look).flatMap((thing) => cellsUnderThing(thing, grid));

    it('is a gun run out of every port, and there are ports along both its long sides, a cell of wall between two', () => {
      const { things } = fitted('gunDeck');
      const ports = openCells(things, 'port');
      const guns = named(things, 'prop_cannon');
      expect(ports.length).toBe(8);
      expect(guns).toHaveLength(ports.length);
      expect(new Set(guns.map(({ turn }) => turn))).toEqual(new Set([0, 180]));
      const lines = wallLinesIn(builtOn(things, grid), grid);
      const middles = ports.map((cell) => lines.middleOf(cell));
      for (const { x, y, turn, depth } of guns) {
        const way = (turn * Math.PI) / 180;
        // Its muzzle is at the end of it that looks south as it is made.
        const [mx, my] = [x - Math.sin(way) * (depth / 2), y + Math.cos(way) * (depth / 2)];
        const nearest = Math.min(...middles.map((at) => Math.hypot(at.x / 50 - mx, at.y / 50 - my)));
        expect(nearest).toBeLessThan(0.1);
      }
    });

    it('is a seat along the windows of a cabin, on one side of it alone', () => {
      const { things } = fitted('captain');
      const windows = openCells(things, 'window');
      const seats = named(things, 'prop_sternBench');
      expect(windows.length).toBeGreaterThan(3);
      expect(seats).toHaveLength(Math.floor(windows.length / 2));
      expect(new Set(seats.map(({ turn }) => turn)).size).toBe(1);
      expect(openCells(things, 'port')).toEqual([]);
    });

    it('keeps the rest of what the room is furnished with off the ground it stands on', () => {
      const { things } = fitted('gunDeck');
      const guns = new Set(named(things, 'prop_cannon').flatMap((gun) => cellsOn(gun, grid)));
      const rest = things.filter(
        ({ fitting, look, lift }) => fitting && !lift && bundledNameOf(look.model) !== 'prop_cannon'
      );
      expect(rest.length).toBeGreaterThan(0);
      expect(rest.flatMap((thing) => cellsUnderThing(thing, grid)).filter((cell) => guns.has(cell))).toEqual([]);
    });
  }
);
