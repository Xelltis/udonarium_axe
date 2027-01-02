import { withDoorwaysKept } from '@axe/domain/map-editor/doorways';
import { roomBared, roomFitted } from '@axe/domain/map-editor/room-fitting';
import { openedAt, roomBuilt, roomMoved, roomRemoved } from '@axe/domain/map-editor/room-making';
import { wallsStanding } from '@axe/domain/map-editor/room-rise';
import { type RoomStyle, roomStyleOf } from '@axe/domain/map-editor/room-styles';
import { isApart, standOf } from '@axe/domain/map-editor/room-windows';
import { builtOn, type CellBox, type MapRoom, roomAt, wallLinesIn } from '@axe/domain/map-editor/rooms';
import { createScene, type MapScene } from '@axe/domain/map-editor/scene';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { bundledNameOf } from '@axe/domain/map-editor/thing-catalogue';
import { besideCell } from '@axe/domain/tabletop/cell-sides';
import type { Side } from '@axe/domain/tabletop/cell-steps';
import { cellCenterOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { roomBuilder } from '@axe/testing/room-builder';

const nameOf = ({ look }: SceneThing) => bundledNameOf(look.model);
const isAwning = (thing: SceneThing) => nameOf(thing).startsWith('prop_awning');

describe.each([GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL])(
  'what a shop has out on the street, on a grid of kind %s',
  (type) => {
    const builder = roomBuilder(type, 40, 24);
    const { grid } = builder;
    const at = (col: number, row: number) => cellIndexOf(grid, col, row);
    const street = roomStyleOf('shoppingStreet');
    const box: CellBox = { col: 6, row: 4, width: 7, height: 9 };
    const roomOf = (things: readonly SceneThing[], { col, row }: CellBox): MapRoom =>
      roomAt(builtOn(things, grid), grid, at(col + 2, row + 2))!;
    const fitted = (things: readonly SceneThing[], one: CellBox, kind: string, style: RoomStyle = street) =>
      roomFitted(
        things,
        roomOf(things, one),
        style,
        style.kinds.find(({ id }) => id === kind)!,
        2,
        3,
        builder
      )!;
    const shopOf = (kind: string, style: RoomStyle = street) =>
      fitted(roomBuilt([], box, style, 2, builder), box, kind, style);
    /** What a room was fitted out with that stands past the wall on the street. */
    const outside = (things: readonly SceneThing[]) => {
      const built = builtOn(things, grid);
      const wall =
        Math.max(...[...built.keys()].map((cell) => wallLinesIn(built, grid).middleOf(cell).y)) / grid.sizePx;
      return things.filter((thing) => thing.fitting && thing.y - wall > 0.3);
    };

    it('is awnings of one cloth side by side over all of its front, picked as one, and stands beside its door', () => {
      const things = shopOf('greengrocer');
      const awnings = things.filter(isAwning).sort((a, b) => a.x - b.x);
      expect(awnings.length).toBeGreaterThanOrEqual(4);
      expect(new Set(awnings.map(nameOf)).size).toBe(1);
      expect(new Set(awnings.map(({ group }) => group)).size).toBe(1);
      expect(awnings[0].group).toBeDefined();
      for (let one = 1; one < awnings.length; one++) {
        expect(awnings[one].x - awnings[one - 1].x).toBeCloseTo(awnings[one].width, 5);
      }
      expect(awnings.every(({ lift, look }) => lift > 1.2 && lift + look.height < 1.6)).toBe(true);
      const stands = outside(things).filter((thing) => !isAwning(thing));
      expect(stands.map(nameOf)).toEqual(['prop_vegetableCrates', 'prop_vegetableCrates']);
      expect(isApart(standOf(stands[0]), standOf(stands[1]))).toBe(true);
      const [door] = [...builtOn(things, grid).values()].filter(({ kind }) => kind === 'door');
      expect(stands.every((thing) => Math.abs(thing.x - door.thing.x) - thing.width / 2 > 0.5)).toBe(true);
    });

    it.each([
      [6, 7],
      [5, 6],
      [6, 6],
    ])(
      'goes with a room of columns from %i as it is moved, fitted out again, bared and taken away, and stays for the shop beside it',
      (col, width) => {
        const [one, two] = [
          { ...box, col, width },
          { ...box, col: col + width - 1, width },
        ];
        const first = fitted(roomBuilt([], one, street, 2, builder), one, 'greengrocer');
        const own = outside(first).map(({ id }) => id);
        const both = fitted(roomBuilt(first, two, street, 2, builder), two, 'bookshop');
        const idsOf = (things: readonly SceneThing[]) => outside(things).map(({ id }) => id);
        const ofNext = idsOf(both).filter((id) => !own.includes(id));
        expect(ofNext.length).toBeGreaterThan(3);
        expect(idsOf(both)).toEqual(expect.arrayContaining(own));
        for (const [shop, ids] of [
          [one, own],
          [two, ofNext],
        ] as const) {
          const lines = wallLinesIn(builtOn(both, grid), grid);
          const walls = [...roomOf(both, shop).border].map((cell) => lines.middleOf(cell).x / grid.sizePx);
          const stands = both.filter((thing) => ids.includes(thing.id) && !isAwning(thing));
          expect(stands.length).toBeGreaterThan(0);
          expect(Math.min(...stands.map(({ x, width }) => x - width / 2))).toBeGreaterThan(Math.min(...walls) - 0.01);
          expect(Math.max(...stands.map(({ x, width }) => x + width / 2))).toBeLessThan(Math.max(...walls) + 0.01);
        }

        const again = idsOf(fitted(both, one, 'candyShop'));
        expect(again).toEqual(expect.arrayContaining(ofNext));
        expect(again.filter((id) => own.includes(id))).toEqual([]);
        expect(idsOf(roomBared(both, roomOf(both, two), grid)).sort()).toEqual([...own].sort());
        expect(idsOf(roomRemoved(both, roomOf(both, two), builder).things).sort()).toEqual([...own].sort());

        const moved = roomMoved(first, roomOf(first, one), 4, 0, builder)!.things;
        const was = new Map(first.map((thing) => [thing.id, thing.x]));
        const steps = outside(moved).map(({ id, x }) => x - was.get(id)!);
        expect(steps).toHaveLength(own.length);
        expect(Math.max(...steps) - Math.min(...steps)).toBeCloseTo(0, 5);
        expect(steps[0]).toBeGreaterThan(3);
      }
    );

    it('is left out where there is no open ground before the shop', () => {
      const shop = roomBuilt([], box, street, 2, builder);
      const yard = roomBuilt(shop, { col: 5, row: 13, width: 9, height: 3 }, street, 2, builder);
      expect(yard.length).toBeGreaterThan(shop.length);
      const things = fitted(yard, box, 'greengrocer');
      expect(outside(things).filter((thing) => !isAwning(thing))).toEqual([]);
    });

    it('is a case of what is served beside the door of a coffee house, its booths at the windows and its counter before the shelf of cups', () => {
      const coffee = roomStyleOf('coffeeHouse');
      const wide = { ...box, width: 10 };
      const things = fitted(roomBuilt([], wide, coffee, 2, builder), wide, 'coffeeRoom', coffee);
      expect(outside(things).map(nameOf)).toEqual(['prop_sampleCase']);
      const built = [...builtOn(things, grid).values()];
      expect(built.filter(({ kind }) => kind === 'door')).toHaveLength(1);
      expect(built.filter(({ thing }) => thing.look.wallLook === 'window').length).toBeGreaterThanOrEqual(3);
      const named = (id: string) => things.filter((thing) => nameOf(thing) === id);
      expect(named('prop_coffeeBooth').length).toBeGreaterThan(0);
      const [[shelf], [counter]] = [named('prop_cupShelf'), named('prop_coffeeCounter')];
      expect(counter.turn).toBe(shelf.turn);
      expect(Math.hypot(shelf.x - counter.x, shelf.y - counter.y)).toBeGreaterThan(0.9);
    });

    it('is a porch right over the door of a mansion, which stays there as the door is hung behind it', () => {
      const mansion = roomStyleOf('mansion');
      const wide = { ...box, width: 10, height: 11 };
      const walls = roomBuilt([], wide, mansion, 2, builder);
      const scene: MapScene = { ...createScene(40, 24, 50, type), things: walls };
      const made = fitted(walls, wide, 'entranceHall', mansion);
      const kept = withDoorwaysKept({ ...scene, things: made }, wallsStanding(scene, grid), {
        ...builder,
        nameOf: ({ id }) => id,
      });
      const [porch] = kept.filter((thing) => nameOf(thing) === 'prop_portico');
      const { thing: door } = [...builtOn(kept, grid).values()].find(({ kind }) => kind === 'door')!;
      expect(nameOf(door)).toBe('door_mansion');
      expect(porch.x).toBeCloseTo(door.x, 2);
      expect(porch.y).toBeGreaterThan(door.y);
    });

    it('is a tree with its roots down over the wall of a temple, one and no more, and none there within', () => {
      const temple = roomStyleOf('templeGallery');
      const wide = { ...box, width: 11 };
      const things = shopOf('gallery', temple);
      const big = fitted(roomBuilt([], wide, temple, 2, builder), wide, 'gallery', temple);
      for (const made of [things, big]) {
        const trees = made.filter((thing) => nameOf(thing) === 'prop_wallTree');
        expect(trees.length).toBeLessThanOrEqual(1);
        const lines = wallLinesIn(builtOn(made, grid), grid);
        for (const tree of trees) {
          const gap = Math.min(
            ...[...builtOn(made, grid).keys()].map((cell) => {
              const { x, y } = lines.middleOf(cell);
              return Math.hypot(x / grid.sizePx - tree.x, y / grid.sizePx - tree.y);
            })
          );
          expect(gap).toBeLessThan(0.9);
        }
      }
      expect(big.some((thing) => nameOf(thing) === 'prop_wallTree')).toBe(true);
    });

    it('has the outer side of its door out of doors, in whichever of its walls that hangs', () => {
      const coffee = roomStyleOf('coffeeHouse');
      const spots = { s: at(9, 12), n: at(9, 4), e: at(12, 8), w: at(6, 8) };
      for (const [side, cell] of Object.entries(spots)) {
        const walls = roomBuilt([], box, coffee, 2, builder);
        const scene: MapScene = { ...createScene(40, 24, 50, type), things: walls };
        const made = openedAt(walls, cell, 'door', besideCell(grid, cell), builder);
        const kept = withDoorwaysKept({ ...scene, things: made }, wallsStanding(scene, grid), {
          ...builder,
          nameOf: ({ id }) => id,
        });
        const { thing: door } = builtOn(kept, grid).get(cell)!;
        const faces = ((door.turn + Number(door.look.modelTurn || 0)) * Math.PI) / 180;
        const [x, y] = { s: [0, 1], n: [0, -1], e: [1, 0], w: [-1, 0] }[side as Side];
        expect([nameOf(door), y * Math.cos(faces) - x * Math.sin(faces) > 0.4]).toEqual(['door_cafe', true]);
      }
    });

    it('makes way for a door hung in the wall behind it', () => {
      const things = shopOf('candyShop');
      const scene: MapScene = { ...createScene(40, 24, 50, type), things };
      const cooler = outside(things).find((thing) => nameOf(thing) === 'prop_bottleCooler')!;
      const built = builtOn(things, grid);
      const far = (cell: number) => {
        const { x, y } = cellCenterOf(grid, cell);
        return Math.hypot(x / grid.sizePx - cooler.x, y / grid.sizePx - cooler.y);
      };
      const wall = [...built.keys()]
        .filter((cell) => built.get(cell)!.kind === 'wall')
        .reduce((best, cell) => (far(cell) < far(best) ? cell : best));
      const was = wallsStanding(scene, grid);
      const made = openedAt(things, wall, 'door', besideCell(grid, wall), builder);
      const kept = withDoorwaysKept({ ...scene, things: made }, was, { ...builder, nameOf: ({ id }) => id });
      const now = kept.find(({ id }) => id === cooler.id);
      const door = builtOn(made, grid).get(wall)!.thing;
      expect(!now || Math.abs(now.x - door.x) >= now.width / 2 + 0.3).toBe(true);
    });
  }
);
