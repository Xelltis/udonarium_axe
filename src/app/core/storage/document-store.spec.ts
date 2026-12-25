import { Logger } from '@axe/core/logging/logger';
import { APP_DATABASES, DOCUMENT_DATABASE } from '@axe/core/storage/app-database-names';
import { type DocumentEntry, DocumentStore } from '@axe/core/storage/document-store';
import { MemoryDatabases } from '@axe/testing/memory-database';

const FILE = new File([new Uint8Array([1, 2, 3])], 'rules.pdf', { type: 'application/pdf' });

function entryOf(id: string, extra: Partial<DocumentEntry> = {}): DocumentEntry {
  return { id, name: id, size: 3, openedAt: 1, pages: 0, page: 1, marks: [], ...extra };
}

describe('DocumentStore', () => {
  const store = DocumentStore.instance;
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

  it('is among the databases wiped with the rest of what this browser keeps', () => {
    expect(APP_DATABASES).toContain(DOCUMENT_DATABASE);
  });

  it('keeps a file with what is listed of it, and changes the listing alone', async () => {
    expect(await store.put(entryOf('rules'), FILE)).toBe(true);
    await store.relist(entryOf('rules', { page: 7, marks: [{ page: 7, name: '戦闘' }] }));

    expect(await store.list()).toEqual([entryOf('rules', { page: 7, marks: [{ page: 7, name: '戦闘' }] })]);
    expect([...new Uint8Array(await (await store.fileOf('rules'))!.arrayBuffer())]).toEqual([1, 2, 3]);
  });

  it('drops a document with its file, and leaves the others', async () => {
    await store.put(entryOf('rules'), FILE);
    await store.put(entryOf('story'), FILE);

    await store.remove('rules');

    expect((await store.list())!.map(({ id }) => id)).toEqual(['story']);
    expect(await store.fileOf('rules')).toBeNull();
    expect(databases.rowsOf(DOCUMENT_DATABASE, 'files').size).toBe(1);
  });

  it('answers that a file was not kept where the browser has no room left', async () => {
    vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    databases.full = true;

    expect(await store.put(entryOf('rules'), FILE)).toBe(false);
  });
});
