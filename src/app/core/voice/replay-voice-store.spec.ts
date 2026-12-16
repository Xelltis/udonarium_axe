import { Logger } from '@axe/core/logging/logger';
import { REPLAY_VOICE_DATABASE } from '@axe/core/storage/app-database-names';
import { type ReplayVoicePieceInput, ReplayVoiceStore } from '@axe/core/voice/replay-voice-store';

type Row = Record<string, unknown>;

interface FakeRequest<T> {
  result: T | undefined;
  error: unknown;
  onsuccess: (() => void) | null;
  onerror: (() => void) | null;
}

/** A table of rows, keyed by their `id` where it has a key path and by the key given otherwise. */
class FakeTable {
  readonly rows = new Map<number, Row | unknown>();
  readonly indexes = new Set<string>();
  nextId = 1;
  refuseWrites = false;

  constructor(readonly keyPath: string | null) {}

  createIndex(name: string): void {
    this.indexes.add(name);
  }
}

/** A transaction that answers each request in a microtask and completes once none is left. */
class FakeTransaction {
  error: unknown = null;
  oncomplete: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  private pending = 0;
  private settled = false;

  constructor(
    private readonly tables: Map<string, FakeTable>,
    private readonly names: readonly string[]
  ) {}

  objectStore(name: string): FakeObjectStore {
    if (!this.names.includes(name)) throw new DOMException(`${name} is not in the transaction`, 'NotFoundError');
    return new FakeObjectStore(this, this.tables.get(name)!);
  }

  request<T>(work: () => T): FakeRequest<T> {
    const request: FakeRequest<T> = { result: undefined, error: null, onsuccess: null, onerror: null };
    this.pending++;
    queueMicrotask(() => {
      try {
        request.result = work();
        request.onsuccess?.();
      } catch (reason) {
        request.error = reason;
        this.error = reason;
        request.onerror?.();
      }
      this.pending--;
      queueMicrotask(() => this.finish());
    });
    return request;
  }

  private finish(): void {
    if (this.settled || this.pending > 0) return;
    this.settled = true;
    if (this.error) this.onabort?.();
    else this.oncomplete?.();
  }
}

class FakeObjectStore {
  constructor(
    private readonly transaction: FakeTransaction,
    private readonly table: FakeTable
  ) {}

  add(row: Row): FakeRequest<number> {
    return this.transaction.request(() => {
      if (this.table.refuseWrites) throw new DOMException('full', 'QuotaExceededError');
      const id = this.table.nextId++;
      this.table.rows.set(id, { ...row, id });
      return id;
    });
  }

  put(value: unknown, key: number): FakeRequest<number> {
    return this.transaction.request(() => {
      if (this.table.refuseWrites) throw new DOMException('full', 'QuotaExceededError');
      this.table.rows.set(key, value);
      return key;
    });
  }

  get(key: number): FakeRequest<unknown> {
    return this.transaction.request(() => this.table.rows.get(key));
  }

  getAll(): FakeRequest<unknown[]> {
    return this.transaction.request(() => [...this.table.rows.values()]);
  }

  delete(key: number): FakeRequest<undefined> {
    return this.transaction.request(() => {
      this.table.rows.delete(key);
      return undefined;
    });
  }

  clear(): FakeRequest<undefined> {
    return this.transaction.request(() => {
      this.table.rows.clear();
      return undefined;
    });
  }

  index(name: string) {
    const rowsOf = (key: unknown) => [...this.table.rows.entries()].filter(([, row]) => (row as Row)[name] === key);
    return {
      getAll: (key: unknown) => this.transaction.request(() => rowsOf(key).map(([, row]) => row)),
      getAllKeys: (key: unknown) => this.transaction.request(() => rowsOf(key).map(([id]) => id)),
    };
  }
}

class FakeDatabase {
  readonly tables = new Map<string, FakeTable>();
  onversionchange: (() => void) | null = null;
  onclose: (() => void) | null = null;
  readonly objectStoreNames = { contains: (name: string) => this.tables.has(name) };

  createObjectStore(name: string, options?: { keyPath: string; autoIncrement: boolean }): FakeTable {
    const table = new FakeTable(options?.keyPath ?? null);
    this.tables.set(name, table);
    return table;
  }

  transaction(names: string[]): FakeTransaction {
    return new FakeTransaction(this.tables, names);
  }

