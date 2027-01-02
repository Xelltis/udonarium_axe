import { roomBared, roomFitted } from '@axe/domain/map-editor/room-fitting';
import { openedAt, roomBuilt } from '@axe/domain/map-editor/room-making';
import { ROOM_STYLES, roomStyleOf } from '@axe/domain/map-editor/room-styles';
import { isApart, standOf } from '@axe/domain/map-editor/room-windows';
import { builtKindOf, builtOn, cellsUnderThing, roomAt, wallLinesIn } from '@axe/domain/map-editor/rooms';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { streetSideOf } from '@axe/domain/map-editor/street-side';
import { bundledThing } from '@axe/domain/map-editor/thing-catalogue';
import { cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { placeableModelOf } from '@axe/domain/tabletop/placeable-models';
import { roomBuilder } from '@axe/testing/room-builder';

describe('the styles rooms are built in', () => {
  it('has every place built of a kit, seven houses, a school, a hospital, a temple, a ship, two kinds of shop and a tower, each with rooms of several kinds, named each once', () => {
    expect(ROOM_STYLES).toHaveLength(38);
    expect(new Set(ROOM_STYLES.map(({ id }) => id)).size).toBe(ROOM_STYLES.length);
    for (const { id, kinds } of ROOM_STYLES) {
      expect([id, kinds.length >= 3]).toEqual([id, true]);
      expect(new Set(kinds.map((kind) => kind.id)).size).toBe(kinds.length);
    }
    expect(roomStyleOf('stoneDungeon').kinds.map(({ id }) => id)).toEqual(
      expect.arrayContaining(['hall', 'boss', 'guard', 'armory', 'shrine', 'cells'])
    );
  });
});

const CASES = [GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL].flatMap((gridType) =>
  ROOM_STYLES.map((style) => ({ gridType, style, id: style.id }))
);

describe.each(CASES)('fitting out a room of $id on a grid of kind $gridType', ({ gridType, style }) => {
  const builder = roomBuilder(gridType);
  const { grid } = builder;
  const middle = cellIndexOf(grid, 9, 8);
  const bare = roomBuilt([], { col: 3, row: 3, width: 13, height: 11 }, style, style.height, builder);
  const room = roomAt(builtOn(bare, grid), grid, middle)!;

  it('furnishes every kind of it on its own floor, no two things of it on one cell, and lights it', () => {
    for (const kind of style.kinds) {
      const fitted = [1, 2, 3].map((seed) => roomFitted(bare, room, style, kind, style.height, seed, builder));
      const things = fitted.find((one) => one !== null);
      expect([kind.id, things !== undefined]).toEqual([kind.id, true]);
      // The windows let into a room that looks out are of its walls, and no furniture of it.
      const added = things!.filter((thing) => !bare.includes(thing) && !builtKindOf(thing));
      expect(added.every(({ fitting }) => fitting)).toBe(true);
      expect([kind.id, added.some(({ look }) => look.light.enabled)]).toEqual([
        kind.id,
        style.lighting?.wall.length !== 0,
      ]);
      const ids = new Set(added.map(({ id }) => id));
      expect(ids.size).toBe(added.length);
      const street = streetSideOf(style, kind.id);
      const onStreet = [...(street?.stands ?? []).map(({ piece }) => piece), street?.porch];
      const isOut = ({ look }: SceneThing) =>
        onStreet.some((piece) => look.model.replace(/^(prop|aged)_/, '') === piece);
      for (const thing of added.filter((one) => one.lift === 0 && !isOut(one))) {
        const under = cellsUnderThing({ ...thing, turn: 0 }, grid);
        // What is built in under a window stands within the cells of the wall, which is thinner than they are.
        expect(under.some((cell) => room.cells.has(cell) || room.border.has(cell))).toBe(true);
      }
      expect(
        roomAt(
          builtOn(things!, grid),
          grid,
          [...room.cells].find((cell) => !builtOn(things!, grid).has(cell))!
        )
      ).not.toBeNull();
    }
  });
});

describe('a room of a house with mats, and one of a school', () => {
  const builder = roomBuilder();
  const { grid } = builder;
  const middle = cellIndexOf(grid, 9, 8);
  const fittedAs = (id: string, kindId: string) => {
    const style = roomStyleOf(id);
    const kind = style.kinds.find((one) => one.id === kindId)!;
    const bare = roomBuilt([], { col: 3, row: 3, width: 13, height: 11 }, style, style.height, builder);
    const room = roomAt(builtOn(bare, grid), grid, middle)!;
    return roomFitted(bare, room, style, kind, style.height, 1, builder)!.filter((thing) => !bare.includes(thing));
  };
  const named = (things: readonly SceneThing[], model: string) => things.filter(({ look }) => look.model === model);

  it('is lit by lamps of paper that stand on its floor and shine', () => {
    const things = fittedAs('mattedHouse', 'parlour');
    const lit = things.filter(({ look }) => look.light.enabled);
    expect(lit.length).toBeGreaterThan(1);
    expect(lit.every(({ look, lift }) => look.model === 'prop_andon' && lift === 0)).toBe(true);
    expect(named(things, 'prop_zataku')).toHaveLength(1);
  });

  it('sits a class in rows before its blackboard, all looking one way and the board the other', () => {
    const things = fittedAs('school', 'classroom');
    const desks = named(things, 'prop_schoolDesk');
    const [board] = named(things, 'prop_blackboard');
    const [lead] = named(things, 'prop_teacherDesk');
    expect(desks.length).toBeGreaterThan(8);
    const turnOf = (thing: SceneThing) => (thing.turn + Number(thing.look.modelTurn || 0)) % 360;
    expect(new Set(desks.map(turnOf)).size).toBe(1);
    expect(turnOf(lead)).toBe(turnOf(board));
    expect((turnOf(desks[0]) + 180) % 360).toBe(turnOf(board));
    const far = (thing: SceneThing) => Math.hypot(thing.x - board.x, thing.y - board.y);
    for (const desk of desks) expect(far(desk)).toBeGreaterThan(far(lead));
  });
});

describe('fitting out a room', () => {
  const builder = roomBuilder();
  const { grid } = builder;
  const style = roomStyleOf('stoneDungeon');
  const guard = style.kinds.find(({ id }) => id === 'guard')!;
  const box = { col: 3, row: 3, width: 11, height: 9 };
  const doorway = cellIndexOf(grid, 8, 3);
  const bare = openedAt(roomBuilt([], box, style, 2.5, builder), doorway, 'door', [cellIndexOf(grid, 7, 3)], builder);
  const room = roomAt(builtOn(bare, grid), grid, cellIndexOf(grid, 8, 7))!;
  const chest: SceneThing = {
    ...bundledThing(placeableModelOf('prop_treasureChest')!, '宝箱'),
    id: 'mine',
    x: 8.5,
    y: 7.5,
  };

  it('comes out the same for the same seed, and otherwise for another', () => {
    const told = (seed: number) =>
      JSON.stringify(roomFitted(bare, room, style, guard, 2.5, seed, builder)!.map(({ id: _id, ...thing }) => thing));
    expect(told(5)).toBe(told(5));
    expect(new Set([1, 2, 3, 4, 5].map(told)).size).toBeGreaterThan(1);
  });

  it('sets what it came with out anew, and leaves what was put there by hand, with nothing stood on it', () => {
    const mine = [...bare, chest];
    const first = roomFitted(mine, room, style, guard, 2.5, 1, builder)!;
    const second = roomFitted(first, room, style, guard, 2.5, 2, builder)!;
    expect(second).toContain(chest);
    const fittings = second.filter(({ fitting }) => fitting);
    expect(fittings.some((thing) => first.includes(thing))).toBe(false);
    const [under] = cellsUnderThing(chest, grid);
    expect(fittings.some((thing) => cellsUnderThing(thing, grid).includes(under))).toBe(false);
    expect(roomBared(second, room, grid)).toEqual(mine);
  });

  it('keeps the way in through a door clear', () => {
    const before = cellIndexOf(grid, 8, 4);
    for (let seed = 1; seed <= 20; seed++) {
      const fitted = roomFitted(bare, room, style, guard, 2.5, seed, builder)!;
      const standing = fitted.filter(({ fitting, lift, look }) => fitting && lift === 0 && look.height > 0.1);
      expect(standing.some((thing) => cellsUnderThing({ ...thing, turn: 0 }, grid).includes(before))).toBe(false);
    }
  });

  it('answers that nothing of the kind goes in a room too small for it', () => {
    const closet = roomBuilt([], { col: 1, row: 1, width: 3, height: 3 }, style, 2, builder);
    const small = roomAt(builtOn(closet, grid), grid, cellIndexOf(grid, 2, 2))!;
    const hall = style.kinds.find(({ id }) => id === 'hall')!;
    expect(roomFitted(closet, small, style, hall, 2, 1, builder)).toBeNull();
  });
});

describe.each([GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL])(
  'the lamps hung in a room, on a grid of kind %s',
  (type) => {
    it('hang on the face of its walls wherever those run, and not on what stands tall before them', () => {
      const builder = roomBuilder(type, 30, 20);
      const { grid } = builder;
      const box = { col: 4, row: 3, width: 7, height: 10 };
      for (const [styleId, kindId] of [
        ['shoppingStreet', 'bookshop'],
        ['shoppingStreet', 'greengrocer'],
        ['coffeeHouse', 'coffeeRoom'],
        ['snowHouse', 'living'],
      ]) {
        const style = roomStyleOf(styleId);
        const built = roomBuilt([], box, style, 2, builder);
        const room = roomAt(builtOn(built, grid), grid, cellIndexOf(grid, 6, 6))!;
        const kind = style.kinds.find(({ id }) => id === kindId)!;
        for (let seed = 1; seed <= 4; seed++) {
          const things = roomFitted(built, room, style, kind, 2, seed, builder)!;
          const lines = wallLinesIn(builtOn(things, grid), grid);
          const walls = [...room.border].map((cell) => lines.middleOf(cell));
          const [xs, ys] = [walls.map(({ x }) => x / grid.sizePx), walls.map(({ y }) => y / grid.sizePx)];
          const sides = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
          const lamps = things.filter(
            (thing) => thing.look.light.enabled && thing.lift >= 0.9 && thing.look.height < 0.6
          );
          expect(lamps.length).toBeGreaterThan(0);
          for (const lamp of lamps) {
            const off = [lamp.x, lamp.x, lamp.y, lamp.y].map((at, side) => Math.abs(at - sides[side]));
            expect(Math.min(...off)).toBeCloseTo(0.32, 1);
            const tall = things.filter((thing) => thing !== lamp && !builtKindOf(thing) && thing.look.height > 1.1);
            expect(tall.every((thing) => isApart(standOf(thing), standOf(lamp)))).toBe(true);
          }
        }
      }
    });
  }
);

describe.each([GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL])(
  'what hangs in the rooms of a mansion, on a grid of kind %s',
  (type) => {
    const builder = roomBuilder(type, 34, 24);
    const { grid } = builder;
    const style = roomStyleOf('mansion');
    const fittedAs = (id: string, seed = 2) => {
      const built = roomBuilt([], { col: 4, row: 3, width: 12, height: 12 }, style, 2, builder);
      const room = roomAt(builtOn(built, grid), grid, cellIndexOf(grid, 8, 8))!;
      const things = roomFitted(
        built,
        room,
        style,
        style.kinds.find((kind) => kind.id === id)!,
        2,
        seed,
        builder
      )!;
      const lines = wallLinesIn(builtOn(things, grid), grid);
      const walls = [...room.border].map((cell) => lines.middleOf(cell));
      const [xs, ys] = [walls.map(({ x }) => x / grid.sizePx), walls.map(({ y }) => y / grid.sizePx)];
      const sides = { w: Math.min(...xs), e: Math.max(...xs), n: Math.min(...ys), s: Math.max(...ys) };
      return { things, sides, named: (name: string) => things.filter(({ look }) => look.model === `prop_${name}`) };
    };

    it('is a light over the middle with nothing tall under it, and pictures flat on the walls clear of what stands there', () => {
      const { things, sides, named } = fittedAs('drawingRoom');
      const [light, ...more] = named('chandelier');
      expect(more).toEqual([]);
      expect(light.look.light.enabled).toBe(true);
      expect(Math.hypot(light.x - (sides.w + sides.e) / 2, light.y - (sides.n + sides.s) / 2)).toBeLessThan(2.5);
      const pictures = named('landscapePicture');
      expect(pictures.length).toBeGreaterThan(1);
      for (const picture of pictures) {
        const off = [picture.x - sides.w, sides.e - picture.x, picture.y - sides.n, sides.s - picture.y];
        expect(Math.min(...off)).toBeCloseTo(0.14 + picture.depth / 2, 2);
      }
      for (const hung of [light, ...pictures]) {
        const tall = things.filter(
          (one) => one !== hung && !builtKindOf(one) && one.lift + one.look.height > hung.lift
        );
        expect(tall.every((one) => isApart(standOf(one), standOf(hung)))).toBe(true);
      }
    });

    it('has the stair of a hall face its door, a way behind the head of it, and a porch over that door out of doors', () => {
      const { things, sides, named } = fittedAs('entranceHall');
      const [stair, ...more] = named('grandStair');
      expect(more).toEqual([]);
      expect(stair.turn).toBe(0);
      expect(stair.y - stair.depth / 2 - sides.n).toBeGreaterThan(1.1);
      expect(stair.x).toBeCloseTo((sides.w + sides.e) / 2, 1);
      const [porch] = named('portico');
      const door = things.find((thing) => builtKindOf(thing) === 'door')!;
      expect([porch.x, porch.turn]).toEqual([expect.closeTo(door.x, 2), 0]);
      expect(porch.y - porch.depth / 2).toBeGreaterThan(sides.s);
    });
  }
);

describe.each([GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL])(
  'the doors of a hospital on a grid of kind %s',
  (gridType) => {
    const builder = roomBuilder(gridType);
    const { grid } = builder;
    const style = roomStyleOf('derelictHospital');
    const at = (col: number, row: number) => cellIndexOf(grid, col, row);
    const roomOn = (things: readonly SceneThing[], cell: number) => roomAt(builtOn(things, grid), grid, cell)!;
    const fit = (things: readonly SceneThing[], cell: number, kindId: string) => {
      const kind = style.kinds.find(({ id }) => id === kindId)!;
      return roomFitted(things, roomOn(things, cell), style, kind, style.height, 1, builder)!;
    };
    const doorOn = (things: readonly SceneThing[], cell: number) => builtOn(things, grid).get(cell)!.thing.look.model;
    // A corridor, and a room past the wall along its north.
    const corridor = roomBuilt([], { col: 2, row: 10, width: 16, height: 5 }, style, 2, builder);
    const both = roomBuilt(corridor, { col: 2, row: 2, width: 12, height: 9 }, style, 2, builder);
    const door = at(8, 10);

    it('are those of an operating theatre where a room is one, hung before it was fitted out or after', () => {
      const hung = openedAt(both, door, 'door', [], builder);
      expect(doorOn(hung, door)).toBe('door_ward');
      const theatre = fit(hung, at(8, 6), 'theatre');
      expect(doorOn(theatre, door)).toBe('door_theatre');
      const after = openedAt(fit(both, at(8, 6), 'theatre'), door, 'door', [], builder);
      expect(doorOn(after, door)).toBe('door_theatre');
    });

    it('stay so as the corridor is fitted out, and are those of a ward again once the room is one', () => {
      const theatre = fit(openedAt(both, door, 'door', [], builder), at(8, 6), 'theatre');
      const along = fit(theatre, at(8, 12), 'hospitalCorridor');
      expect(doorOn(along, door)).toBe('door_theatre');
      expect(doorOn(fit(along, at(8, 6), 'ward'), door)).toBe('door_ward');
    });
  }
);
