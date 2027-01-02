import { isStepsTo } from '@axe/domain/map-editor/doorsteps';
import { withDoorwaysKept } from '@axe/domain/map-editor/doorways';
import { layRoomFloor } from '@axe/domain/map-editor/room-floor';
import { openedAt, roomBuilt, roomMoved, wallOfStyle, wallsOver } from '@axe/domain/map-editor/room-making';
import { stoodOnFeet, wallsStanding } from '@axe/domain/map-editor/room-rise';
import { roomStyleOf } from '@axe/domain/map-editor/room-styles';
import { builtOn, cellsOfBox, roomAt, wallLinesIn } from '@axe/domain/map-editor/rooms';
import { createScene, type MapScene } from '@axe/domain/map-editor/scene';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { bundledNameOf, bundledThing } from '@axe/domain/map-editor/thing-catalogue';
import { besideCell } from '@axe/domain/tabletop/cell-sides';
import { cellCenterOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { placeableModelOf } from '@axe/domain/tabletop/placeable-models';
import { roomBuilder } from '@axe/testing/room-builder';

const FILL = { type: 'texture', textureId: 'raw_planks', scale: 1, rotation: 0 } as const;

describe.each([GridType.SQUARE, GridType.HEX_VERTICAL])(
  'the ways through the walls of a house, on a grid of kind %s',
  (type) => {
    const builder = roomBuilder(type, 24, 18);
    const { grid } = builder;
    const placing = { ...builder, nameOf: ({ id }: { id: string }) => id };
    const at = (col: number, row: number) => cellIndexOf(grid, col, row);
    const spotOf = (cell: number) => {
      const { x, y } = cellCenterOf(grid, cell);
      return { x: x / grid.sizePx, y: y / grid.sizePx };
    };
    /** A house of logs of a room over a cellar to the north, and a porch on the ground to the south of it. */
    const houseOf = (styleId = 'snowHouse'): MapScene => {
      const scene = createScene(24, 18, 50, type);
      const style = roomStyleOf(styleId);
      const [upper, porch] = [
        { col: 3, row: 2, width: 9, height: 6 },
        { col: 3, row: 7, width: 9, height: 6 },
      ];
      scene.things = roomBuilt(roomBuilt([], upper, style, 2, builder), porch, style, 2, builder);
      layRoomFloor(scene, cellsOfBox(upper, grid, style.wall).inside, FILL, 'floor', grid, 0.5);
      layRoomFloor(scene, cellsOfBox(porch, grid, style.wall).inside, FILL, 'floor', grid);
      return scene;
    };
    const changed = (scene: MapScene, things: readonly SceneThing[]): MapScene => {
      const was = wallsStanding(scene, grid);
      const stood = { ...scene, things: stoodOnFeet({ ...scene, things }, was, {}, builder) };
      return { ...stood, things: withDoorwaysKept(stood, was, placing) };
    };
    const opened = (scene: MapScene, cell: number, opening: 'door' | 'wall' | 'window') => {
      const beside = besideCell(grid, cell).filter((near) => near >= 0);
      return changed(scene, openedAt(scene.things ?? [], cell, opening, beside, builder));
    };
    const stepsIn = ({ things = [] }: MapScene) =>
      things.filter(({ look }) => bundledNameOf(look.model) === 'prop_porchSteps');

    it('have steps laid before a door up to a higher floor, on the side of the lower, and taken away with it', () => {
      const between = at(7, 7);
      const hung = opened(houseOf(), between, 'door');
      const [steps, ...more] = stepsIn(hung);
      expect(more).toEqual([]);
      const door = spotOf(between);
      expect(steps.y).toBeGreaterThan(door.y + 0.3);
      expect(Math.abs(steps.x - door.x)).toBeLessThan(0.01);
      expect(steps.turn).toBe(0);
      expect(steps.look.height).toBeCloseTo(placeableModelOf('prop_porchSteps')!.made.tall, 2);
      expect(stepsIn(opened(hung, between, 'wall'))).toEqual([]);
      const held = {
        ...hung,
        things: hung.things!.map((one) => (one === steps ? { ...one, pinned: true as const } : one)),
      };
      expect(stepsIn(opened(held, between, 'wall'))).toHaveLength(1);
    });

    it('have none before a door from the porch out to the ground, nor in a house that has none', () => {
      expect(stepsIn(opened(houseOf(), at(7, 12), 'door'))).toEqual([]);
      expect(stepsIn(opened(houseOf('mattedHouse'), at(7, 7), 'door'))).toEqual([]);
    });

    it('have the outer side of a door turned out of doors as a room comes to lie before it, but for one held in place', () => {
      const style = roomStyleOf('mansion');
      const wall = wallsOver(
        Array.from({ length: 9 }, (_, one) => at(3 + one, 7)),
        wallOfStyle(style, builder),
        builder
      );
      const bare: MapScene = { ...createScene(24, 18, 50, type), things: wall };
      const doorOf = ({ things = [] }: MapScene) => things.find(({ look }) => look.doorStyle !== 'none')!;
      const turnsBy = (row: number, pinned?: true) => {
        const hung = opened(bare, at(7, 7), 'door');
        const told = { ...hung, things: hung.things!.map((one) => (one === doorOf(hung) ? { ...one, pinned } : one)) };
        const box = { col: 3, row, width: 9, height: 6 };
        return [doorOf(told).turn, doorOf(changed(told, roomBuilt(told.things, box, style, 2, builder))).turn];
      };
      const isTurned = ([was, now]: number[]) => was !== now;
      const turned = [2, 7].map((row) => isTurned(turnsBy(row)));
      expect([...turned].sort()).toEqual([false, true]);
      expect([2, 7].map((row) => isTurned(turnsBy(row, true)))).toEqual([false, false]);
    });

    it('have their steps go along with a room that is moved', () => {
      const scene = opened(houseOf(), at(7, 2), 'door');
      const [steps] = stepsIn(scene);
      expect(steps.turn).toBe(180);
      const room = roomAt(builtOn(scene.things!, grid), grid, at(7, 5))!;
      const moved = roomMoved(scene.things!, room, 2, 0, builder)!;
      const [now] = stepsIn({ ...scene, things: moved.things });
      expect(now.x).toBeGreaterThan(steps.x + 1);
      const doors = moved.things.filter(({ look }) => look.doorStyle !== 'none');
      expect(doors.some((door) => isStepsTo(now, door))).toBe(true);
    });

    it('have a lamp that hung where one is opened hang beside it instead', () => {
      const scene = houseOf();
      const [cell, beside] = [at(7, 7), spotOf(at(7, 7))];
      const made = bundledThing(placeableModelOf('prop_andon')!, 'lamp');
      const lamp: SceneThing = { ...made, id: 'lamp', x: beside.x, y: beside.y + 0.3, turn: 0, lift: 1, fitting: true };
      const own: SceneThing = { ...lamp, id: 'own', fitting: undefined };
      const hung = opened({ ...scene, things: [...scene.things!, lamp, own] }, cell, 'window');
      const now = hung.things!.find(({ id }) => id === 'lamp')!;
      expect(Math.abs(now.x - lamp.x)).toBeGreaterThan(0.8);
      expect(hung.things!.find(({ id }) => id === 'own')).toMatchObject({ x: own.x, y: own.y });
    });

    it('have the furniture of a room moved along the wall from before a door, and what was put there by hand left', () => {
      const scene = houseOf();
      const cell = at(7, 7);
      const door = spotOf(cell);
      const made = bundledThing(placeableModelOf('prop_cupboard')!, 'cupboard');
      const shelf: SceneThing = { ...made, id: 'shelf', x: door.x, y: door.y + 1, turn: 0, fitting: true };
      const own: SceneThing = { ...shelf, id: 'own', fitting: undefined };
      const shelfIn = (told: SceneThing) => {
        const things = opened({ ...scene, things: [...scene.things!, told] }, cell, 'door').things!;
        return things.find(({ id }) => id === told.id)!;
      };
      const now = shelfIn(shelf);
      expect(Math.abs(now.x - door.x)).toBeGreaterThan(0.45 + made.width / 2 - 0.01);
      expect(Math.abs(now.x - door.x)).toBeLessThan(3);
      expect([now.y, now.turn]).toEqual([shelf.y, shelf.turn]);
      expect(shelfIn(own)).toMatchObject({ x: own.x, y: own.y });
    });

    it('have what stands right against the wall moved from before a door as well, in a room and out of doors', () => {
      const scene = houseOf();
      const made = bundledThing(placeableModelOf('prop_paperbackShelf')!, 'shelf');
      const near = 0.15 + made.depth / 2;
      expect(near).toBeLessThan(0.5);
      const moved = [
        { cell: at(7, 7), side: 1, turn: 0 },
        { cell: at(7, 7), side: -1, turn: 180 },
        { cell: at(7, 12), side: 1, turn: 0 },
      ].map(({ cell, side, turn }) => {
        const door = wallLinesIn(builtOn(scene.things!, grid), grid).middleOf(cell);
        const [x, y] = [door.x / grid.sizePx, door.y / grid.sizePx + side * near];
        const shelf: SceneThing = { ...made, id: 'shelf', x, y, turn, fitting: true };
        const { things = [] } = opened({ ...scene, things: [...scene.things!, shelf] }, cell, 'door');
        const now = things.find(({ id }) => id === 'shelf')!;
        return [Math.abs(now.x - x) > 0.45 + made.width / 2 - 0.01, Math.abs(now.x - x) < 3, now.y === y];
      });
      expect(moved).toEqual(moved.map(() => [true, true, true]));
    });
  }
);
