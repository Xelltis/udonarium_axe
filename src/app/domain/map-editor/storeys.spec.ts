import { stepsOfFlight } from '@axe/domain/map-editor/block-stairs';
import { cellCenter } from '@axe/domain/map-editor/grid-cells';
import { flightBetween, stairsLaid } from '@axe/domain/map-editor/ground-shapes';
import { reliefLayerOf } from '@axe/domain/map-editor/relief';
import { roomBuilt } from '@axe/domain/map-editor/room-making';
import { roomStyleOf } from '@axe/domain/map-editor/room-styles';
import {
  type CellLayer,
  createLayer,
  createScene,
  type FunctionLayer,
  type MapScene,
  type SoftStroke,
} from '@axe/domain/map-editor/scene';
import { allOnTable, arePaintedAlike, changesWaiting, upperFloorsOf } from '@axe/domain/map-editor/scene-on-table';
import { eraseCell, hasPaintAt, setCell } from '@axe/domain/map-editor/scene-ops';
import { blockOfThing, type LaidThings, type SceneThing, thingsOfBlocks } from '@axe/domain/map-editor/scene-things';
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
  floorCellsOf,
  floorLaidOver,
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
import { areaOf, cutTo, isWithin } from '@axe/domain/tabletop/convex-outline';
import { drawnBlockOf } from '@axe/domain/tabletop/drawn-block';
import {
  cellCenterOf,
  cellColRow,
  cellCount,
  type CellGrid,
  cellGridOf,
  cellIndexOf,
  cellPolygonOf,
  forEachNeighbourCell,
} from '@axe/domain/tabletop/fog/cell-grid';
import { DEFAULT_FUNCTION_SPEC } from '@axe/domain/tabletop/function-paint';
import { GridType } from '@axe/domain/tabletop/game-table';
import { groundHeightsOn } from '@axe/domain/tabletop/ground/ground-heights';
import { FLAT_GROUND } from '@axe/domain/tabletop/ground/ground-surface';
import { deckLevelsOn } from '@axe/domain/tabletop/move/deck-levels';
import { isOnCut } from '@axe/domain/tabletop/storeys/storey-tag';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { terrainCovers } from '@axe/domain/tabletop/terrain-box';
import { roomBuilder } from '@axe/testing/room-builder';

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
    scene.upper![0].things = stepsOfFlight(flight, how);

    const [, second, third] = storeysLaid(scene, FLAT_GROUND);
    expect(second.floor.size).toBe(42);
    expect([3, 4, 5, 6].map((col) => third.floor.has(3 * 12 + col))).toEqual([false, false, false, false]);
    expect(third.floor.has(3 * 12 + 7)).toBe(true);
  });
});

/** The middles of the cells of a board, in cells. */
function middlesOf(grid: CellGrid): { readonly cell: number; readonly x: number; readonly y: number }[] {
  return Array.from({ length: cellCount(grid) }, (_, cell) => {
    const { x, y } = cellCenterOf(grid, cell);
    return { cell, x: x / grid.sizePx, y: y / grid.sizePx };
  });
}

/** A map floored all over upstairs, with a stair of the ground up to that running so many degrees round. */
function openedByStair(gridType: GridType, turn: number, { width = 2, x = 5, y = 4 } = {}): MapScene {
  const scene = { ...createScene(16, 12, 50, gridType) };
  addStorey(scene);
  floored(scene, 2, 0, 0, 16, 12);
  const grid = cellGridOf(16, 12, 50, gridType);
  const to = { x: x + 4 * Math.cos((turn * Math.PI) / 180), y: y + 4 * Math.sin((turn * Math.PI) / 180) };
  const flight = flightBetween(FLAT_GROUND, grid, { x, y }, to, { width, rise: 2.5, free: true, upTo: 2.5 })!;
  scene.layers.push(reliefLayerOf('relief', stairsLaid([], FLAT_GROUND, grid, flight, 'timber'))!);
  return scene;
}

