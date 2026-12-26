/** A request the database below answers a moment after it is made, as a browser's does. */
interface MemoryRequest<T> {
  result: T;
  error: unknown;
  onsuccess: (() => void) | null;
  onerror: (() => void) | null;
}

type Rows = Map<IDBValidKey, unknown>;

/** A value as a store hands it over: a copy, or a file as it is, which nothing changes and this page cannot copy. */
function copyOf<T>(value: T): T {
  return value instanceof Blob ? value : structuredClone(value);
}

/**
 * A stand-in for the browser's databases, held in memory for as long as a spec runs, with as much of them as
 * the app's own stores ask for. A transaction works on a copy of its stores that, where it writes, takes
 * their place once it is done, so one that fails leaves everything as it was.
 */
export class MemoryDatabases {
  private readonly databases = new Map<string, Map<string, { readonly keyPath: string | null; rows: Rows }>>();
  /** Fails every write from now on, as a browser with no room left does. */
  full = false;

  /** What a store holds now, by key. */
  rowsOf(database: string, store: string): ReadonlyMap<IDBValidKey, unknown> {
    return this.databases.get(database)?.get(store)?.rows ?? new Map();
  }

  open(name: string): unknown {
    const isNew = !this.databases.has(name);
    const stores = this.databases.get(name) ?? new Map<string, { readonly keyPath: string | null; rows: Rows }>();
    this.databases.set(name, stores);
    const request = {
      result: {
        objectStoreNames: { contains: (store: string) => stores.has(store) },
        createObjectStore: (store: string, options?: IDBObjectStoreParameters) => {
          stores.set(store, { keyPath: (options?.keyPath as string | undefined) ?? null, rows: new Map() });
        },
        close: () => undefined,
        transaction: (names: readonly string[], mode?: IDBTransactionMode) => this.begin(stores, names, mode),
      },
      onupgradeneeded: null as (() => void) | null,
      onsuccess: null as (() => void) | null,
    };
    queueMicrotask(() => {
      if (isNew) request.onupgradeneeded?.();
      request.onsuccess?.();
    });
    return request;
  }

  private begin(
    stores: Map<string, { readonly keyPath: string | null; rows: Rows }>,
    names: readonly string[],
    mode: IDBTransactionMode = 'readonly'
  ): unknown {
    const working = new Map(names.map((name) => [name, new Map(stores.get(name)?.rows)]));
    const transaction = {
      error: null as unknown,
      oncomplete: null as (() => void) | null,
      onabort: null as (() => void) | null,
      objectStore: (name: string) => {
        const rows = working.get(name);
        if (!rows) throw new DOMException(name, 'NotFoundError');
        const keyPath = stores.get(name)?.keyPath ?? null;
        return {
          getAll: () => ask(() => copyOf([...rows.values()])),
          getAllKeys: () => ask(() => [...rows.keys()]),
          get: (key: IDBValidKey) => ask(() => copyOf(rows.get(key))),
          count: (key: IDBValidKey) => ask(() => (rows.has(key) ? 1 : 0)),
          put: (value: Record<string, unknown>, key?: IDBValidKey) =>
            ask(() => {
              if (this.full) throw new DOMException('full', 'QuotaExceededError');
              const at = keyPath ? (value[keyPath] as IDBValidKey) : (key as IDBValidKey);
              rows.set(at, copyOf(value));
              return at;
            }),
          delete: (key: IDBValidKey) => ask(() => void rows.delete(key)),
        };
      },
    };
    let pending = 0;
    const settle = () => {
      if (pending > 0) return;
      if (transaction.error) {
        transaction.onabort?.();
        return;
      }
      if (mode !== 'readonly') for (const [name, rows] of working) stores.get(name)!.rows = rows;
      transaction.oncomplete?.();
    };
    const ask = <T>(work: () => T): MemoryRequest<T> => {
      const request = { result: undefined, error: null, onsuccess: null, onerror: null } as unknown as MemoryRequest<T>;
      pending++;
      queueMicrotask(() => {
        try {
          request.result = work();
          request.onsuccess?.();
        } catch (reason) {
          request.error = reason;
          transaction.error = reason;
          request.onerror?.();
        }
        pending--;
        queueMicrotask(settle);
      });
      return request;
    };
    return transaction;
  }
}
