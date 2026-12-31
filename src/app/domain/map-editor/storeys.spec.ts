import { stepsOfFlight } from '@axe/domain/map-editor/block-stairs';
import { flightBetween, stairsLaid } from '@axe/domain/map-editor/ground-shapes';
import { reliefLayerOf } from '@axe/domain/map-editor/relief';
import {
  type CellLayer,
  createLayer,
  createScene,
  type FunctionLayer,
  type MapScene,
} from '@axe/domain/map-editor/scene';
import { allOnTable, arePaintedAlike, changesWaiting, upperFloorsOf } from '@axe/domain/map-editor/scene-on-table';
import type { LaidThings, SceneThing } from '@axe/domain/map-editor/scene-things';
import { sceneGroundOf } from '@axe/domain/map-editor/scene-world';
import {
  caughtUpWithTable,
  slabThingsOf,
  storeyOfSlab,
  storeysOffTable,
  thingsOfStoreys,
} from '@axe/domain/map-editor/storey-things';
import {
  addStorey,
  begunOver,
  floorAtOf,
  removeStorey,
  setStoreyRise,
  SLAB_THICK,
  STOREY_CELLS,
  storeysLaid,
  storeysOf,
  triggersOver,
} from '@axe/domain/map-editor/storeys';
import { planFunctionPaint } from '@axe/domain/map-editor/table-apply';
import { sceneFromTable } from '@axe/domain/map-editor/table-import';
import { cellCenterOf, cellColRow, cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { DEFAULT_FUNCTION_SPEC } from '@axe/domain/tabletop/function-paint';
import { GridType } from '@axe/domain/tabletop/game-table';
import { FLAT_GROUND } from '@axe/domain/tabletop/ground/ground-surface';

const { placement: _placement, altitude: _altitude, storey: _storey, ...plain } = DEFAULT_FUNCTION_SPEC.terrain;
const LOOK = { name: '2F', top: 'boards', side: 'edge' };

/** A thing taking up the cells from a corner on, which stands in the way as a wall two and a half cells high does. */
function wall(id: string, col: number, row: number, width: number, depth: number): SceneThing {
  const look = { ...plain, name: id, height: 2.5, blocksClimb: true, blocksSight: true };
  return { id, x: col + width / 2, y: row + depth / 2, width, depth, turn: 0, lift: 0, look };
}

function chest(id: string, x: number, y: number, lift = 0): SceneThing {
  return { id, x, y, width: 1, depth: 1, turn: 0, lift, look: { ...plain, name: id, height: 0.5 } };
}

/** A house of walls round the inside of a map, from its second column to its ninth. */
function house(gridType = GridType.SQUARE): MapScene {
  const things = [
    wall('north', 2, 1, 7, 1),
    wall('south', 2, 6, 7, 1),
    wall('west', 2, 2, 1, 4),
    wall('east', 8, 2, 1, 4),
  ];
  return { ...createScene(12, 8, 50, gridType), things };
}

/** Lays the floor of a storey over the cells of a rectangle. */
function floored(scene: MapScene, storey: number, col: number, row: number, width: number, height: number): void {
  const layer = createLayer('cell', 'floor') as CellLayer;
  for (let y = row; y < row + height; y++) {
    for (let x = col; x < col + width; x++) layer.cells[`${x},${y}`] = { type: 'solid', color: '#806040' };
  }
  scene.upper![storey - 2].layers.push(layer);
}

function trap(cells: readonly string[]): FunctionLayer {
  const layer = createLayer('function', 'trap') as FunctionLayer;
  layer.role = 'trigger';
  layer.cells = Object.fromEntries(cells.map((cell) => [cell, true as const]));
  return layer;
}

describe('the storeys of a map', () => {
  it('stands each on the walls of the one under it, and an empty one as high as a room is', () => {
    const scene = house();

    expect([addStorey(scene), addStorey(scene)]).toEqual([2, 3]);
    expect([1, 2, 3].map((storey) => floorAtOf(scene, storey))).toEqual([0, 2.5, 5]);
    expect(storeysOf(scene)).toHaveLength(3);
    expect(scene.upper![0]).toMatchObject({ cols: 12, rows: 8, cellPx: 50, background: 'transparent' });
  });

  it('raises and lowers what is over a storey along with it, within what a storey may be', () => {
    const scene = house();
    addStorey(scene);
    addStorey(scene);

    setStoreyRise(scene, 2, 4);
    expect([2, 3].map((storey) => floorAtOf(scene, storey))).toEqual([4, 6.5]);
    setStoreyRise(scene, 2, 0);
    expect(floorAtOf(scene, 2)).toBe(STOREY_CELLS.least);
  });

  it('brings down what was over a storey taken away, and is a map of one again without the last', () => {
    const scene = house();
    addStorey(scene);
    addStorey(scene);
    scene.upper![1].things = [chest('chest', 4.5, 3.5)];

    removeStorey(scene, 2);
    expect(scene.upper).toHaveLength(1);
    expect([floorAtOf(scene, 2), scene.upper![0].things![0].id]).toEqual([2.5, 'chest']);
    removeStorey(scene, 2);
    expect(scene).not.toHaveProperty('upper');
  });

  it('is begun with the outer walls of the one under it, whole, and a floor within them', () => {
    const scene = house();
    scene.things = [...scene.things!, wall('partition', 5, 2, 1, 4), wall('fence', 10, 1, 1, 5)];
    const { walls, floor } = begunOver(scene);

    const covered = walls.flatMap(({ x, y, width, depth }) => {
      const [left, top] = [x - width / 2, y - depth / 2];
      return Array.from(
        { length: width * depth },
        (_, at) => (top + Math.floor(at / width)) * 12 + left + (at % width)
      );
    });
    expect(new Set(covered).size).toBe(7 * 2 + 4 * 2);
    expect([covered.includes(3 * 12 + 5), covered.includes(3 * 12 + 10)]).toEqual([false, false]);
    expect(floor.size).toBe(7 * 6);
    expect(begunOver(createScene(12, 8, 50))).toEqual({ walls: [], floor: new Set() });
  });

  it('takes in the walls at the corners of a house of hexes, which touch none of its floor', () => {
    const scene = createScene(12, 8, 50, GridType.HEX_VERTICAL);
    const grid = cellGridOf(12, 8, 50, GridType.HEX_VERTICAL);
    const cellsOf = (inset: number) =>
      Array.from({ length: grid.cols * grid.rows }, (_, cell) => cell).filter((cell) => {
        const { col, row } = cellColRow(grid, cell);
        return col >= 2 + inset && col <= 8 - inset && row >= 1 + inset && row <= 6 - inset;
      });
    const rooms = cellsOf(1);
    const cells = cellsOf(0).filter((cell) => !rooms.includes(cell));
    scene.things = cells.map((cell) => {
      const { x, y } = cellCenterOf(grid, cell);
      return { ...wall(`wall-${cell}`, 0, 0, 1, 1), x: x / 50, y: y / 50 };
    });

    const { walls, floor } = begunOver(scene);
    expect(walls).toHaveLength(cells.length);
    expect([...floor].sort()).toEqual([...rooms, ...cells].sort());
  });

  it('lays the floor where it is painted, in as few pieces as cover it, ending at the walls along its sides', () => {
    const scene = house();
    addStorey(scene);
    floored(scene, 2, 2, 1, 7, 6);

    const { slabs, floor, floorAt } = storeysLaid(scene, FLAT_GROUND)[1];
    expect([floor.size, slabs.length, floorAt]).toEqual([42, 1, 2.5]);
    expect(slabs[0]).toMatchObject({ col: 2, row: 1, width: 7, height: 6 });
    expect(slabs[0].inset.left).toBeGreaterThan(0);

    scene.things = [];
    expect(storeysLaid(scene, FLAT_GROUND)[1].slabs[0].inset).toEqual({ left: 0, top: 0, right: 0, bottom: 0 });
  });

  it('leaves the floor open over the stairs of the ground that come up to it', () => {
    const scene = house();
    const grid = cellGridOf(12, 8, 50, GridType.SQUARE);
    addStorey(scene);
    floored(scene, 2, 2, 1, 7, 6);
    const look = { width: 1, rise: 2.5, free: true, upTo: 2.5 };
    const flight = flightBetween(sceneGroundOf(scene), grid, { x: 7.5, y: 3.5 }, { x: 3.5, y: 3.5 }, look)!;
    scene.layers.push(reliefLayerOf('relief', stairsLaid([], sceneGroundOf(scene), grid, flight, 'timber'))!);

    const { floor } = storeysLaid(scene, sceneGroundOf(scene))[1];
    const open = [3, 4, 5, 6, 7].filter((col) => !floor.has(3 * 12 + col));
    expect(open.length).toBeGreaterThanOrEqual(4);
    expect(floor.has(4 * 12 + 5)).toBe(true);
  });

  it('leaves the floor open over a stair of blocks on the storey under it as well', () => {
    const scene = house();
    addStorey(scene);
    addStorey(scene);
    floored(scene, 2, 2, 1, 7, 6);
    floored(scene, 3, 2, 1, 7, 6);
    let made = 0;
    const flight = { foot: { x: 7, y: 3.5 }, way: { x: -1, y: 0 }, length: 4, width: 1, low: 0, high: 2.5 };
    const how = { group: 'stair', name: 'stair', picture: 'boards', idOf: () => `step-${made++}` };
    scene.upper![0].things = stepsOfFlight({ ...flight, treads: [] } as never, how);

    const [, second, third] = storeysLaid(scene, FLAT_GROUND);
    expect(second.floor.size).toBe(42);
    expect([3, 4, 5, 6].map((col) => third.floor.has(3 * 12 + col))).toEqual([false, false, false, false]);
    expect(third.floor.has(3 * 12 + 7)).toBe(true);
  });
});

describe('the storeys of a map on a table', () => {
  /** The house with a second storey floored within its walls, a chest and a trap up there. */
  function twoStoreys(gridType = GridType.SQUARE): MapScene {
    const scene = house(gridType);
    addStorey(scene);
    floored(scene, 2, 3, 2, 5, 4);
    scene.upper![0].things = [chest('upstairs', 4.5, 3.5, 0.25)];
    scene.upper![0].layers.push(trap(['4,3']));
    return scene;
  }

  /** What a table holds of a map once it is laid there: every thing of it and of its floors, and what it is painted with. */
  function onTable(scene: MapScene): SceneThing[] {
    const ground = sceneGroundOf(scene);
    return [...thingsOfStoreys(scene, ground), ...slabThingsOf(storeysLaid(scene, ground), ground, () => LOOK)];
  }

  const laidAs = (things: readonly SceneThing[]): LaidThings =>
    Object.fromEntries(things.map((as) => [as.id, { identifier: `block-${as.id}`, as }]));

  it('tells each thing how high it is over the ground and which storey it is of', () => {
    const things = onTable(twoStoreys());
    const [upstairs] = things.filter(({ id }) => id === 'upstairs');
    const slabs = things.filter(({ slab }) => slab);

    expect(upstairs).toMatchObject({ storey: 2, lift: 2.75 });
    expect(things.find(({ id }) => id === 'north')).not.toHaveProperty('storey');
    expect(slabs).toHaveLength(1);
    expect(slabs[0]).toMatchObject({ storey: 2, slab: { cols: 12, rows: 8 } });
    // Walked at the height of the storey, but for the hair that keeps it off the tops of the walls.
    expect(slabs[0].lift + slabs[0].look.height).toBeCloseTo(2.5, 1);
    expect(slabs[0].look.height).toBe(SLAB_THICK);
    expect(slabs.map(({ id }) => storeyOfSlab(id))).toEqual([2]);
    expect(storeyOfSlab('upstairs')).toBeNull();
  });

  it.each([
    ['squares', GridType.SQUARE],
    ['hexes', GridType.HEX_VERTICAL],
  ])('reads a map of %s back storey by storey as it was laid', (_, gridType) => {
    const scene = twoStoreys(gridType);
    const things = onTable(scene);
    const read = storeysOffTable({ ...createScene(12, 8, 50, gridType), things, laid: laidAs(things) });

    expect(storeysOf(read)).toHaveLength(2);
    expect(floorAtOf(read, 2)).toBeCloseTo(2.5, 5);
    expect(read.things!.map(({ id }) => id).sort()).toEqual(['east', 'north', 'south', 'west']);
    expect(read.upper![0].things).toEqual([expect.objectContaining({ id: 'upstairs', lift: 0.25 })]);
    const [was, now] = [scene, read].map((one) => storeysLaid(one, FLAT_GROUND)[1].floor);
    expect([...now].sort()).toEqual([...was].sort());
  });

  it('counts nothing as waiting on a map a table has whole, and the floor of a storey once it is painted over', () => {
    const scene = twoStoreys();
    const laid = { ...scene, laid: laidAs(onTable(scene)) };
    const was = allOnTable(laid);
    const stands = () => true;
    expect(changesWaiting(laid, was, stands)).toBe(0);

    const more = structuredClone(laid);
    floored(more, 2, 8, 2, 1, 1);
    expect(changesWaiting(more, was, stands)).toBe(1);
    expect(arePaintedAlike(upperFloorsOf(more)[2], was.storeys![2])).toBe(false);

    const higher = structuredClone(laid);
    setStoreyRise(higher, 2, 3);
    expect(arePaintedAlike(upperFloorsOf(higher)[2], was.storeys![2])).toBe(true);
    expect(arePaintedAlike(undefined, was.storeys![2])).toBe(false);
  });

  it('counts the floor of a storey as waiting where a piece of it was taken off the table', () => {
    const scene = twoStoreys();
    const laid = { ...scene, laid: laidAs(onTable(scene)) };
    const stands = (identifier: string) => !identifier.startsWith('block-floor');

    expect(changesWaiting(laid, allOnTable(laid), stands)).toBe(1);
  });

  it('brings a map put by up to where its things stand on the table now, each on its storey', () => {
    const scene = twoStoreys();
    const things = onTable(scene);
    const laid = laidAs(things);
    const moved = things.map((thing) => (thing.id === 'upstairs' ? { ...thing, x: 6.5 } : thing));
    const caught = caughtUpWithTable({ ...scene, laid }, laid, { things: moved, laid: laidAs(moved) });

    expect(caught.upper![0].things).toEqual([expect.objectContaining({ id: 'upstairs', x: 6.5, lift: 0.25 })]);
    expect(caught.things).toHaveLength(4);
  });

  it('lays what is painted on a storey to go off underfoot as of that storey, and reads it back there', () => {
    const scene = twoStoreys();
    scene.layers.push(trap(['4,3']));
    expect(triggersOver(scene).map(({ spec }) => spec.trigger.storey)).toEqual(['2']);

    const bare = {
      ...{ cols: 12, rows: 8, cellPx: 50, gridType: GridType.SQUARE, floorImageIdentifier: '' },
      ...{ blockedCells: [], terrainBlocks: [], maskBlocks: [], moveCostBlocks: [], ambienceBlocks: [] },
    };
    const plan = planFunctionPaint(scene, { ...bare, triggerBlocks: [] })!;
    expect(plan.trigger.add.map(({ col, row, spec }) => [col, row, spec.storey])).toEqual([
      [4, 3, ''],
      [4, 3, '2'],
    ]);

    const read = sceneFromTable({ ...bare, triggerBlocks: plan.trigger.add });
    const painted = storeysOf(read).map(({ layers }) =>
      layers.flatMap((layer) =>
        layer.kind === 'function' ? [[Object.keys(layer.cells), layer.spec.trigger.storey]] : []
      )
    );
    expect(painted).toEqual([[[['4,3'], '']], [[['4,3'], '']]]);
    expect(planFunctionPaint(read, { ...bare, triggerBlocks: plan.trigger.add })!.trigger).toEqual({
      add: [],
      remove: [],
    });
  });

  it('takes the traps of a storey off the table once they are painted out of it', () => {
    const scene = twoStoreys();
    scene.upper![0].layers = scene.upper![0].layers.filter(({ kind }) => kind !== 'function');
    scene.upper![0].paintedRoles = ['trigger'];
    const held = { col: 4, row: 3, width: 1, height: 1, spec: { ...DEFAULT_FUNCTION_SPEC.trigger, storey: '2' } };
    const plan = planFunctionPaint(scene, {
      ...{ cols: 12, rows: 8, cellPx: 50, gridType: GridType.SQUARE, floorImageIdentifier: '' },
      ...{ blockedCells: [], terrainBlocks: [], maskBlocks: [], moveCostBlocks: [], ambienceBlocks: [] },
      triggerBlocks: [held],
    })!;

    expect(plan.trigger.remove).toEqual([held]);
  });
});