/**
 * The blocks of a table the pieces of the floors of a map are laid as, and what is built on its upper storeys, each as
 * it reads there.
 */
function upperOnTable(scene: MapScene): Terrain[] {
  const ground = sceneGroundOf(scene);
  const grid = cellGridOf(scene.cols, scene.rows, scene.cellPx, scene.gridType);
  const things = [
    ...slabThingsOf(storeysLaid(scene, ground), ground, () => LOOK),
    ...thingsOfStoreys(scene, ground).filter(({ storey = 1 }) => storey > 1),
  ];
  return things.map((thing) => {
    const { location, storey, rotate } = drawnBlockOf(blockOfThing(thing, grid)!, '', grid);
    const terrain = Terrain.create('block', thing.width, thing.depth, thing.look.height, '', '');
    terrain.location = { name: 'table', x: location.x, y: location.y };
    Object.assign(terrain, { altitude: thing.lift, storey, rotate });
    return terrain;
  });
}

/** The storeys of a map somebody comes to who walks from a cell of it, on foot and by its stairs. */
function walkedTo(scene: MapScene, start: number, startLevel = 0): number[] {
  const ground = sceneGroundOf(scene);
  const grid = cellGridOf(scene.cols, scene.rows, scene.cellPx, scene.gridType);
  const levels = deckLevelsOn(grid, 50, upperOnTable(scene), ground, groundHeightsOn(grid, ground))!;
  const been = new Set([`${start} ${startLevel}`]);
  const waiting: [cell: number, level: number][] = [[start, startLevel]];
  const storeys = new Set<number>();
  while (waiting.length > 0) {
    const [cell, level] = waiting.pop()!;
    storeys.add(levels.storeyOn(cell, level));
    forEachNeighbourCell(grid, cell, (next) => {
      const onto = levels.onto(next, cell, level);
      if (onto < 0 || been.has(`${next} ${onto}`)) return;
      been.add(`${next} ${onto}`);
      waiting.push([next, onto]);
    });
  }
  return [...storeys].sort();
}

describe.each([GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL])(
  'the floor over a stair on a grid of kind %s',
  (gridType) => {
    const grid = cellGridOf(16, 12, 50, gridType);
    const cellArea = areaOf(cellPolygonOf(grid, 40)) / 50 ** 2;

    it.each([0, 30, 60, 77, 90, 210])('is cut to the very sides of it, turned %s degrees', (turn) => {
      const { slabs, wells } = storeysLaid(
        openedByStair(gridType, turn),
        sceneGroundOf(openedByStair(gridType, turn))
      )[1];
      const pieces = slabs.flatMap(({ beside }) =>
        beside ? [beside.cut.map((corner) => ({ x: corner.x + beside.x, y: corner.y + beside.y }))] : []
      );
      const whole = slabs.reduce((sum, slab) => sum + (slab.beside ? 0 : slab.width * slab.height * cellArea), 0);
      const laid = pieces.reduce((sum, piece) => sum + areaOf(piece), whole);

      expect(wells).toHaveLength(1);
      expect(cellCount(grid) * cellArea - laid - areaOf(wells[0])).toBeCloseTo(0, 1);
      for (const piece of pieces) expect(areaOf(cutTo(wells[0], piece))).toBeLessThan(1e-3);
    });

    it.each([
      { turn: 30, x: 5, y: 4 },
      { turn: 0, x: 5, y: 4 },
      { turn: 0, x: 5.5, y: 4.5 },
      { turn: 90, x: 5.5, y: 4.25 },
      { turn: 90, x: 5, y: 4 },
    ])('is stood on in the middle of a cell just where there is some of it there, by a stair from $x,$y', (from) => {
      const scene = openedByStair(gridType, from.turn, { ...from, width: 1 });
      const { floor, wells } = storeysLaid(scene, sceneGroundOf(scene))[1];
      const slabs = upperOnTable(scene);

      for (const { cell, x, y } of middlesOf(grid)) {
        // Whoever stands on the very side of the stair is off the floor by a hair.
        const isFloor = !isWithin(wells[0], { x, y }, 5e-4);
        const isOnTable = slabs.some((slab) => terrainCovers(slab, 50, x * 50, y * 50));
        expect([cell, floor.has(cell), isOnTable]).toEqual([cell, isFloor, isFloor]);
      }
    });

    it.each([0, 45, 90, 200])('is come up to by the stair, turned %s degrees', (turn) => {
      const scene = openedByStair(gridType, turn);
      const ground = sceneGroundOf(scene);
      const start = middlesOf(grid).find(({ x, y }) => ground.heightAt(x, y) === 0)!.cell;
      expect(walkedTo(scene, start)).toEqual([1, 2]);
    });

    it.each([
      { x: 1, y: 0 },
      { x: 0, y: 1 },
    ])('is come up to by a stair of blocks no wider than a cell, climbing by $x,$y', (way) => {
      const scene = createScene(16, 12, 50, gridType);
      addStorey(scene);
      addStorey(scene);
      floored(scene, 2, 0, 0, 16, 12);
      floored(scene, 3, 0, 0, 16, 12);
      const middle = middlesOf(grid).find(({ cell }) => cell === 3 * 16 + 5)!;
      const foot = { x: middle.x - way.x / 2, y: middle.y - way.y / 2 };
      let made = 0;
      const how = { group: 'stair', name: 'stair', picture: '', idOf: () => `step-${made++}` };
      scene.upper![0].things = stepsOfFlight({ foot, way, length: 5, width: 1, low: 0, high: 2.5 }, how);

      expect(walkedTo(scene, 0, 1)).toEqual([2, 3]);
    });
  }
);

