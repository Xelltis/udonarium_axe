import { Logger } from '@axe/core/logging/logger';
import { APP_DATABASES, SHELF_DATABASE } from '@axe/core/storage/app-database-names';
import { type ShelfItem, ShelfStore } from '@axe/core/storage/shelf-store';
import { MemoryDatabases } from '@axe/testing/memory-database';

const PICTURE = new File([new Uint8Array([1, 2, 3, 4])], 'aa.webp', { type: 'image/webp' });
const OTHER_PICTURE = new File([new Uint8Array([5, 6])], 'bb.webp', { type: 'image/webp' });

function thing(id: string, files: readonly File[], extra: Partial<ShelfItem['entry']> = {}): ShelfItem {
  return {
    entry: { id, kind: 'piece', name: `${id} by name`, folder: '', tag: 'character', savedAt: 10, ...extra },
    files: [new File([`<character name="${id}"/>`], 'data.xml', { type: 'text/plain' }), ...files],
  };
}

describe('ShelfStore', () => {
  const store = ShelfStore.instance;
  let databases: MemoryDatabases;

  beforeEach(() => {
    databases = new MemoryDatabases();
    vi.stubGlobal('indexedDB', databases);
    store.reset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    store.reset();
  });

  const assets = () => databases.rowsOf(SHELF_DATABASE, 'assets');

  it('is among the databases wiped with the rest of what this browser keeps', () => {
    expect(APP_DATABASES).toContain(SHELF_DATABASE);
  });

  it('gives a thing back as the files it was saved as, and lists how large it is', async () => {
    await store.put([thing('mina', [PICTURE])]);

    const files = (await store.filesOf('mina'))!;
    expect(files.map(({ name, type }) => [name, type])).toEqual([
      ['data.xml', 'text/plain'],
      ['aa.webp', 'image/webp'],
    ]);
    expect(await files[0].text()).toBe('<character name="mina"/>');
    expect([...new Uint8Array(await files[1].arrayBuffer())]).toEqual([1, 2, 3, 4]);
    expect(await store.list()).toEqual([
      expect.objectContaining({
        id: 'mina',
        name: 'mina by name',
        textBytes: 24,
        assets: [{ key: expect.any(String), size: 4 }],
      }),
    ]);
  });

  it('keeps one picture two things came with once, until neither is there', async () => {
    await store.put([thing('mina', [PICTURE]), thing('akira', [PICTURE, OTHER_PICTURE])]);
    expect(assets().size).toBe(2);

    const [mina, akira] = (await store.list())!;
    await store.relist([{ ...akira, removedAt: 5 }]);
    await store.sweep(6);
    expect(assets().size).toBe(1);
    expect(await store.filesOf('mina')).toHaveLength(2);
    expect(await store.filesOf('akira')).toBeNull();

    await store.relist([{ ...mina, removedAt: 5 }]);
    await store.sweep(6);
    expect(assets().size).toBe(0);
    expect(await store.list()).toEqual([]);
  });

  it('leaves what was only just taken off to be put back', async () => {
    await store.put([thing('mina', [PICTURE])]);
    const [mina] = (await store.list())!;
    await store.relist([{ ...mina, removedAt: 100 }]);

    await store.sweep(50);

    expect(await store.filesOf('mina')).toHaveLength(2);
  });

  it('puts a thing in the place of the one of its id, and drops those named with it', async () => {
    await store.put([thing('mina', [PICTURE]), thing('old', [])]);

    await store.put([thing('mina', [OTHER_PICTURE], { savedAt: 20 })], ['old']);

    expect((await store.list())!.map(({ id, savedAt }) => [id, savedAt])).toEqual([['mina', 20]]);
    expect((await store.filesOf('mina'))!.map(({ name }) => name)).toEqual(['data.xml', 'bb.webp']);
  });

  it('keeps nothing of what there is no room for, and leaves the rest as it was', async () => {
    vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    await store.put([thing('mina', [PICTURE])]);
    databases.full = true;

    expect(await store.put([thing('akira', [OTHER_PICTURE])], ['mina'])).toBeNull();

    expect((await store.list())!.map(({ id }) => id)).toEqual(['mina']);
  });

  it('comes to nothing where the browser keeps nothing for the site', async () => {
    vi.stubGlobal('indexedDB', undefined);
    store.reset();

    expect(await store.list()).toBeNull();
    expect(await store.put([thing('mina', [])])).toBeNull();
    expect(await store.filesOf('mina')).toBeNull();
  });
});
