import { createLayer, createScene, FunctionLayer, type MapScene } from '@axe/domain/map-editor/scene';
import {
  allOnTable,
  changesWaiting,
  NOTHING_ON_TABLE,
  onTableReadBack,
  paintedOf,
  readSceneOnTable,
} from '@axe/domain/map-editor/scene-on-table';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { DEFAULT_FUNCTION_SPEC } from '@axe/domain/tabletop/function-paint';
import { GridType } from '@axe/domain/tabletop/game-table';

const { placement: _placement, altitude: _altitude, ...look } = DEFAULT_FUNCTION_SPEC.terrain;

function thing(id: string, x = 2.5): SceneThing {
  return { id, x, y: 2.5, width: 1, depth: 1, turn: 0, lift: 0, look };
}

/** A map with two things on the table and a trap painted there. */
function laidMap(): MapScene {
  const chest = thing('chest');
  const table = thing('table', 4.5);
  const trap = createLayer('function', 'trap') as FunctionLayer;
  trap.role = 'trigger';
  trap.cells = { '1,1': true };
  return {
    ...createScene(10, 8, 50),
    layers: [trap],
    things: [chest, table],
    laid: { chest: { identifier: 'block-1', as: chest }, table: { identifier: 'block-2', as: table } },
  };
}

const allStand = () => true;

describe('changesWaiting', () => {
  it('waits for nothing on a map the table has whole', () => {
    const scene = laidMap();
    expect(changesWaiting(scene, allOnTable(scene), allStand)).toBe(0);
  });

  it('counts each thing set down, changed or taken away', () => {
    const scene = laidMap();
    const [chest] = scene.things!;
    const changed = { ...scene, things: [{ ...chest, x: 3.5 }, thing('barrel', 6.5)] };
    expect(changesWaiting(changed, allOnTable(scene), allStand)).toBe(3);
  });

  it('counts no thing put back as it was, nor one off a board of hexes, which can hold it nowhere', () => {
    const scene = { ...laidMap(), gridType: GridType.HEX_VERTICAL };
    const [chest, table] = scene.things!;
    const back = { ...scene, things: [{ ...chest }, table, thing('lost', -40)] };
    expect(changesWaiting(back, allOnTable(scene), allStand)).toBe(0);
  });

  it('waits again for a thing whose block was taken off the table, and not for one gone from both', () => {
    const scene = laidMap();
    const stands = (identifier: string) => identifier !== 'block-1';
    expect(changesWaiting(scene, allOnTable(scene), stands)).toBe(1);
    expect(changesWaiting({ ...scene, things: [scene.things![1]] }, allOnTable(scene), stands)).toBe(0);
  });

  it('counts each painted layer changed, and the floor as one however much of it was', () => {
    const scene = laidMap();
    const was = allOnTable(scene);
    const trap = scene.layers[0] as FunctionLayer;
    const more = {
      ...scene,
      background: '#123456',
      layers: [{ ...trap, cells: { '1,1': true, '2,1': true } as const }],
    };
    expect(changesWaiting(more, was, allStand)).toBe(2);
    expect(changesWaiting({ ...scene, layers: [] }, was, allStand)).toBe(1);
  });

  it('takes a layer renamed, hidden or empty for no change of the table', () => {
    const scene = laidMap();
    const was = allOnTable(scene);
    const trap = scene.layers[0] as FunctionLayer;
    const empty = createLayer('function', 'nothing yet');
    const same = { ...scene, layers: [{ ...trap, name: '落とし穴', visible: false }, empty] };
    expect(changesWaiting(same, was, allStand)).toBe(0);
    expect(Object.keys(paintedOf(same))).toEqual([trap.id]);
  });
});

describe('onTableReadBack', () => {
  it('waits for nothing more for a map being read back otherwise than it was told, and still for what waited', () => {
    const scene = laidMap();
    const was = allOnTable(scene);
    const [trap] = scene.layers as FunctionLayer[];
    const backwards = Object.fromEntries(Object.entries(trap.spec).reverse()) as unknown as FunctionLayer['spec'];
    const read = { ...scene, background: '#ffffff', layers: [{ ...trap, spec: backwards }] };
    expect(changesWaiting(read, was, allStand)).toBe(2);
    expect(changesWaiting(read, onTableReadBack(was, scene, read), allStand)).toBe(0);

    const putBy = { ...scene, background: '#000000', layers: [{ ...trap, cells: { '5,5': true } as const }] };
    expect(changesWaiting(putBy, onTableReadBack(was, putBy, putBy), allStand)).toBe(2);
  });
});

describe('readSceneOnTable', () => {
  it('reads back what was written, and nothing out of what was not', () => {
    const was = allOnTable(laidMap());
    expect(readSceneOnTable(JSON.stringify(was))).toEqual(was);
    for (const broken of ['', 'null', '[]', '{"floor":1}']) expect(readSceneOnTable(broken)).toEqual(NOTHING_ON_TABLE);
  });
});
