import { TestBed } from '@angular/core/testing';
import { bundledThing } from '@axe/domain/map-editor/thing-catalogue';
import { placeableModelOf } from '@axe/domain/tabletop/placeable-models';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import { MapEditorThings } from '@axe/features/map-editor/editor/map-editor-things';

describe('MapEditorThings', () => {
  let state: MapEditorState;
  let things: MapEditorThings;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [MapEditorState, MapEditorThings] });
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
});
