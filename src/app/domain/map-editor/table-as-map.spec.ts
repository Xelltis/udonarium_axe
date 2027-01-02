import { doorInHand } from '@axe/domain/map-editor/doors';
import { createScene, type MapScene } from '@axe/domain/map-editor/scene';
import { blockOfThing, isAsLaid, planThings, type SceneThing } from '@axe/domain/map-editor/scene-things';
import { slabThingsOf, thingsOfStoreys } from '@axe/domain/map-editor/storey-things';
import { addStorey, begunOver, storeysLaid, storeysOf } from '@axe/domain/map-editor/storeys';
import { mapOfTable, standingOnMap, withSetDown } from '@axe/domain/map-editor/table-as-map';
import { bundledThing, isWallDoor } from '@axe/domain/map-editor/thing-catalogue';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { DEFAULT_FUNCTION_SPEC } from '@axe/domain/tabletop/function-paint';
import { GridType } from '@axe/domain/tabletop/game-table';
import { FLAT_GROUND } from '@axe/domain/tabletop/ground/ground-surface';
import { placeableModelOf } from '@axe/domain/tabletop/placeable-models';
import { blankTableSnapshot } from '@axe/domain/tabletop/table-snapshot';

const { placement: _placement, altitude: _altitude, storey: _storey, ...plain } = DEFAULT_FUNCTION_SPEC.terrain;
const GRID = cellGridOf(16, 12, 50, GridType.SQUARE);

let count = 0;
const newId = () => `n${++count}`;

function wall(id: string, col: number, row: number, width: number, depth: number): SceneThing {
  const look = { ...plain, name: id, height: 2, blocksClimb: true, blocksSight: true };
  return { id, x: col + width / 2, y: row + depth / 2, width, depth, turn: 0, lift: 0, look };
}

/** A house of two storeys as a table holds it, a chest standing on each. */
function houseOnTable() {
  const scene: MapScene = createScene(16, 12, 50);
  const chest = (id: string) => ({ ...bundledThing(placeableModelOf('prop_chestWood')!, id), id, x: 5.5, y: 5.5 });
  scene.things = [
    wall('n', 2, 2, 7, 1),
    wall('s', 2, 7, 7, 1),
    wall('w', 2, 3, 1, 4),
    wall('e', 8, 3, 1, 4),
    chest('c'),
  ];
  addStorey(scene);
  const { walls, floor } = begunOver(scene);
  const [, upper] = storeysOf(scene);
  upper.things = [...walls.map((one, at) => ({ ...one, id: `u${at}` })), chest('d')];
  const laid = storeysLaid(scene, FLAT_GROUND).map((one) =>
    one.storey > 1
      ? { ...one, slabs: [{ col: 2, row: 2, width: 7, height: 6, inset: { left: 0, top: 0, right: 0, bottom: 0 } }] }
      : one
  );
  expect(floor.size).toBeGreaterThan(0);
  const look = () => ({ name: '2F', top: 'boards', side: 'edge' });
  const held = [...thingsOfStoreys(scene, FLAT_GROUND), ...slabThingsOf(laid, FLAT_GROUND, look)];
  const terrainBlocks = held.map((thing) => ({ ...blockOfThing(thing, GRID)!, identifier: `T ${thing.id}` }));
  return { ...blankTableSnapshot(scene), terrainBlocks };
}

describe('the table worked on as a map', () => {
  const table = houseOnTable();
  const read = () => mapOfTable(table, FLAT_GROUND, newId);
  const planOf = (scene: MapScene) => {
    const { things, laid } = standingOnMap(scene, FLAT_GROUND);
    return planThings(things, laid, table.terrainBlocks, GRID);
  };

  it('keeps the storeys apart, and has nothing to do to the table where nothing was done on it', () => {
    const scene = read();
    expect(storeysOf(scene).map(({ things }) => things!.length)).toEqual([5, 5]);
    expect(planOf(scene)).toEqual({ add: [], change: [], found: [], remove: [] });
    const { things, laid } = standingOnMap(scene, FLAT_GROUND);
    expect(things.every((thing) => isAsLaid(thing, laid))).toBe(true);
  });

  it.each([1, 2])('hangs a door in the wall of storey %i alone, and lays the rest of the wall there', (storey) => {
    const scene = read();
    const of = storeysOf(scene)[storey - 1];
    const door = doorInHand('door_pressure', 'ハッチ', 'face');
    of.things = withSetDown(of.things!, door, { x: 5.4, y: 2.6 }, { grid: GRID, newId });
    const { add, change, remove } = planOf(scene);

    expect(change).toEqual([]);
    expect(remove).toEqual([storey === 1 ? 'T n' : expect.stringMatching(/^T u/)]);
    expect(add).toHaveLength(3);
    expect(new Set(add.map(({ thing }) => thing.storey ?? 1))).toEqual(new Set([storey]));
    expect(add.map(({ thing }) => thing.lift)).toEqual(Array(3).fill(storey === 1 ? 0 : 2));
    expect(add.filter(({ thing }) => isWallDoor(thing))).toHaveLength(1);
  });

  it('changes the very block a door is, for what is hidden in it to stay, where another is put in its place', () => {
    const scene = read();
    const door = doorInHand('door_wood', '板戸', 'face');
    scene.things = withSetDown(scene.things!, door, { x: 5.4, y: 2.6 }, { grid: GRID, newId });
    const { things, laid } = standingOnMap(scene, FLAT_GROUND);
    const blocks = things.map((thing) => ({ ...blockOfThing(thing, GRID)!, identifier: `T ${thing.id}` }));
    expect(Object.keys(laid).length).toBeGreaterThan(0);
    const again = mapOfTable({ ...table, terrainBlocks: blocks }, FLAT_GROUND, newId);
    const other = doorInHand('door_iris', '絞り', 'face');
    again.things = withSetDown(again.things!, other, { x: 5.4, y: 2.6 }, { grid: GRID, newId });
    const now = standingOnMap(again, FLAT_GROUND);
    const plan = planThings(now.things, now.laid, blocks, GRID);
    expect([plan.add.length, plan.remove.length]).toEqual([0, 0]);
    expect(plan.change).toMatchObject([{ thing: { look: { model: 'door_iris' } } }]);
  });

  it('stands a thing with a back against a wall of the storey it is set down on, and no other', () => {
    const [ground] = storeysOf(read());
    const shelf = bundledThing(placeableModelOf('prop_bookshelf')!, '本棚');
    const things = withSetDown(ground.things!, shelf, { x: 5.5, y: 3.6 }, { grid: GRID, newId });
    expect(things.at(-1)!.y - shelf.depth / 2).toBeCloseTo(2.72, 2);
  });
});
