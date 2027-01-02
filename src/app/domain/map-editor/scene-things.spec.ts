import { bundledMapModels } from '@axe/core/storage/bundled-models';
import { createScene, type MapScene } from '@axe/domain/map-editor/scene';
import {
  blockOfThing,
  caughtUp,
  isAsLaid,
  laidByPlan,
  laidFoundAgain,
  type LaidThings,
  planThings,
  sanitizeThing,
  type SceneThing,
  thingOfBlock,
  thingsOfBlocks,
} from '@axe/domain/map-editor/scene-things';
import { deserializeScene, serializeScene } from '@axe/domain/map-editor/serialize';
import { objectModelsOf, planFunctionPaint, sceneSpeaksFor } from '@axe/domain/map-editor/table-apply';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { DEFAULT_FUNCTION_SPEC, type TerrainBlock, type TerrainPaintSpec } from '@axe/domain/tabletop/function-paint';
import { GridType } from '@axe/domain/tabletop/game-table';
import { storeyStepTold } from '@axe/domain/tabletop/storeys/storey-tag';
import type { TableSnapshot } from '@axe/domain/tabletop/table-snapshot';

const GRID = cellGridOf(20, 15, 50, GridType.SQUARE);

function block(over: Partial<TerrainBlock> = {}, look: Partial<TerrainPaintSpec> = {}): TerrainBlock {
  return {
    col: 2,
    row: 3,
    width: 1,
    height: 1,
    spec: { ...DEFAULT_FUNCTION_SPEC.terrain, name: '木箱', height: 1, ...look },
    ...over,
  };
}

function counted(): () => string {
  let count = 0;
  return () => `t${++count}`;
}

function read(...blocks: TerrainBlock[]): { things: SceneThing[]; laid: LaidThings } {
  return thingsOfBlocks(blocks, GRID, counted());
}

function tableOf(terrainBlocks: TerrainBlock[]): TableSnapshot {
  return {
    cols: 20,
    rows: 15,
    cellPx: 50,
    gridType: GridType.SQUARE,
    floorImageIdentifier: '',
    blockedCells: [],
    terrainBlocks,
    maskBlocks: [],
    triggerBlocks: [],
    moveCostBlocks: [],
    ambienceBlocks: [],
  };
}

function sceneWith(over: Partial<MapScene>): MapScene {
  return { ...createScene(20, 15, 50), ...over };
}

describe('thingOfBlock() and blockOfThing()', () => {
  it('reads a block standing square on its cells by its middle, in cells', () => {
    const thing = thingOfBlock(block({ width: 2, height: 3 }, { altitude: 75 }), GRID, 'a');

    expect(thing).toMatchObject({ id: 'a', x: 3, y: 4.5, width: 2, depth: 3, turn: 0, lift: 1.5 });
    expect(thing.look).not.toHaveProperty('placement');
    expect(thing.look).not.toHaveProperty('altitude');
  });

  it.each([
    ['square on its cells', block()],
    ['over several cells', block({ col: 0, row: 0, width: 4, height: 2 })],
    [
      'turned and between cells',
      block(
        { col: 2, row: 1, width: 2, height: 1 },
        { placement: { x: 133.37, y: 62.5, width: 1.25, depth: 0.8, rotate: 37 } }
      ),
    ],
    ['on a wall of the table', block({ surface: 'north' })],
    [
      'raised, with a look of its own',
      block({}, { altitude: 33.33, wallLook: 'window', model: 'kit', doorStyle: 'swing' }),
    ],
  ])('lays a block %s down as it was read', (_, was) => {
    expect(blockOfThing(thingOfBlock(was, GRID, 'a'), GRID)).toEqual(was);
  });

  it.each([GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL])(
    'keeps a block in the middle of its hex on grid %i',
    (type) => {
      const hexes = cellGridOf(12, 10, 50, type);
      const was = block({ col: 5, row: 4 });

      expect(blockOfThing(thingOfBlock(was, hexes, 'a'), hexes)).toEqual(was);
    }
  );

  it('stands on the same cells of a board whose cells are of another size', () => {
    const thing = thingOfBlock(block({}, { altitude: 50 }), GRID, 'a');
    const larger = cellGridOf(20, 15, 80, GridType.SQUARE);

    expect(blockOfThing(thing, larger)).toEqual(block({}, { altitude: 80 }));
  });
});

