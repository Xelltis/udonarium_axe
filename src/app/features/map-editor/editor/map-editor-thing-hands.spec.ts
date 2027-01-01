import { TestBed } from '@angular/core/testing';
import { bundledThing } from '@axe/domain/map-editor/thing-catalogue';
import type { MapSpot } from '@axe/domain/map-editor/thing-hands';
import { placeableModelOf } from '@axe/domain/tabletop/placeable-models';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import { MapEditorThingHands } from '@axe/features/map-editor/editor/map-editor-thing-hands';
import { MapEditorThings } from '@axe/features/map-editor/editor/map-editor-things';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const PLAIN = { adding: false, free: false };
const ADDING = { adding: true, free: false };
const FREE = { adding: false, free: true };
const bare = () => false;

describe('MapEditorThingHands', () => {
  let state: MapEditorState;
  let things: MapEditorThings;
  let hands: MapEditorThingHands;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS, MapEditorState, MapEditorThings] });
    state = TestBed.inject(MapEditorState);
    things = TestBed.inject(MapEditorThings);
    hands = new MapEditorThingHands(things);
    state.newScene(20, 15, 50, 'transparent');
  });

  function setDown(model: string, ...at: MapSpot[]): void {
    things.hold(bundledThing(placeableModelOf(model)!, model));
    for (const spot of at) hands.down(spot, PLAIN, bare);
    things.hold(null);
  }

  const places = () => things.all().map(({ x, y }) => [x, y]);
  const picked = () => things.picked().map(({ x, y }) => [x, y]);

  it('sets what is held down at every press, and picks nothing up while it is held', () => {
    setDown('prop_barrel', { x: 3, y: 3 }, { x: 3, y: 3 });

    expect(places()).toEqual([
      [3, 3],
      [3, 3],
    ]);
  });

  it('takes hold of a thing and carries it in one drag, picking it as it does', () => {
    setDown('prop_barrel', { x: 3, y: 3 }, { x: 8, y: 3 });

    expect(hands.down({ x: 3, y: 3 }, PLAIN, bare)).toBe(true);
    hands.move({ x: 5, y: 6 }, PLAIN);
    hands.up();

    expect(places()).toEqual([
      [5, 6],
      [8, 3],
    ]);
    expect(picked()).toEqual([[5, 6]]);
  });

  it('carries all that is picked by any one of them, and picks one alone by a press on another', () => {
    setDown('prop_barrel', { x: 3, y: 3 }, { x: 5, y: 3 }, { x: 9, y: 9 });
    hands.down({ x: 3, y: 3 }, PLAIN, bare);
    hands.up();
    hands.down({ x: 5, y: 3 }, ADDING, bare);
    hands.move({ x: 5, y: 5 }, ADDING);
    hands.up();
    expect(picked()).toEqual([
      [3, 5],
      [5, 5],
    ]);

    hands.down({ x: 9, y: 9 }, PLAIN, bare);
    hands.up();
    expect(picked()).toEqual([[9, 9]]);
  });

  it('carries a copy off with a free hand, leaving the thing where it was', () => {
    setDown('prop_barrel', { x: 3, y: 3 });

    hands.down({ x: 3, y: 3 }, FREE, bare);
    hands.move({ x: 7.03, y: 3.01 }, FREE);
    hands.up();

    expect(places()).toEqual([
      [3, 3],
      [7.03, 3.01],
    ]);
  });

  it('draws a box over bare ground to pick by, adding to what is picked where asked to', () => {
    setDown('prop_barrel', { x: 3, y: 3 }, { x: 5, y: 3 }, { x: 9, y: 9 });
    hands.down({ x: 1, y: 1 }, PLAIN, bare);
    hands.move({ x: 6, y: 4 }, PLAIN);
    expect(hands.band()).toEqual({ from: { x: 1, y: 1 }, to: { x: 6, y: 4 } });
    hands.up();
    expect(hands.band()).toBeNull();
    expect(picked().length).toBe(2);

    hands.down({ x: 11, y: 11 }, ADDING, bare);
    hands.move({ x: 8, y: 8 }, ADDING);
    hands.up();
    expect(picked().length).toBe(3);

    hands.down({ x: 15, y: 1 }, PLAIN, bare);
    hands.up();
    expect(picked()).toEqual([]);
  });

  it('leaves a press to what is drawn on the floor where there is any under it, and no thing', () => {
    setDown('prop_barrel', { x: 3, y: 3 });

    expect(hands.down({ x: 12, y: 12 }, PLAIN, () => true)).toBe(false);
    expect(hands.move({ x: 13, y: 12 }, PLAIN)).toBe(false);
    expect(hands.up()).toBe(false);
    expect(hands.down({ x: 3, y: 3 }, PLAIN, () => true)).toBe(true);
  });

  it('puts what it carries back and empties the hand where it is called off', () => {
    setDown('prop_barrel', { x: 3, y: 3 });
    hands.down({ x: 3, y: 3 }, PLAIN, bare);
    hands.move({ x: 7, y: 3 }, PLAIN);

    expect(hands.callOff()).toBe(true);
    expect(places()).toEqual([[3, 3]]);
    expect(hands.up()).toBe(false);
    expect(hands.callOff()).toBe(false);
  });
});
