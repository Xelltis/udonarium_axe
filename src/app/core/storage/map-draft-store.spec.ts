import { Logger } from '@axe/core/logging/logger';
import { type MapDraft, MapDraftStore } from '@axe/core/storage/map-draft-store';
import { MemoryDatabases } from '@axe/testing/memory-database';

function draft(id: string, savedAt: number, pictures: readonly string[] = []): MapDraft {
  return {
    id,
    table: 'table',
    tableName: '地下1階',
    tablePicture: 'floor',
    savedAt,
    waiting: 1,
    scene: '{}',
    onTable: '{}',
    pictures,
  };
}

describe('MapDraftStore', () => {
  let store: MapDraftStore;

  beforeEach(() => {
    vi.stubGlobal('indexedDB', new MemoryDatabases());
    store = new MapDraftStore();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('keeps maps with their pictures, the one kept last first', async () => {
    await store.put(draft('old', 1), new Map());
    await store.put(draft('new', 2, ['a']), new Map([['a', new Blob(['forest'], { type: 'image/webp' })]]));

    expect((await store.list())!.map(({ id }) => id)).toEqual(['new', 'old']);
    const pictures = await store.picturesOf(draft('new', 2, ['a', 'never kept']));
    expect([...pictures.keys()]).toEqual(['a']);
    expect(await pictures.get('a')!.text()).toBe('forest');
  });

  it('leaves the pictures kept already as they are where a map is written again without them', async () => {
    await store.put(draft('map', 1, ['a']), new Map([['a', new Blob(['forest'])]]));
    await store.put(draft('map', 2, ['a']), new Map());

    expect(await (await store.picturesOf(draft('map', 2, ['a']))).get('a')!.text()).toBe('forest');
  });

  it('drops a map with its pictures and no other', async () => {
    await store.put(draft('one', 1, ['a']), new Map([['a', new Blob(['1'])]]));
    await store.put(draft('two', 2, ['a']), new Map([['a', new Blob(['2'])]]));

    expect(await store.remove(draft('one', 1, ['a']))).toBe(true);

    expect((await store.list())!.map(({ id }) => id)).toEqual(['two']);
    expect((await store.picturesOf(draft('one', 1, ['a']))).size).toBe(0);
    expect((await store.picturesOf(draft('two', 2, ['a']))).size).toBe(1);
  });

  it('answers that nothing could be kept or read where the browser keeps nothing', async () => {
    vi.spyOn(Logger, 'warn').mockImplementation(() => {});
    vi.stubGlobal('indexedDB', undefined);

    expect(await store.put(draft('one', 1), new Map())).toBe(false);
    expect(await store.list()).toBeNull();
    expect((await store.picturesOf(draft('one', 1, ['a']))).size).toBe(0);
  });
});