describe('planThings()', () => {
  const chest = block({ identifier: 'chest' });
  const tree = block({ col: 7, row: 7, identifier: 'tree' }, { name: '木' });

  it('has nothing to do for things nobody touched', () => {
    const { things, laid } = read(chest, tree);

    expect(planThings(things, laid, [chest, tree], GRID)).toEqual({ add: [], change: [], found: [], remove: [] });
  });

  it('leaves what was done to a block on the table meanwhile, where the map did nothing to it', () => {
    const { things, laid } = read(chest);
    const opened = block({ identifier: 'chest' }, { doorOpen: true });

    expect(planThings(things, laid, [opened], GRID).change).toEqual([]);
  });

  it('moves a thing by the block it is, and takes away the block of one no longer on the map', () => {
    const { things, laid } = read(chest, tree);
    const moved = { ...things[0], x: 9.5 };

    const plan = planThings([moved], laid, [chest, tree], GRID);

    expect(plan.change).toEqual([{ thing: moved, identifier: 'chest', block: block({ col: 9 }) }]);
    expect(plan.remove).toEqual(['tree']);
    expect(plan.add).toEqual([]);
  });

  it('never touches a block the map knows nothing of', () => {
    const { things, laid } = read(chest);

    expect(planThings(things, laid, [chest, tree], GRID).remove).toEqual([]);
    expect(planThings([], {}, [chest, tree], GRID).remove).toEqual([]);
  });

  it('builds a thing set down on the map, and again one whose block is gone from the table', () => {
    const { things, laid } = read(chest);

    expect(planThings(things, laid, [], GRID).add).toEqual([{ key: 't1', thing: things[0], block: block() }]);
  });

  it('finds a thing standing on the table just so, though the map was not told which block it is', () => {
    const { things } = read(chest);
    const twin = block({ identifier: 'twin' });

    const plan = planThings(
      [things[0], { ...things[0], id: 't2' }, { ...things[0], id: 't3' }],
      {},
      [chest, twin],
      GRID
    );

    expect(plan.found.map(({ thing, identifier }) => [thing.id, identifier])).toEqual([
      ['t1', 'chest'],
      ['t2', 'twin'],
    ]);
    expect(plan.add.map(({ key }) => key)).toEqual(['t3']);
  });

  it('knows what it laid the next time, so laying the map again does nothing', () => {
    const { things, laid } = read(chest);
    const added = { ...things[0], id: 'new', x: 11.5 };
    const moved = { ...things[0], y: 8.5 };
    const plan = planThings([moved, added], laid, [chest, tree], GRID);
    const now = laidByPlan([moved, added], laid, plan, new Map([['new', 'made']]));

    const table = [block({ row: 8, identifier: 'chest' }), tree, block({ col: 11, identifier: 'made' })];

    expect(planThings([moved, added], now, table, GRID)).toEqual({ add: [], change: [], found: [], remove: [] });
    expect(planThings([moved], now, table, GRID).remove).toEqual(['made']);
  });
});

