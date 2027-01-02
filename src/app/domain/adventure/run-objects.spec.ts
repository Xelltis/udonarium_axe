import { ObjectStore } from '@axe/core/sync/object-store';
import { keepRoused, objectsOfTable, readRoused, thingsByBlock } from '@axe/domain/adventure/run-objects';
import { GROUND } from '@axe/domain/rules5e/battle-ground';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { mapModelOf } from '@axe/testing/map-models';

const GRID = cellGridOf(12, 6, 50, GridType.SQUARE);
const store = ObjectStore.instance;

afterEach(() => {
  for (const object of store.getObjects()) store.remove(object);
  store.clearDeleteHistory();
});

function stands(model: string, col: number, row: number, { width = 1, depth = 1 } = {}): Terrain {
  const made = Terrain.create(model, width, depth, 1, '', '');
  made.location = { name: 'table', x: col * 50, y: row * 50 };
  made.modelIdentifier = mapModelOf(model);
  return made;
}

const chest = { id: 'c1', kind: 'treasureChest', x: 2, y: 1, w: 1, h: 1, done: false };
const of = (over: object = {}) => ({ things: '', worn: '', roused: '', ...over });

describe('the things of a floor that magic may put life into', () => {
  it('are those that stand loose about it, each over all of its cells, by what they are drawn with', () => {
    const table = stands('prop_tableWood', 5, 1, { width: 2 });
    const barrel = stands('aged_barrel', 8, 1);
    const all = [
      table,
      barrel,
      stands('prop_shrine', 1, 4),
      stands('prop_forge', 3, 4),
      stands('aged_barrel_open', 9, 4),
    ];
    const found = objectsOfTable(of(), GRID, all);
    expect(found.map(({ id, kind, at }) => [id, kind, at])).toEqual([
      [table.identifier, 'tableWood', 17],
      [barrel.identifier, 'barrel', 20],
    ]);
    expect(found[0].cells).toEqual([17, 18]);
    expect(found[1].bars & GROUND.solid).not.toBe(0);
  });

  it('are none that hang on the walls of the table or stand on a board', () => {
    const barrel = stands('prop_barrel', 5, 1);
    expect(objectsOfTable(of(), GRID, [barrel])).toHaveLength(1);
    for (const surface of ['north-wall', 'some-board']) {
      barrel.location = { ...barrel.location, surface };
      expect([surface, objectsOfTable(of(), GRID, [barrel])]).toEqual([surface, []]);
    }
  });

  it('go by what the party strikes them by where there is something in them, with the harm they have had', () => {
    const block = stands('prop_treasureChest', 2, 1);
    const crate = stands('prop_crate', 6, 1);
    const things = JSON.stringify([chest]);
    const [before] = objectsOfTable(of({ things }), GRID, [block, crate]);
    expect(before.struckAs).toBe('fix:thing:treasureChest:c1');
    expect(before.harm).toBeUndefined();
    const run = of({
      things,
      worn: JSON.stringify({ [before.struckAs!]: 4 }),
      roused: JSON.stringify({ out: {}, harm: { [crate.identifier]: 7, [block.identifier]: 1 } }),
    });
    expect(objectsOfTable(run, GRID, [block, crate]).map(({ harm }) => harm)).toEqual([4, 7]);
    expect([...thingsByBlock(things, GRID, [block, crate]).keys()]).toEqual([block]);
    expect(thingsByBlock(JSON.stringify([{ ...chest, done: true }]), GRID, [block]).size).toBe(0);
  });

  it('are found by reading where each block stands but once, however many of them there are', () => {
    const blocks = Array.from({ length: 6 }, (_, col) => stands('prop_treasureChest', col, 1));
    const read = vi.spyOn(Terrain.prototype, 'width', 'get');
    const all = blocks.map((_, col) => ({ ...chest, id: `c${col}`, x: col }));

    expect([...thingsByBlock(JSON.stringify(all), GRID, blocks).keys()]).toEqual(blocks);
    expect(read).toHaveBeenCalledTimes(blocks.length);
    read.mockRestore();
  });
});

describe('what is kept of the things magic has put life into', () => {
  it('comes back as it was written, and is nothing once there is nothing to keep', () => {
    const run = { roused: '' };
    const kept = { out: { m: { xml: '<terrain/>', floor: 2, thing: chest } }, harm: { t: 5 } };
    keepRoused(run, kept as never);
    expect(readRoused(run.roused)).toEqual({
      out: { m: { xml: '<terrain/>', floor: 2, thing: chest } },
      harm: { t: 5 },
    });
    keepRoused(run, { out: {}, harm: {} });
    expect(run.roused).toBe('');
  });

  it('leaves out what says too little', () => {
    const roused = JSON.stringify({ out: { a: {}, b: { xml: '<t/>' } }, harm: { x: 'much', y: 0, z: 3 } });
    expect(readRoused(roused)).toEqual({ out: { b: { xml: '<t/>', floor: 0 } }, harm: { z: 3 } });
    expect(readRoused('nothing of the kind')).toEqual({ out: {}, harm: {} });
  });
});
