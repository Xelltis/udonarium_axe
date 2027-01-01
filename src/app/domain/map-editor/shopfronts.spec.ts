import { doorKindOf } from '@axe/domain/map-editor/doors';
import { withDoorwaysKept } from '@axe/domain/map-editor/doorways';
import { roomFitted } from '@axe/domain/map-editor/room-fitting';
import { openedAt, openingAt, roomBuilt } from '@axe/domain/map-editor/room-making';
import { wallsStanding } from '@axe/domain/map-editor/room-rise';
import { roomStyleOf } from '@axe/domain/map-editor/room-styles';
import { builtOn, type CellBox, roomAt } from '@axe/domain/map-editor/rooms';
import { createScene, type MapScene } from '@axe/domain/map-editor/scene';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { archesOver, frontLetIn } from '@axe/domain/map-editor/shopfronts';
import { besideCell } from '@axe/domain/tabletop/cell-sides';
import { cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { roomBuilder } from '@axe/testing/room-builder';

const MARKS: Readonly<Record<string, string>> = { wall: '-', stall: 'S', shut: 'x', door: 'D', window: 'o', arch: 'A' };

describe('archesOver()', () => {
  it('parts a stretch of wall into arches of up to four cells, one of wall between them, the wider first', () => {
    const widths = (count: number) =>
      archesOver(Array.from({ length: count }, (_, at) => at)).map(({ length }) => length);
    expect([0, 1, 3, 4].map(widths)).toEqual([[0], [1], [3], [4]]);
    expect([5, 6, 9, 10].map(widths)).toEqual([
      [2, 2],
      [3, 2],
      [4, 4],
      [3, 3, 2],
    ]);
    expect(archesOver([1, 2, 3, 4, 5, 6])).toEqual([
      [1, 2, 3],
      [5, 6],
    ]);
  });
});

describe.each([GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL])(
  'the front of a shop, on a grid of kind %s',
  (type) => {
    const builder = roomBuilder(type, 30, 20);
    const { grid } = builder;
    const at = (col: number, row: number) => cellIndexOf(grid, col, row);
    const style = roomStyleOf('shopHouse');
    const box = { col: 4, row: 4, width: 7, height: 7 };
    const built = (one: CellBox, things: readonly SceneThing[] = []) => roomBuilt(things, one, style, 2, builder);
    const roomOf = (things: readonly SceneThing[], { col, row }: CellBox = box) =>
      roomAt(builtOn(things, grid), grid, at(col + 2, row + 2))!;
    const fronted = (things: readonly SceneThing[], one: CellBox = box) =>
      frontLetIn(things, roomOf(things, one), { look: 'stall', front: 'arched' }, builder);
    /** What a wall across the board is made of from cell to cell, its corners left out. */
    const along = (things: readonly SceneThing[], row: number, { col, width }: CellBox = box) => {
      const cells = builtOn(things, grid);
      return Array.from({ length: width - 2 }, (_, step) => MARKS[openingAt(cells, at(col + 1 + step, row))!]).join('');
    };
    const opened = (
      things: readonly SceneThing[],
      cell: number,
      opening: 'door' | 'wall' | 'window' | 'shut' | 'arch'
    ) => openedAt(things, cell, opening, besideCell(grid, cell), builder);

    it('is let into the side on the street with a door of its own, a cell of wall left at either end of a longer one', () => {
      const shop = fronted(built(box));
      expect(along(shop, 10)).toBe('-SSD-');
      expect(along(shop, 4)).toBe('-----');
      expect(doorKindOf(builtOn(shop, grid).get(at(8, 10))!.thing.look)).toBe('door_shop');
      const narrow = { ...box, width: 5 };
      expect(along(fronted(built(narrow)), 10, narrow)).toBe('SSD');
      const wide = { ...box, width: 14 };
      expect(along(fronted(built(wide)), 10, wide)).toBe('-SS-SSS-SSD-');
    });

    it('has the door it is come into by hung for it where that is, and the counters on the longer side of it', () => {
      const wide = { ...box, width: 10 };
      const house = opened(built(wide), at(6, 4), 'door');
      expect(doorKindOf(builtOn(house, grid).get(at(6, 4))!.thing.look)).toBe('door_wood');
      const shop = fronted(house);
      expect([along(shop, 4, wide), along(shop, 10, wide)]).toEqual(['-DSS-SS-', '--------']);
      expect(doorKindOf(builtOn(shop, grid).get(at(6, 4))!.thing.look)).toBe('door_shop');
    });

    it('leaves a window there, a wall held in place, and a side with another room past it as they are', () => {
      const windowed = opened(built(box), at(6, 10), 'window');
      expect(along(fronted(windowed), 10)).toBe('-oSD-');
      const pinned = built(box).map((thing) => ({ ...thing, pinned: true as const }));
      expect(fronted(pinned)).toEqual(pinned);
      const beside = built({ ...box, row: 10 }, built(box));
      const shop = fronted(beside);
      expect(along(shop, 10)).toBe('-----');
      expect(shop).not.toEqual(beside);
    });

    it('is made once alone, and for each of two shops side by side', () => {
      const shop = fronted(built(box));
      expect(fronted(shop)).toEqual(shop);
      const next = { ...box, col: 10 };
      const both = fronted(fronted(built(next, built(box))), next);
      expect([along(both, 10), along(both, 10, next)]).toEqual(['-SSD-', '-SSD-']);
    });

    it('comes with a room fitted out to sell in, and not with one to sleep in', () => {
      const fittedAs = (id: string) => {
        const things = built(box);
        const kind = style.kinds.find((one) => one.id === id)!;
        return roomFitted(things, roomOf(things), style, kind, 2, 1, builder)!;
      };
      expect(along(fittedAs('store'), 10)).toBe('-SSD-');
      expect(along(fittedAs('smithy'), 10)).toBe('-SSD-');
      expect(along(fittedAs('bedroom'), 10)).not.toContain('S');
    });

    it('has the door beside it hung as the wall has one elsewhere once none of it is left, and the other way about', () => {
      const shop = fronted(built(box));
      const [far, near, door] = [at(6, 10), at(7, 10), at(8, 10)];
      const kindAt = (things: readonly SceneThing[]) => doorKindOf(builtOn(things, grid).get(door)!.thing.look);
      const shut = opened(opened(shop, far, 'shut'), near, 'shut');
      expect([along(shut, 10), kindAt(shut)]).toEqual(['-xxD-', 'door_shop']);
      const walled = opened(shut, near, 'wall');
      expect([along(walled, 10), kindAt(walled)]).toEqual(['-x-D-', 'door_wood']);
      expect(kindAt(opened(walled, near, 'shut'))).toBe('door_shop');
    });

    it('has its door hinged for the arch to end over it, on whichever side of the counters that is', () => {
      const piers = [1, -1].map((side) => {
        const scene: MapScene = { ...createScene(30, 20, 50, type), things: built(box) };
        const was = wallsStanding(scene, grid);
        const [door, stall] = [at(7, 10), at(7 - side, 10)];
        const made = openedAt(opened(scene.things!, door, 'door'), stall, 'stall', besideCell(grid, stall), builder);
        const kept = withDoorwaysKept({ ...scene, things: made }, was, { ...builder, nameOf: ({ id }) => id });
        const { turn, look } = builtOn(kept, grid).get(door)!.thing;
        return Math.round(Math.cos(((turn + Number(look.modelTurn || 0)) * Math.PI) / 180) * 10) * side;
      });
      // The pier of it is at the end away from the counters, on hexes along the cells of a wall that lies aslant too.
      expect(piers.every((far) => far > 0)).toBe(true);
    });
  }
);