describe('a map with things set down on it', () => {
  const chest = block({ identifier: 'chest' });

  it('lays them apart from the walls it paints, which take none of them away', () => {
    const { things, laid } = read(chest);
    const wall = block({ col: 0, row: 0, identifier: 'wall' }, { name: '壁' });
    const scene = sceneWith({ things, laid, paintedRoles: ['terrain'] });

    const plan = planFunctionPaint(scene, tableOf([chest, wall]))!;

    expect(plan.terrain.remove).toEqual([wall]);
    expect(plan.things).toEqual({ add: [], change: [], found: [], remove: [] });
  });

  it('says nothing of things where it never held any, and still answers for those it had', () => {
    const { laid } = read(chest);

    expect(planFunctionPaint(sceneWith({}), tableOf([chest]))!.things).toBeUndefined();
    expect(sceneSpeaksFor(sceneWith({}))).toBe(false);
    expect(sceneSpeaksFor(sceneWith({ laid }))).toBe(true);
    expect(planFunctionPaint(sceneWith({ laid }), tableOf([chest]))!.things!.remove).toEqual(['chest']);
  });

  it('asks the room for the models of what is not laid yet alone, and lays them by what it holds them under', () => {
    const { things, laid } = read(block({ identifier: 'old' }, { model: 'held' }));
    const oak = { ...things[0], id: 'oak', x: 5.5, look: { ...things[0].look, model: 'tree_oak' } };
    const scene = sceneWith({ things: [...things, oak], laid });

    expect(objectModelsOf(scene)).toEqual(['tree_oak']);
    const plan = planFunctionPaint(scene, tableOf([block({ identifier: 'old' })]), () => 'sha')!;
    expect(plan.things!.add.map((one) => one.block.spec.model)).toEqual(['sha']);
  });

  it('comes back from a file as it was, knowing its blocks, what was changed and what was taken away', () => {
    const { things, laid } = read(chest, block({ col: 7, identifier: 'tree' }), block({ col: 9, identifier: 'gone' }));
    const moved = { ...things[1], x: 12.5, group: 'g' };
    const scene = sceneWith({ things: [things[0], moved], laid });

    const back = deserializeScene(serializeScene(scene))!;

    expect(back.things).toEqual(scene.things);
    expect(back.laid).toEqual(laid);
    const table = [chest, block({ col: 7, identifier: 'tree' }), block({ col: 9, identifier: 'gone' })];
    const plan = planThings(back.things!, back.laid!, table, GRID);
    expect(plan.change.map(({ identifier }) => identifier)).toEqual(['tree']);
    expect(plan.remove).toEqual(['gone']);
  });

  it('is read with a piece of a floor as the table told it, cut or not, and with none told that is no piece', () => {
    const cut = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 0.5, y: 0.25 },
    ];
    const slabs = [{ cols: 9, rows: 8 }, { cols: 9, rows: 8, cut }, { cols: 9, rows: 8, cut: ['x'] }, { cols: 'x' }];
    const read = slabs.map((slab) => sanitizeThing({ id: 'floor', x: 1, y: 2, storey: 2, slab })!.slab);
    expect(read).toEqual([{ cols: 9, rows: 8 }, { cols: 9, rows: 8, cut }, { cols: 9, rows: 8 }, undefined]);
  });

  it('is read with the things that make no sense left out', () => {
    const { things } = read(chest);
    const text = JSON.stringify({
      ...sceneWith({}),
      things: [things[0], things[0], null, { id: 'x' }, { id: 'y', x: 1, y: Number.NaN }, { id: 'z', x: 2, y: 3 }],
      laid: { t1: 'chest', z: 5, q: 'nobody' },
    });

    const back = deserializeScene(text)!;

    expect(back.things!.map(({ id }) => id)).toEqual(['t1', 'z']);
    const { placement: _placement, altitude: _altitude, storey: _storey, ...plain } = DEFAULT_FUNCTION_SPEC.terrain;
    expect(back.things![1]).toEqual({ id: 'z', x: 2, y: 3, width: 1, depth: 1, turn: 0, lift: 0, look: plain });
    expect(Object.keys(back.laid!)).toEqual(['t1']);
  });
});

/** What a room holds the file of a bundled model as. */
function heldAs(model: string): string {
  return `${bundledMapModels()[model]}${'0'.repeat(48)}`;
}

/** The same blocks as a room read from a file has them: each under another identifier, its bundled model as the file held. */
function asReadAgain(blocks: readonly TerrainBlock[]): TerrainBlock[] {
  return blocks.map((one) => ({
    ...one,
    identifier: `again-${one.identifier}`,
    spec: { ...one.spec, model: one.spec.model && heldAs(one.spec.model) },
  }));
}

describe('a bundled model, which a map names and a table holds as a file', () => {
  it('is the same thing either way, whoever asks for it', () => {
    const named = block({ identifier: 'a' }, { model: 'prop_crate' });
    const [held] = asReadAgain([named]);
    const { things } = read(named);
    expect(planThings(things, {}, [held], GRID)).toMatchObject({ add: [], found: [{ identifier: 'again-a' }] });
    const laid: LaidThings = {
      t1: { identifier: 'again-a', as: { ...things[0], look: { ...things[0].look, model: held.spec.model } } },
    };
    expect(isAsLaid(things[0], laid)).toBe(true);
    const other = { ...things[0], look: { ...things[0].look, model: 'prop_barrel' } };
    expect(isAsLaid(other, laid)).toBe(false);
  });
});

