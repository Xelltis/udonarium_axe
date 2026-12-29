import { Logger } from '@axe/core/logging/logger';
import { KeptDocuments } from '@axe/core/storage/kept-documents';
import { MemoryDatabases } from '@axe/testing/memory-database';

interface Page {
  readonly id: string;
  readonly words: string;
}

describe('KeptDocuments', () => {
  let store: KeptDocuments<Page>;

  beforeEach(() => {
    vi.stubGlobal('indexedDB', new MemoryDatabases());
    store = new KeptDocuments<Page>('axe-test-pages', 'Page');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('keeps documents, changes one from what is kept now and drops one', async () => {
    expect(await store.put({ id: 'a', words: '港' })).toBe(true);
    await store.put({ id: 'b', words: '塔' });

    expect(await store.change('a', (kept) => ({ ...kept, words: `${kept.words}町` }))).toEqual({
      id: 'a',
      words: '港町',
    });
    expect(await store.change('c', (kept) => kept)).toBeNull();
    await store.remove('b');
    expect(await store.list()).toEqual([{ id: 'a', words: '港町' }]);
  });

  it('answers that nothing could be read or written where the browser keeps nothing', async () => {
    vi.spyOn(Logger, 'warn').mockImplementation(() => {});
    vi.stubGlobal('indexedDB', undefined);

    expect(await store.list()).toBeNull();
    expect(await store.put({ id: 'a', words: '' })).toBe(false);
  });
});