  close(): void {
    return;
  }
}

function fakeIndexedDb(database: FakeDatabase) {
  let upgraded = false;
  return {
    opened: [] as string[],
    open(name: string) {
      this.opened.push(name);
      const request = {
        result: undefined as FakeDatabase | undefined,
        error: null,
        onsuccess: null as (() => void) | null,
        onerror: null as (() => void) | null,
        onupgradeneeded: null as (() => void) | null,
      };
      queueMicrotask(() => {
        request.result = database;
        if (!upgraded) {
          upgraded = true;
          request.onupgradeneeded?.();
        }
        request.onsuccess?.();
      });
      return request;
    },
  };
}

function piece(recordingId: number, startedAt: number, bytes = 'voice'): ReplayVoicePieceInput {
  return {
    recordingId,
    userId: 'user-a',
    name: 'Alice',
    startedAt,
    endedAt: startedAt + 1_000,
    space: 'cave',
    blob: new Blob([bytes], { type: 'audio/webm' }),
  };
}

describe('ReplayVoiceStore', () => {
  let database: FakeDatabase;
  let indexedDb: ReturnType<typeof fakeIndexedDb>;
  let store: ReplayVoiceStore;

  beforeEach(() => {
    database = new FakeDatabase();
    indexedDb = fakeIndexedDb(database);
    vi.stubGlobal('indexedDB', indexedDb);
    vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    store = new ReplayVoiceStore();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('keeps the voices in a database of their own, the pieces indexed by recording and their files apart', async () => {
    await store.list(1);

    expect(indexedDb.opened).toEqual([REPLAY_VOICE_DATABASE]);
    expect([...database.tables.keys()]).toEqual(['pieces', 'sounds']);
    expect(database.tables.get('pieces')!.keyPath).toBe('id');
    expect([...database.tables.get('pieces')!.indexes]).toEqual(['recordingId']);
    expect(database.tables.get('sounds')!.keyPath).toBeNull();
  });

  it('lists a piece without its file, and reads the file back on its own as bytes it kept', async () => {
    const id = await store.add(piece(1, 5_000, 'hello'));

    const listed = await store.list(1);
    expect(listed).toEqual([
      {
        id,
        recordingId: 1,
        userId: 'user-a',
        name: 'Alice',
        startedAt: 5_000,
        endedAt: 6_000,
        space: 'cave',
        type: 'audio/webm',
        byteSize: 5,
      },
    ]);
    expect(database.tables.get('sounds')!.rows.get(id!)).toEqual({
      type: 'audio/webm',
      bytes: expect.any(ArrayBuffer),
    });
    const blob = await store.read(id!);
    expect(blob?.type).toBe('audio/webm');
    expect(await blob?.text()).toBe('hello');
  });

  it('lists only the pieces of the recording asked for, in the order they were heard', async () => {
    await store.add(piece(1, 9_000));
    await store.add(piece(2, 1_000));
    await store.add(piece(1, 3_000));

    expect((await store.list(1)).map((row) => row.startedAt)).toEqual([3_000, 9_000]);
    expect(await store.recordingIds()).toEqual([1, 2]);
  });

  it('deletes the pieces of one recording with their files, leaving the others', async () => {
    const kept = await store.add(piece(2, 1_000));
    await store.add(piece(1, 3_000));
    await store.add(piece(1, 4_000));

    await store.removeRecording(1);

    expect(await store.list(1)).toEqual([]);
    expect(await store.recordingIds()).toEqual([2]);
    expect([...database.tables.get('sounds')!.rows.keys()]).toEqual([kept]);
  });

  it('answers null where the piece could not be written, keeping nothing of it', async () => {
    await store.list(1);
    database.tables.get('pieces')!.refuseWrites = true;

    expect(await store.add(piece(1, 1_000))).toBeNull();
    expect(await store.list(1)).toEqual([]);
  });

  it('keeps nothing and reads nothing where the browser has no IndexedDB', async () => {
    vi.stubGlobal('indexedDB', undefined);
    const bare = new ReplayVoiceStore();

    expect(bare.isAvailable()).toBe(false);
    expect(await bare.add(piece(1, 1_000))).toBeNull();
    expect(await bare.list(1)).toEqual([]);
    expect(await bare.read(1)).toBeNull();
  });
});