describe('the floor over a stair', () => {
  it('is laid in whole cells where the stair fills those it lies in', () => {
    const scene = openedByStair(GridType.SQUARE, 0, { width: 1, x: 5, y: 3.5 });
    const { slabs, floor } = storeysLaid(scene, sceneGroundOf(scene))[1];

    expect(slabs.filter(({ beside }) => beside)).toEqual([]);
    expect(floor.size).toBe(16 * 12 - 4);
  });

  it('ends at the walls along its side where a stair takes a part of the cells there too', () => {
    const scene = { ...openedByStair(GridType.SQUARE, 0, { width: 1, x: 5, y: 2 }) };
    scene.upper![0].layers = [];
    floored(scene, 2, 3, 1, 8, 6);
    scene.things = [wall('north', 3, 1, 8, 1)];
    const { slabs } = storeysLaid(scene, sceneGroundOf(scene))[1];
    const beside = slabs.flatMap((slab) => (slab.beside && slab.row === 1 ? [slab.beside] : []));

    expect(beside.length).toBeGreaterThan(0);
    expect(new Set(beside.map(({ y }) => Math.round(y * 100) / 100))).toEqual(new Set([1.02]));
  });
});

describe('the cells the floor of a storey is laid in', () => {
  it.each([GridType.SQUARE, GridType.HEX_VERTICAL])(
    'are those with paint in the middle, by what was done to each last, as strokes go on and are wiped, on grid %s',
    (gridType) => {
      const scene = createScene(16, 12, 50, gridType);
      const layer = createLayer('cell', 'floor') as CellLayer;
      scene.layers = [layer];
      let seed = 7;
      const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      const check = () => {
        const floor = floorCellsOf(scene);
        for (let cell = 0; cell < 16 * 12; cell++) {
          const [col, row] = [cell % 16, Math.floor(cell / 16)];
          const { x, y } = cellCenter(gridType, col, row, 1);
          expect([cell, floor.has(cell)]).toEqual([cell, hasPaintAt(layer, x, y, col, row)]);
        }
      };
      for (let act = 0; act < 14; act++) {
        if (act % 3 === 0) {
          const [col, row] = [Math.floor(random() * 16), Math.floor(random() * 12)];
          setCell(layer, col, row, { type: 'solid', color: '#806040' });
          eraseCell(layer, (col + 3) % 16, row);
          check();
          continue;
        }
        const points = [random() * 16, random() * 12];
        const fill = act % 4 === 1 ? null : ({ type: 'solid', color: '#446688' } as const);
        const stroke = { points, radius: 0.6 + random(), rough: 0, fill } as unknown as SoftStroke;
        layer.strokes = [...(layer.strokes ?? []), stroke];
        check();
        // The hand goes on in the same stroke.
        for (let more = 0; more < 4; more++) {
          points.push(random() * 16, random() * 12);
          check();
        }
      }
      expect(floorCellsOf(scene).size).toBeGreaterThan(20);
    }
  );
});

