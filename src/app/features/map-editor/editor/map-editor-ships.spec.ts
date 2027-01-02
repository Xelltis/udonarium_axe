import { TestBed } from '@angular/core/testing';
import type { MapScene } from '@axe/domain/map-editor/scene';
import { raisedUnder } from '@axe/domain/map-editor/scene-world';
import { deserializeScene, serializeScene } from '@axe/domain/map-editor/serialize';
import { storeysOf } from '@axe/domain/map-editor/storeys';
import { bundledNameOf } from '@axe/domain/map-editor/thing-catalogue';
import { cellCenterOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { MapEditorRooms } from '@axe/features/map-editor/editor/map-editor-rooms';
import { MapEditorShips } from '@axe/features/map-editor/editor/map-editor-ships';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import { MapEditorThings } from '@axe/features/map-editor/editor/map-editor-things';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe.each([GridType.SQUARE, GridType.HEX_VERTICAL])('MapEditorShips on a grid of kind %s', (gridType) => {
  let state: MapEditorState;
  let ships: MapEditorShips;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [...TEST_PROVIDERS, MapEditorState, MapEditorShips, MapEditorRooms, MapEditorThings],
    });
    state = TestBed.inject(MapEditorState);
    ships = TestBed.inject(MapEditorShips);
    state.newScene(34, 20, 50, 'transparent');
    state.setGridType(gridType);
    state.tool.set('ship');
  });

  const spot = (col: number, row: number) => {
    const { x, y } = cellCenterOf(ships.grid(), cellIndexOf(ships.grid(), col, row));
    return { x: x / 50, y: y / 50 };
  };
  const draw = (from: [number, number], to: [number, number]) => {
    ships.down(spot(...from));
    ships.move(spot(...to));
    return ships.up();
  };
  const storeys = () => storeysOf(state.whole);
  const countIn = (storey: MapScene, name: string) =>
    (storey.things ?? []).filter(({ look }) => bundledNameOf(look.model) === name).length;

  it('builds a ship from its stern to its bow as one step, a storey to each of its decks, the highest in hand', () => {
    ships.down(spot(3, 5));
    ships.move(spot(24, 11));
    expect(ships.draft()).toMatchObject({ isTooSmall: false, box: { width: 22, height: 7 } });
    expect(ships.up()).toBe('done');
    expect([ships.draft(), storeys().length, state.storey()]).toEqual([null, 3, 3]);
    expect(storeys().map(({ floorAt }) => floorAt ?? 0)).toEqual([0, 1.5, 3]);
    expect(countIn(storeys()[2], 'prop_helm')).toBe(1);
    state.undo();
    expect([storeys().length, state.whole.things ?? []]).toEqual([1, []]);
  });

  it('draws the hull it would build, and builds none where there is no room for one', () => {
    ships.down(spot(3, 5));
    ships.move(spot(24, 11));
    const { edge, inside } = ships.draft()!;
    expect(edge.length).toBeGreaterThan(40);
    expect(inside.length).toBeGreaterThan(70);
    expect(edge.length + inside.length).toBeLessThan(22 * 7);
    ships.move(spot(10, 9));
    expect(ships.draft()!.isTooSmall).toBe(true);
    expect(ships.up()).toBe('tooSmall');
    expect(state.whole.things ?? []).toEqual([]);
  });

  it('floats the open deck over the water where nothing is built below it, all aboard standing on that', () => {
    ships.hasHold.set(false);
    draw([3, 5], [24, 11]);
    expect(storeys().map(({ floorAt }) => floorAt ?? 0)).toEqual([0, 2]);
    const [deck] = storeys();
    const loose = (deck.things ?? []).filter(({ fitting, look }) => fitting && look.model !== '');
    expect(loose.length).toBeGreaterThan(8);
    const guns = loose.filter(({ look }) => bundledNameOf(look.model) === 'prop_cannon');
    for (const gun of guns) expect(gun.lift + raisedUnder(deck, gun)).toBeCloseTo(0.5, 3);
  });

  it('takes the place of a ship drawn before over the same water, with nothing of that left', () => {
    draw([3, 5], [24, 11]);
    const before = storeys().map(({ things }) => things?.length);
    state.toStorey(1);
    draw([3, 5], [24, 11]);
    expect(storeys()).toHaveLength(3);
    expect(storeys().map((storey) => countIn(storey, 'prop_mastFurled'))).toEqual([0, 1, 2]);
    expect(Math.abs(storeys()[2].things!.length - before[2]!)).toBeLessThan(2);
  });

  it('is kept with the map, and gone back to as it was', () => {
    draw([3, 5], [24, 11]);
    const kept = deserializeScene(serializeScene(state.whole))!;
    expect(storeysOf(kept).map(({ things }) => things?.length)).toEqual(storeys().map(({ things }) => things?.length));
  });

  it('lets go of a ship being drawn that is called off', () => {
    ships.down(spot(3, 5));
    ships.move(spot(24, 11));
    expect(ships.callOff()).toBe(true);
    expect([ships.draft(), ships.up(), ships.callOff()]).toEqual([null, null, false]);
  });
});