describe('laidFoundAgain()', () => {
  it('knows the blocks of a room read from a file by where they stand and how they look', () => {
    const blocks = [
      block({ identifier: 'a' }, { model: 'prop_chestWood' }),
      block({ identifier: 'b', col: 6 }),
      block({ identifier: 'c', col: 9 }),
    ];
    const { laid } = read(...blocks);
    const [chest, crate] = asReadAgain(blocks);

    const found = laidFoundAgain(laid, [chest, { ...crate, col: 7 }], GRID);

    expect(Object.fromEntries(Object.entries(found).map(([id, { identifier }]) => [id, identifier]))).toEqual({
      t1: 'again-a',
    });
  });

  it('keeps a block that stands there still, wherever it was moved, and gives no block to two things', () => {
    const { laid } = read(block({ identifier: 'a' }), block({ identifier: 'b' }));
    const found = laidFoundAgain(laid, [block({ identifier: 'a', col: 9 }), block({ identifier: 'x' })], GRID);
    expect(Object.values(found).map(({ identifier }) => identifier)).toEqual(['a', 'x']);
  });
});

describe('caughtUp()', () => {
  const chest = block({ identifier: 'chest' });
  const crate = block({ identifier: 'crate', col: 6 });
  const barrel = block({ identifier: 'barrel', col: 9 });

  function standingNow(...blocks: TerrainBlock[]) {
    let count = 0;
    return thingsOfBlocks(blocks, GRID, () => `now${++count}`);
  }

  it('takes what was moved, taken away and put on the table since into a map nobody changed', () => {
    const { things, laid } = read(chest, crate);
    const now = caughtUp(things, laid, standingNow({ ...chest, col: 3 }, barrel));

    expect(now.things.map(({ id, x }) => [id, x])).toEqual([
      ['t1', 3.5],
      ['now2', 9.5],
    ]);
    const plan = planThings(now.things, now.laid, [{ ...chest, col: 3 }, barrel], GRID);
    expect(plan).toEqual({ add: [], change: [], found: [], remove: [] });
  });

  it('keeps what was changed, set down and taken away in the map, and lays just that', () => {
    const { things, laid } = read(chest, crate, barrel);
    const moved = { ...things[0], x: 14.5, group: 'pair' };
    const made: SceneThing = { ...things[0], id: 'made', x: 1.5 };
    const now = caughtUp([moved, things[2], made], laid, standingNow(chest, crate, barrel));

    const plan = planThings(now.things, now.laid, [chest, crate, barrel], GRID);
    expect(plan.change.map(({ identifier }) => identifier)).toEqual(['chest']);
    expect(plan.add.map(({ key }) => key)).toEqual(['made']);
    expect(plan.remove).toEqual(['crate']);
  });

  it('has the steps of a stair go together as the map has them, and as one stair where it has none', () => {
    const step = block({ identifier: 'step' }, { storey: storeyStepTold(2, 'stair') });
    const { things, laid } = read(step);
    expect(things[0]).toMatchObject({ storey: 2, step: true, group: 'stair' });

    const { group: _group, ...alone } = things[0];
    const now = caughtUp([alone], laid, standingNow(step));
    expect(now.things[0]).toMatchObject({ step: true });
    expect(now.things[0]).not.toHaveProperty('group');
    // One stair or another, it is the block standing there.
    const plan = planThings([{ ...alone, group: 'other' }], {}, [step], GRID);
    expect([plan.add, plan.found.map(({ identifier }) => identifier)]).toEqual([[], ['step']]);
  });

  it('lays a thing changed in the map anew where its block is gone from the table', () => {
    const { things, laid } = read(chest);
    const now = caughtUp([{ ...things[0], turn: 90 }], laid, standingNow());
    expect(planThings(now.things, now.laid, [], GRID).add).toHaveLength(1);
  });
});
