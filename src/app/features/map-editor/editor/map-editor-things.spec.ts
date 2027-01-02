import { TestBed } from '@angular/core/testing';
import { doorInHand } from '@axe/domain/map-editor/doors';
import { layRoomFloor } from '@axe/domain/map-editor/room-floor';
import { groundLiftOfThing, sceneGroundOf } from '@axe/domain/map-editor/scene-world';
import { bundledThing } from '@axe/domain/map-editor/thing-catalogue';
import { SHELF_THINGS, thingOffShelf } from '@axe/domain/map-editor/thing-shelves';
import { cellGridOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { placeableModelOf } from '@axe/domain/tabletop/placeable-models';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import { MapEditorThings } from '@axe/features/map-editor/editor/map-editor-things';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('MapEditorThings', () => {
  let state: MapEditorState;
  let things: MapEditorThings;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS, MapEditorState, MapEditorThings] });
    state = TestBed.inject(MapEditorState);
    things = TestBed.inject(MapEditorThings);
    state.newScene(20, 15, 50, 'transparent');
  });

  function setDown(model: string, x: number, y: number): string {
    things.hold(bundledThing(placeableModelOf(model)!, model));
    things.bring({ x, y });
    expect(things.setDown()).toBe(true);
    things.hold(null);
    return things.all().at(-1)!.id;
  }

  const places = () => things.all().map(({ x, y }) => [x, y]);

  it('sets down what is held where the map is pressed, again and again, one step of the history each', () => {
    things.hold(bundledThing(placeableModelOf('tree_oak')!, 'オーク'));
    things.bring({ x: 4.2, y: 3.8 });
    things.setDown();
    things.bring({ x: 9.1, y: 3.8 });
    things.setDown();

    expect(places()).toEqual([
      [4, 4],
      [9, 4],
    ]);
    expect(things.picked().map(({ x }) => x)).toEqual([9]);
    expect(things.inHand()?.look.name).toBe('オーク');
    state.undo();
    expect(places()).toEqual([[4, 4]]);
    expect(things.picked()).toEqual([]);
  });

  it('sets nothing down off the board, or with nothing in hand', () => {
    expect(things.setDown()).toBe(false);
    things.hold(bundledThing(placeableModelOf('tree_oak')!, 'オーク'));
    things.bring({ x: -1, y: 3 });

    expect(things.inHandAt()).toBeNull();
    expect(things.setDown()).toBe(false);
    expect(state.canUndo()).toBe(false);
  });

  it('stands a bookshelf with its back to the wall it is let go beside, unless the hand is free', () => {
    setDown('stone_room_wall', 5.5, 4.5);
    const shelf = bundledThing(placeableModelOf('prop_bookshelf')!, '本棚');
    things.hold(shelf);

    things.bring({ x: 5.5, y: 5.6 });
    const stand = things.inHandAt()!;
    expect(stand.turn).toBe(0);
    expect(stand.y - shelf.depth / 2).toBeCloseTo(4.72, 6);

    things.bring({ x: 5.53, y: 5.61 }, true);
    expect(things.inHandAt()).toEqual({ x: 5.53, y: 5.61, turn: 0 });
  });

  it('hangs a door in the wall it is let go over, one at a press however things are laid, and sets it on bare ground', () => {
    const [x, y] = [5.5, 4.5];
    for (const col of [4.5, 5.5, 6.5]) setDown('stone_room_wall', col, y);
    const walls = things.all().length;
    things.hold(doorInHand('door_bulkhead', '隔壁扉', 'face'));
    things.laying.set('row');
    things.bring({ x: x + 0.3, y: y - 0.4 });
    expect(things.inHandAt()).toEqual({ x, y, turn: 0 });
    things.beginStroke({ x: x + 0.3, y: y - 0.4 }, false);
    things.strokeTo({ x: 9, y });
    things.endStroke();

    expect(things.all()).toHaveLength(walls);
    const [door] = things.picked();
    expect(door).toMatchObject({ x, y, look: { model: 'door_bulkhead' } });
    expect(things.isOfWall(door)).toBe(true);
    state.undo();
    expect(things.all().every(({ look }) => look.doorStyle === 'none')).toBe(true);

    things.laying.set('one');
    things.bring({ x, y }, true);
    expect(things.setDown()).toBe(true);
    expect(things.all()).toHaveLength(walls + 1);
    expect(things.isOfWall(things.all().at(-1)!)).toBe(false);
  });

  it('carries a door from wall to wall as one step, and puts all back where the carrying is called off', () => {
    for (const col of [4.5, 5.5, 6.5]) setDown('stone_room_wall', col, 4.5);
    things.hold(doorInHand('door_iris', '絞り', 'face'));
    things.bring({ x: 4.5, y: 4.5 });
    things.setDown();
    things.hold(null);
    const before = things.all();
    const [door] = before.filter(({ look }) => look.model === 'door_iris');
    const doors = () => things.all().filter(({ look }) => look.model === 'door_iris');

    things.pick([door.id]);
    things.takeHold({ x: 4.5, y: 4.5 });
    things.carry({ x: 6.4, y: 4.7 });
    expect(doors()).toMatchObject([{ id: door.id, x: 6.5, y: 4.5 }]);
    expect(things.all()).toHaveLength(before.length);
    things.putBack();
    expect(things.all()).toEqual(before);

    things.takeHold({ x: 4.5, y: 4.5 });
    things.carry({ x: 5.5, y: 4.5 });
    things.carry({ x: 6.5, y: 4.5 });
    expect(things.letGo()).toBe(true);
    expect(things.picked().map(({ id }) => id)).toEqual([door.id]);
    state.undo();
    expect(doors()).toMatchObject([{ x: 4.5, y: 4.5 }]);
  });

  it('hangs a door in the outer wall of a house with floors on posts at the height of the floor, and has the wall whole again behind it', () => {
    const { cols, rows, cellPx, gridType } = state.current;
    const grid = cellGridOf(cols, rows, cellPx, gridType);
    const cells = [3, 4, 5, 6].flatMap((col) => [2, 3, 4].map((row) => cellIndexOf(grid, col, row)));
    for (const col of [3.5, 4.5, 5.5, 6.5]) setDown('stone_room_wall', col, 5.5);
    const tall = things.all().map((wall) => ({ ...wall, look: { ...wall.look, height: 2.5 } }));
    state.applyCommitted((scene) => {
      scene.things = tall;
      layRoomFloor(scene, cells, { type: 'solid', color: '#786' }, 'floor', grid, 0.5);
    });
    const standing = (x: number) => {
      const thing = things.all().find((one) => one.x === x && one.y === 5.5)!;
      const foot = groundLiftOfThing(thing, sceneGroundOf(state.current)) + thing.lift;
      return [thing.look.doorStyle !== 'none', foot, foot + thing.look.height];
    };
    things.hold(doorInHand('door_wood', '木の扉', 'face'));
    things.bring({ x: 4.5, y: 5.5 });
    things.setDown();
    things.hold(null);
    expect([standing(4.5), standing(5.5)]).toEqual([
      [true, 0.5, 2.5],
      [false, 0, 2.5],
    ]);

    things.takeHold({ x: 4.5, y: 5.5 });
    things.carry({ x: 5.5, y: 5.5 });
    things.letGo();
    expect([standing(4.5), standing(5.5)]).toEqual([
      [false, 0, 2.5],
      [true, 0.5, 2.5],
    ]);
  });

  it('shows a door turned in the hand as it would hang in the wall under it', () => {
    setDown('stone_room_wall', 5.5, 4.5);
    things.hold(doorInHand('door_pressure', 'ハッチ', 'face'));
    things.bring({ x: 5.5, y: 4.5 });
    things.turn(45);
    expect(things.inHandAt()!.turn).toBe(0);
    things.turn(90);
    expect(things.inHandAt()!.turn).toBe(180);
    things.setDown();
    expect(things.all()[0].turn).toBe(180);
  });

  it('swaps a door for another where it hangs, as tall and as locked as it was', () => {
    setDown('stone_room_wall', 5.5, 4.5);
    things.hold(doorInHand('door_wood', '板戸', 'face'));
    things.bring({ x: 5.5, y: 4.5 });
    things.setDown();
    things.change((picked) => picked.map((one) => ({ ...one, look: { ...one.look, doorLocked: true, height: 3 } })));
    things.swapFor(doorInHand('door_iris', '絞り', 'face'));
    expect(things.all()).toHaveLength(1);
    expect(things.all()[0]).toMatchObject({
      x: 5.5,
      y: 4.5,
      look: { model: 'door_iris', doorLocked: true, height: 3 },
    });
  });

  it('stands a bookshelf a generated room had turned within its cell with its back to the wall it is carried to', () => {
    setDown('stone_room_wall', 5.5, 4.5);
    const id = setDown('prop_bookshelf', 9.5, 8.5);
    things.change((picked) => picked.map((one) => ({ ...one, look: { ...one.look, modelTurn: '90' } })));
    things.pick([id]);
    things.takeHold({ x: 9.5, y: 8.5 });
    things.carry({ x: 5.5, y: 5.6 });
    things.letGo();
    const [shelf] = things.picked();
    expect(shelf).toMatchObject({ turn: 0, look: { modelTurn: '' } });

    things.change((picked) => picked.map((one) => ({ ...one, look: { ...one.look, modelTurn: '270' } })));
    things.swapFor(bundledThing(placeableModelOf('prop_wardrobe')!, '衣装棚'));
    expect(things.picked()[0]).toMatchObject({ turn: 270, look: { modelTurn: '', name: '衣装棚' } });
  });

  it('carries one thing as it would be let go, as a single step however far it goes', () => {
    const id = setDown('prop_barrel', 3, 3);
    things.pick([id]);

    things.takeHold({ x: 3, y: 3 });
    for (const x of [3.05, 5, 8, 11.3]) things.carry({ x, y: 3 });
    expect(things.letGo()).toBe(true);

    expect(places()).toEqual([[11.5, 3]]);
    state.undo();
    expect(places()).toEqual([[3, 3]]);
    state.redo();
    expect(places()).toEqual([[11.5, 3]]);
  });

  it('moves nothing for a press alone, and puts a thing back where the carrying is called off', () => {
    things.pick([setDown('prop_barrel', 3, 3)]);
    things.takeHold({ x: 3, y: 3 });
    things.carry({ x: 3.05, y: 3.05 });
    expect(things.letGo()).toBe(false);

    things.takeHold({ x: 3, y: 3 });
    things.carry({ x: 9, y: 9 });
    things.putBack();

    expect(places()).toEqual([[3, 3]]);
    expect(things.letGo()).toBe(false);
  });

  it('carries several together as they stand to one another', () => {
    const ids = [setDown('prop_barrel', 3, 3), setDown('prop_crate', 4.5, 3)];
    things.pick(ids);

    things.takeHold({ x: 3, y: 3 });
    things.carry({ x: 6.2, y: 4.1 });
    things.letGo();

    expect(places()).toEqual([
      [6, 4],
      [7.5, 4],
    ]);
  });

  it('picks more with a hand that adds, takes one away again, and picks a group whole', () => {
    const [a, b, c] = [setDown('prop_barrel', 3, 3), setDown('prop_crate', 5, 3), setDown('prop_crate', 9, 9)];
    things.pick([a]);
    things.pick([b], true);
    expect(things.picked().length).toBe(2);
    things.toggleGroup();
    expect(things.isGrouped()).toBe(true);

    things.pick([c]);
    things.pick([a], true);
    expect(things.picked().length).toBe(3);
    things.pick([b], true);
    expect(things.picked().map(({ id }) => id)).toEqual([c]);

    things.pick([a]);
    things.toggleGroup();
    expect(things.isGrouped()).toBe(false);
    things.pick([a]);
    expect(things.picked().length).toBe(1);
  });

  it('picks what a box holds, along with what was picked before it', () => {
    const [a, b, c] = [setDown('prop_barrel', 3, 3), setDown('prop_crate', 5, 3), setDown('prop_crate', 9, 9)];

    things.pickWithin({ x: 2, y: 2 }, { x: 6, y: 4 });
    expect(things.picked().map(({ id }) => id)).toEqual([a, b]);
    things.pick([c]);
    things.pickWithin({ x: 4, y: 2 }, { x: 6, y: 4 }, things.pickedNow());
    expect(things.picked().map(({ id }) => id)).toEqual([b, c]);
  });

  it('turns, sizes, copies, nudges and takes away the things picked, each as a step to be undone', () => {
    things.pick([setDown('prop_crate', 3, 3)]);
    const before = things.all()[0];

    things.turn(45);
    things.resize(2);
    things.nudge(0.25, 0);
    expect(things.all()[0]).toMatchObject({ turn: 45, width: before.width * 2, x: 3.25 });
    things.copy();
    expect(things.picked().map(({ x, y }) => [x, y])).toEqual([[4.25, 3.5]]);
    expect(things.remove()).toBe(true);
    expect(things.remove()).toBe(false);
    expect(places()).toEqual([[3.25, 3]]);

    for (let step = 0; step < 5; step++) state.undo();
    expect(things.all()).toEqual([before]);
  });

  it('turns and sizes what is held before it is set down', () => {
    things.hold(bundledThing(placeableModelOf('prop_crate')!, '木箱'));
    things.bring({ x: 3, y: 3 });
    const { width } = things.inHand()!;

    things.turn(-15);
    things.resize(1.5);
    things.setDown();

    expect(things.all()[0]).toMatchObject({ turn: 345, width: width * 1.5 });
  });

  it('turns a thing to face where the hand points, by whole steps unless it is free', () => {
    things.pick([setDown('prop_crate', 5, 5)]);

    things.face({ x: 1, y: 5.2 });
    expect(things.picked()[0].turn).toBe(90);
    things.face({ x: 1, y: 5.2 }, true);
    expect(things.picked()[0].turn).toBeCloseTo(87.14, 1);
    expect(things.letGo()).toBe(true);
    state.undo();
    expect(things.all()[0].turn).toBe(0);
  });

  it('holds a thing where it stands once it is pinned: picked, but neither moved, turned, sized nor taken away', () => {
    const crate = setDown('prop_crate', 4.5, 4.5);
    setDown('prop_barrel', 8.5, 4.5);
    things.pick([crate]);
    things.pin(true);
    expect(things.arePinned()).toBe(true);
    const steps = () => JSON.stringify(things.all());
    const before = steps();

    things.nudge(1, 0);
    things.turn(45);
    things.resize(2);
    expect(things.remove()).toBe(false);
    things.takeHold({ x: 4.5, y: 4.5 });
    things.carry({ x: 9, y: 9 });
    things.letGo();
    expect(steps()).toBe(before);

    things.pickAll();
    expect(things.picked().map(({ look }) => look.name)).toEqual(['prop_barrel']);
    things.pick([crate], true);
    expect(things.arePinned()).toBeNull();
    things.remove();
    expect(things.all().map(({ id }) => id)).toEqual([crate]);
    things.pin(false);
    things.copy();
    expect(things.all().some(({ pinned }) => pinned)).toBe(false);
  });

  it('puts things out of sight and of reach, without taking them off the map', () => {
    const crate = setDown('prop_crate', 4.5, 4.5);
    things.hide([things.all()[0]], true);

    expect(things.picked()).toEqual([]);
    expect(things.seen()).toEqual([]);
    expect(things.at({ x: 4.5, y: 4.5 })).toBeNull();
    things.pickAll();
    expect(things.picked()).toEqual([]);
    expect(things.all()).toHaveLength(1);
    things.hide([things.all()[0]], false);
    expect(things.at({ x: 4.5, y: 4.5 })?.id).toBe(crate);
  });

  it('has another thing take the place of those picked, standing where they stood', () => {
    setDown('prop_crate', 4.5, 4.5);
    things.turn(90);
    things.swapping.set(true);
    const oak = bundledThing(placeableModelOf('tree_oak')!, 'オーク');
    things.swapFor(oak);

    expect(things.swapping()).toBe(false);
    expect(things.all()[0]).toMatchObject({ x: 4.5, y: 4.5, turn: 90, width: oak.width, look: { model: 'tree_oak' } });
    state.undo();
    expect(things.all()[0].look.model).toBe('prop_crate');
  });

  it('has what is picked in another of its colours as one step, where it hangs, and offers none for what has no other', () => {
    const ids = [setDown('prop_awningGreen', 3.5, 4), setDown('prop_awningGreen', 4.5, 4)];
    const where = places();
    things.pick(ids);
    expect(things.variants().map(({ id }) => id)).toEqual(['prop_awningGreen', 'prop_awningStripe', 'prop_awningNavy']);
    things.vary(things.variants()[2]);
    expect(things.all().map(({ look }) => look.model)).toEqual(['prop_awningNavy', 'prop_awningNavy']);
    expect(places()).toEqual(where);
    expect(things.all().every(({ lift }) => lift > 1)).toBe(true);
    state.undo();
    expect(things.all().map(({ look }) => look.model)).toEqual(['prop_awningGreen', 'prop_awningGreen']);
    things.pick([setDown('prop_barrel', 8, 8)]);
    expect(things.variants()).toEqual([]);
  });

  describe('laying things along the way of the hand', () => {
    const wall = () =>
      thingOffShelf(
        SHELF_THINGS.find(({ id }) => id === 'wall_crypt')!,
        '壁',
        null
      );

    it('draws a wall a cell at a time, over none that stands there, as one step', () => {
      things.hold(wall());
      things.bring({ x: 3.5, y: 2.5 });
      things.setDown();
      things.laying.set('row');
      things.beginStroke({ x: 1.5, y: 2.5 }, false);
      things.strokeTo({ x: 5.4, y: 2.6 });
      things.strokeTo({ x: 1.5, y: 2.5 });
      things.endStroke();

      expect(places().sort()).toEqual([
        [1.5, 2.5],
        [2.5, 2.5],
        [3.5, 2.5],
        [4.5, 2.5],
        [5.5, 2.5],
      ]);
      state.undo();
      expect(places()).toEqual([[3.5, 2.5]]);
    });

    it('strews things about the hand, none on what stands there, and clears the same again with nothing else', () => {
      const table = setDown('prop_tableWood', 5.5, 5.5);
      things.hold(bundledThing(placeableModelOf('rock_boulder')!, '大岩'));
      things.laying.set('strew');
      things.strewing.set({ radius: 2, density: 1, jitter: 0.2, turns: true });
      things.bring({ x: 5.5, y: 5.5 });
      expect(things.reach()).toEqual({ x: 5.5, y: 5.5, radius: 2 });
      things.beginStroke({ x: 5.5, y: 5.5 }, false);
      things.endStroke();
      const strewn = things.all().length - 1;
      expect(strewn).toBeGreaterThan(8);

      things.beginStroke({ x: 5.5, y: 5.5 }, true);
      things.endStroke();
      expect(things.all().length).toBeLessThan(4);
      expect(things.all().some(({ id }) => id === table)).toBe(true);
      state.undo();
      expect(things.all()).toHaveLength(strewn + 1);
    });

    it('leaves the map as it was where the stroke is called off, and no step where nothing came of it', () => {
      things.hold(wall());
      things.laying.set('row');
      things.beginStroke({ x: 1.5, y: 2.5 }, false);
      things.callOffStroke();
      expect(things.all()).toEqual([]);
      things.beginStroke({ x: 1.5, y: 2.5 }, true);
      things.endStroke();
      expect(state.canUndo()).toBe(false);
    });
  });
});
