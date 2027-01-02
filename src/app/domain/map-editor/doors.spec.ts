import {
  cellUnder,
  doorInHand,
  doorKindOf,
  doorMirroredTo,
  doorRehung,
  doorTurnedRound,
  hungAcross,
} from '@axe/domain/map-editor/doors';
import {
  doorCarried,
  doorHungIn,
  doorKindAt,
  hungIn,
  openedAt,
  roomBuilt,
  roomRestyled,
} from '@axe/domain/map-editor/room-making';
import { roomStyleOf } from '@axe/domain/map-editor/room-styles';
import { builtOn, roomAt } from '@axe/domain/map-editor/rooms';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { bundledThing, isWallDoor } from '@axe/domain/map-editor/thing-catalogue';
import { besideCell } from '@axe/domain/tabletop/cell-sides';
import { DOOR_KINDS, DOOR_MODELS, DOORS_THICK } from '@axe/domain/tabletop/dungeon/furnishing-models';
import { cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { placeableModelOf } from '@axe/domain/tabletop/placeable-models';
import { DoorStyle } from '@axe/domain/tabletop/terrain';
import { roomBuilder } from '@axe/testing/room-builder';

const STONE = roomStyleOf('stoneDungeon');
const HOUSE = roomStyleOf('timberHouse');
const BOX = { col: 4, row: 3, width: 7, height: 6 };
const HATCH = doorInHand('door_pressure', 'ハッチ', 'hatch-face');

describe('doors', () => {
  const builder = roomBuilder();
  const { grid } = builder;
  const at = (col: number, row: number) => cellIndexOf(grid, col, row);
  const room = roomBuilt([], BOX, STONE, 2.5, builder);
  const [across, down] = [at(7, 3), at(4, 5)];
  const beside = (cell: number) => besideCell(grid, cell).filter((one) => one >= 0);
  const doorIn = (things: readonly SceneThing[], cell: number) => builtOn(things, grid).get(cell)!.thing;

  it('hangs a door of every kind where one is asked for, drawn as itself, and tells which it is', () => {
    for (const kind of DOOR_KINDS) {
      const things = openedAt(room, down, 'door', beside(down), builder, kind);
      expect(doorKindAt(builtOn(things, grid), down)).toBe(kind);
      expect(doorIn(things, down)).toMatchObject({
        ...{ width: DOORS_THICK[kind] ?? 0.25, depth: 1, turn: 0 },
        look: { model: DOOR_MODELS[kind], modelTurn: '90', height: 2.5, images: { wall: kind } },
      });
    }
    const own = openedAt(room, down, 'door', beside(down), builder);
    expect(doorKindAt(builtOn(own, grid), down)).toBeNull();
    expect(doorKindAt(builtOn(room, grid), down)).toBeUndefined();
  });

  it('is gone and seen through where there is no leaf in it, and by nobody through one that has', () => {
    const looks = (['door_templeway', 'door_temple'] as const).map(
      (kind) => doorIn(openedAt(room, down, 'door', beside(down), builder, kind), down).look
    );
    expect(looks).toMatchObject([
      { passage: 'open', blocksSight: false, blocksLight: false },
      { blocksSight: true, blocksLight: true },
    ]);
    expect(looks[1].passage ?? '').not.toBe('open');
  });

  it('is as thick as it is made for its walls, put in place of a thinner one as well', () => {
    for (const cell of [across, down]) {
      const thin = openedAt(room, cell, 'door', beside(cell), builder, 'door_wood');
      const thick = doorIn(openedAt(thin, cell, 'door', beside(cell), builder, 'door_horseshoe'), cell);
      expect([thick.width, thick.depth].sort()).toEqual([DOORS_THICK.door_horseshoe, 1]);
    }
  });

  it('puts another door in place of one, standing as it stood and locked and open as it was', () => {
    const hung = openedAt(room, across, 'door', beside(across), builder, 'door_wood');
    const was = doorIn(hung, across);
    const worked = hung.map((thing) =>
      thing === was ? { ...doorTurnedRound(was), look: { ...was.look, doorOpen: true, doorLocked: true } } : thing
    );
    const again = openedAt(worked, across, 'door', beside(across), builder, 'door_iris');
    expect(doorIn(again, across)).toMatchObject({
      ...{ id: was.id, turn: 180, width: 1, depth: 0.25 },
      look: { model: 'door_iris', doorStyle: 'slide', doorOpen: true, doorLocked: true, height: 2.5 },
    });
    expect(again).toHaveLength(worked.length);
  });

  it('cuts a wall open for a door off the shelf, as tall as the wall, whichever way round it was held', () => {
    const things = doorHungIn(room, across, HATCH, builder)!;
    expect(doorIn(things, across)).toMatchObject({ x: 7.5, y: 3.5, turn: 0, look: { name: 'ハッチ', height: 2.5 } });
    expect(roomAt(builtOn(things, grid), grid, at(7, 5))).not.toBeNull();

    const round = doorHungIn(room, down, { ...HATCH, turn: 270 }, builder)!;
    expect(doorIn(round, down)).toMatchObject({ turn: 180, depth: 1, look: { modelTurn: '90' } });
    expect(hungIn(builtOn(room, grid), down, 270, grid)).toEqual({ turn: 270, isRound: true });
    expect(doorHungIn(room, at(7, 5), HATCH, builder)).toBeNull();
  });

  it('keeps a wall held in place held where a door is hung in it, and takes over what a door there was', () => {
    const pinned = room.map((thing) => ({ ...thing, pinned: true as const }));
    const first = doorHungIn(pinned, across, HATCH, builder)!;
    expect(first.every(({ pinned: held }) => held)).toBe(true);
    const locked = first.map((thing) =>
      thing === doorIn(first, across) ? { ...thing, look: { ...thing.look, doorLocked: true } } : thing
    );
    const over = doorHungIn(locked, across, doorInHand('door_segment', 'シャッター', 'face'), builder)!;
    expect(over).toHaveLength(locked.length);
    expect(doorIn(over, across).id).toBe(doorIn(first, across).id);
    expect(doorIn(over, across).look).toMatchObject({ model: 'door_segment', doorLocked: true, height: 2.5 });
  });

  it('leaves a door chosen for a doorway there as its room is built again in another style, and changes the others', () => {
    let things = roomBuilt([], BOX, HOUSE, 2, builder);
    const [chosen, plain] = [at(6, 3), at(8, 3)];
    things = openedAt(things, chosen, 'door', beside(chosen), builder, 'door_bulkhead');
    things = openedAt(things, plain, 'door', beside(plain), builder);
    expect(doorIn(things, plain).look.model).toBe('door_wood');
    const again = roomRestyled(things, roomAt(builtOn(things, grid), grid, at(7, 5))!, STONE, 3, builder);
    expect(doorIn(again, chosen).look).toMatchObject({ model: 'door_bulkhead', height: 3 });
    expect(doorIn(again, plain).look.model).toBe(STONE.wall);
  });

  it('leaves a door opening to the side it was turned to, the very door it was, as its room is built again', () => {
    const hung = openedAt(room, across, 'door', beside(across), builder, 'door_pressure');
    const was = doorIn(hung, across);
    const locked = { ...doorTurnedRound(was), look: { ...was.look, doorLocked: true } };
    const things = hung.map((thing) => (thing === was ? locked : thing));
    for (const style of [STONE, roomStyleOf('starship')]) {
      const again = roomRestyled(things, roomAt(builtOn(things, grid), grid, at(7, 5))!, style, 3, builder);
      expect(doorIn(again, across)).toMatchObject({ id: was.id, turn: 180, look: { doorLocked: true, height: 3 } });
    }
  });

  describe('a door carried off', () => {
    const hung = openedAt(room, across, 'door', beside(across), builder, 'door_pressure');
    const door = { ...doorTurnedRound(doorIn(hung, across)), group: 'g' };
    const things = hung.map((thing) => (thing.id === door.id ? door : thing));
    const free = { ...door, x: 7.5, y: 5.5 };
    const wholeRoom = (all: readonly SceneThing[]) => roomAt(builtOn(all, grid), grid, at(7, 5))!.cells.size;

    it('hangs in the wall it comes to, the very door it was, and closes the wall behind it', () => {
      const there = doorCarried(things, door, { cell: down, free }, builder)!;
      expect(builtOn(there, grid).get(across)!.kind).toBe('wall');
      expect(doorIn(there, down)).toMatchObject({ id: door.id, group: 'g', width: 0.25, depth: 1 });
      expect(wholeRoom(there)).toBe(wholeRoom(room));
      expect(there.filter(({ look }) => look.doorStyle !== DoorStyle.NONE)).toHaveLength(1);
    });

    it('stands free over bare ground, comes home as it was, and is put in place of no other door', () => {
      const out = doorCarried(things, door, { cell: null, free }, builder)!;
      expect(builtOn(out, grid).get(across)!.kind).toBe('wall');
      expect(out).toContain(free);
      expect(doorCarried(things, door, { cell: across, free }, builder)).toEqual(things);
      const two = openedAt(things, down, 'door', beside(down), builder, 'door_iris');
      expect(doorCarried(two, door, { cell: down, free }, builder)).toBeNull();
    });
  });

  it('turns the model of a door hinged at its other end with it, and leaves one of its walls to them', () => {
    const wood = doorIn(openedAt(room, down, 'door', beside(down), builder, 'door_wood'), down);
    expect(doorMirroredTo(wood, true).look).toMatchObject({ doorMirrored: true, modelTurn: '270' });
    expect(doorMirroredTo(doorMirroredTo(wood, true), false).look).toEqual(wood.look);
    const own = doorIn(openedAt(room, down, 'door', beside(down), builder), down);
    expect(doorMirroredTo(own, true).look).toEqual({ ...own.look, doorMirrored: true });
    expect(doorRehung(own, HATCH.look).look).toMatchObject({ model: 'door_pressure', modelTurn: '90', height: 2.5 });
  });

  it('hangs a door in a wall and a lid in none, though the lid opens and shuts as well', () => {
    const lid = bundledThing(placeableModelOf('prop_floorHatch')!, '床のハッチ');
    expect(lid.look).toMatchObject({ doorStyle: DoorStyle.LIFT, blocksClimb: false, blocksSight: false });
    expect([HATCH, lid].map(isWallDoor)).toEqual([true, false]);
    expect(doorKindOf(lid.look)).toBeNull();
    const onFloor = { ...lid, id: 'lid', x: 7.5, y: 5.5 };
    expect(builtOn([...room, onFloor], grid)).toEqual(builtOn(room, grid));
    expect(cellUnder({ x: 7.2, y: 3.9 }, grid)).toBe(across);
  });

  it.each([GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL])(
    'hangs a door along a wall on hexes of kind %s as it is shown held over it',
    (gridType) => {
      const hexes = roomBuilder(gridType);
      const house = roomBuilt([], BOX, STONE, 2, hexes);
      for (const [cell, { kind }] of builtOn(house, hexes.grid)) {
        expect(kind).toBe('wall');
        for (const held of [0, 180]) {
          const shown = hungIn(builtOn(house, hexes.grid), cell, held, hexes.grid)!;
          const door = builtOn(doorHungIn(house, cell, { ...HATCH, turn: held }, hexes)!, hexes.grid).get(cell)!.thing;
          expect((door.turn + (Number(door.look.modelTurn) || 0)) % 360).toBe(shown.turn);
          const off = Math.abs(((shown.turn - held + 540) % 360) - 180);
          expect(off).toBeLessThanOrEqual(90);
        }
      }
    }
  );

  it('hangs a door the way round nearer to how it is held', () => {
    expect([0, 80, 100, 180, 260, 280].map((held) => hungAcross(0, held, grid).turn)).toEqual([0, 0, 180, 180, 180, 0]);
  });
});