describe('laying the storeys out over and over', () => {
  it('has the very pieces of a floor it had where nothing of it changed, for nothing to be made of them anew', () => {
    const scene = openedByStair(GridType.HEX_VERTICAL, 30);
    const ground = sceneGroundOf(scene);
    const before = storeysLaid(scene, ground);
    const thingsOf = (laid: ReturnType<typeof storeysLaid>, look = LOOK) => slabThingsOf(laid, ground, () => look);
    const was = thingsOf(before);

    scene.upper![0].things = [chest('chest', 2, 2)];
    scene.upper![0].layers.push(trap(['1,1']));
    const still = storeysLaid(scene, ground, before);
    expect(still[1].slabs).toBe(before[1].slabs);
    expect(storeysLaid(scene, ground, still)[1].cells).toBe(still[1].cells);
    expect(thingsOf(still).every((thing, at) => thing === was[at])).toBe(true);
    expect(thingsOf(still, { ...LOOK, top: 'tiles' })[0].look.images.floor).toBe('tiles');

    // One cell wiped out of the floor, far from the stair: all the other pieces are as they were.
    const [floor] = scene.upper![0].layers as CellLayer[];
    delete floor.cells['15,11'];
    const wiped = storeysLaid(scene, ground, still);
    const known = new Set(before[1].slabs);
    expect(wiped[1].slabs).toHaveLength(before[1].slabs.length - 1);
    expect(wiped[1].slabs.every((slab) => known.has(slab))).toBe(true);

    // The stair turned otherwise cuts it otherwise.
    const turned = openedByStair(GridType.HEX_VERTICAL, 90);
    const cut = storeysLaid(turned, sceneGroundOf(turned), before);
    expect(cut).toEqual(storeysLaid(turned, sceneGroundOf(turned)));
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

  it.each([GridType.SQUARE, GridType.HEX_VERTICAL])(
    'reads a floor cut along the stairs up to it back as it was laid, on a grid of kind %s',
    (gridType) => {
      const scene = openedByStair(gridType, 30, { width: 1.5 });
      // A storey more, come up to by a stair of blocks.
      addStorey(scene);
      floored(scene, 3, 0, 0, 16, 12);
      let made = 0;
      const flight = { foot: { x: 9.1, y: 9.3 }, way: { x: 1, y: 0 }, length: 4, width: 1.3, low: 0, high: 2.5 };
      const how = { group: 'stair', name: 'stair', picture: 'boards', idOf: () => `step-${made++}` };
      scene.upper![0].things = stepsOfFlight(flight, how);
      const grid = cellGridOf(16, 12, 50, gridType);
      const things = onTable(scene);
      expect(new Set(things.map(({ id }) => id)).size).toBe(things.length);
      expect(things.filter(({ slab }) => slab?.cut).map(({ storey }) => storey)).toEqual(
        expect.arrayContaining([2, 3])
      );

      const blocks = things.map((thing) => ({ ...blockOfThing(thing, grid)!, identifier: `block-${thing.id}` }));
      const { things: read, laid } = thingsOfBlocks(blocks, grid, () => `read-${made++}`);
      const relief = scene.layers.filter(({ kind }) => kind === 'relief');
      const back = storeysOffTable({ ...createScene(16, 12, 50, gridType), layers: relief, things: read, laid });

      expect(back.upper![0].things!.every(({ step, group }) => step && group === 'stair')).toBe(true);
      const again = onTable(back);
      const known = new Map(Object.values(back.laid!).map(({ identifier, as }) => [as.id, identifier]));
      for (const { id, storey, slab } of again.filter((thing) => thing.slab)) {
        const was = things.find((thing) => `block-${thing.id}` === known.get(id));
        expect([id, was?.id, was?.storey, was?.slab]).toEqual([id, id, storey, slab]);
      }
      expect(again).toHaveLength(things.length);
      // To the last figure, for no floor to be told as changed that is not.
      const slabsOf = (one: MapScene) => storeysLaid(one, sceneGroundOf(one)).map(({ slabs }) => slabs);
      expect(slabsOf(back)).toEqual(slabsOf(scene));
    }
  );

  it('reads what a stair leaves of a cell back as that cell, though the box of it be over the next', () => {
    // The corners of the stair come to lie here and there in their cells.
    for (const at of [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9]) {
      const scene = openedByStair(GridType.HEX_VERTICAL, 90, { x: 5 + at, y: 4 + 0.7 * at, width: 1.5 });
      const cut = storeysLaid(scene, sceneGroundOf(scene))[1].slabs.filter(({ beside }) => beside);
      // Floor is left on none but the cells the stair takes a part of.
      scene.upper![0].layers = [];
      for (const { col, row } of cut) floored(scene, 2, col, row, 1, 1);
      const things = onTable(scene);
      const read = storeysOffTable({ ...createScene(16, 12, 50, GridType.HEX_VERTICAL), things, laid: laidAs(things) });

      const painted = Object.keys((read.upper![0].layers[0] as CellLayer).cells).sort();
      expect(painted).toEqual([...new Set(cut.map(({ col, row }) => `${col},${row}`))].sort());
    }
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

describe('the floor of a storey over a house that goes round a court', () => {
  const builder = roomBuilder(GridType.SQUARE, 24, 18);
  const { grid } = builder;
  const boxes = [
    { col: 2, row: 2, width: 16, height: 7 },
    { col: 2, row: 8, width: 6, height: 6 },
    { col: 12, row: 8, width: 6, height: 6 },
  ];
  const walls = boxes.reduce<SceneThing[]>(
    (held, box) => roomBuilt(held, box, roomStyleOf('mudHouse'), 2, builder),
    []
  );
  const floor = new Set(
    boxes.flatMap(({ col, row, width, height }) =>
      Array.from({ length: width * height }, (_, at) =>
        cellIndexOf(grid, col + (at % width), row + Math.floor(at / width))
      )
    )
  );

  it('ends at every wall round it, on the side of the court as well', () => {
    const { slabs } = floorLaidOver(floor, [], walls, grid);
    const reach = (x: number, y: number) =>
      slabs.some(({ col, row, width, height, inset, beside }) => {
        if (beside) return isOnCut(beside.cut, x - beside.x, y - beside.y);
        const isAcross = x > col + inset.left && x < col + width - inset.right;
        return isAcross && y > row + inset.top && y < row + height - inset.bottom;
      });
    // Over the rooms and the walls between them, and a little way past the line of a wall at most.
    for (const [x, y] of [
      [5.5, 5.5],
      [9.5, 5.5],
      [4.5, 8.5],
      [14.5, 11.5],
      [9.5, 8.4],
    ])
      expect([x, y, reach(x, y)]).toEqual([x, y, true]);
    for (const [x, y] of [
      [9.5, 8.7],
      [7.7, 8.7],
      [12.3, 8.7],
      [8.6, 8.9],
      [7.7, 11.5],
      [12.3, 11.5],
      [10.5, 8.9],
    ])
      expect([x, y, reach(x, y)]).toEqual([x, y, false]);
    expect(slabs.length).toBeLessThan(16);
  });
});
