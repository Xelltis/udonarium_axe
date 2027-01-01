import { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import { keptOfBlocks } from '@axe/domain/adventure/kept-blocks';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { Terrain } from '@axe/domain/tabletop/terrain';

describe('keptOfBlocks', () => {
  const grid = cellGridOf(20, 20, 50, GridType.SQUARE);
  const read = vi.fn((_on: unknown, blocks: readonly Terrain[]) =>
    blocks.map((one) => `${one.location.x}:${one.width}`)
  );
  let blocks: Terrain[];

  beforeEach(() => {
    read.mockClear();
    blocks = ['壁', '箱'].map((name) => Terrain.create(name, 2, 1, 1, '', ''));
  });
  afterEach(() => blocks.forEach((one) => one.destroy()));

  it('hands back the same reading for as long as no block has changed, however often it is asked', () => {
    const kept = keptOfBlocks(read);
    const first = kept(grid, blocks);
    expect(kept({ ...grid }, [...blocks])).toBe(first);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('reads again at once for a block moved, one whose size is changed, and one changed in the middle of a batch', () => {
    const kept = keptOfBlocks(read);
    kept(grid, blocks);
    blocks[0].location = { ...blocks[0].location, x: 150 };
    expect(kept(grid, blocks)[0]).toBe('150:2');
    blocks[0].commonDataElement!.getFirstElementByName('width')!.value = 3;
    expect(kept(grid, blocks)[0]).toBe('150:3');
    GameObject.batch(() => {
      blocks[1].location = { ...blocks[1].location, x: 300 };
      expect(kept(grid, blocks)[1]).toBe('300:2');
    });
  });

  it('reads again for what another seat changed, for other blocks and for another grid', () => {
    const kept = keptOfBlocks(read);
    kept(grid, blocks);
    const context = blocks[0].toContext();
    const attributes = { ...(context.syncData['attributes'] as object), location: { name: 'table', x: 450, y: 0 } };
    blocks[0].apply({ ...context, syncData: { ...context.syncData, attributes } });
    expect(kept(grid, blocks)[0]).toBe('450:2');
    expect(kept(grid, blocks.slice(1))).toHaveLength(1);
    read.mockClear();
    kept({ ...grid, sizePx: 60 }, blocks.slice(1));
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('counts a change for the kind of thing changed alone, put in and taken out as well', () => {
    const store = ObjectStore.instance;
    const count = () => store.changesOf(Terrain.aliasName);
    const before = count();
    const made = Terrain.create('柱', 1, 1, 1, '', '');
    expect(count()).toBeGreaterThan(before);
    const made0 = count();
    made.destroy();
    expect(count()).toBeGreaterThan(made0);
    const settled = count();
    store.noteChange('character');
    expect(count()).toBe(settled);
  });
});
