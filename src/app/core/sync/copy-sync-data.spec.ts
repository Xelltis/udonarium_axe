import { copySyncData } from '@axe/core/sync/copy-sync-data';

describe('copySyncData', () => {
  function expectSameAsStructuredClone(value: unknown): unknown {
    const copy = copySyncData(value);
    expect(copy).toStrictEqual(structuredClone(value));
    return copy;
  }

  it('copies plain data in depth, sharing nothing with the source', () => {
    const source = {
      value: '10',
      attributes: { name: 'HP', currentValue: 7, flags: [true, false, null] },
      folderPaths: ['第1話', '第1話/洞窟'],
      nested: [{ a: 1 }, [2, [3]]],
    };

    const copy = expectSameAsStructuredClone(source) as typeof source;

    copy.attributes.name = 'MP';
    copy.folderPaths.push('第2話');
    (copy.nested[0] as { a: number }).a = 9;
    expect(source.attributes.name).toBe('HP');
    expect(source.folderPaths).toEqual(['第1話', '第1話/洞窟']);
    expect(source.nested[0]).toEqual({ a: 1 });
  });

  it('keeps what structuredClone keeps of numbers and of values left unset', () => {
    const copy = expectSameAsStructuredClone({ zero: -0, nan: NaN, big: 10n, none: undefined, empty: '' }) as Record<
      string,
      unknown
    >;

    expect(Object.is(copy['zero'], -0)).toBe(true);
    expect('none' in copy).toBe(true);
  });

  it('gives plain objects and arrays, as structuredClone does for an object without a prototype', () => {
    const bare = Object.assign(Object.create(null) as Record<string, unknown>, { x: [1] });

    const copy = expectSameAsStructuredClone({ bare }) as { bare: { x: number[] } };

    expect(Object.getPrototypeOf(copy.bare)).toBe(Object.prototype);
    expect(Object.getPrototypeOf(copy.bare.x)).toBe(Array.prototype);
  });

  it('keeps the order of the keys', () => {
    const copy = copySyncData({ b: 1, a: 2, 2: 'two', 1: 'one' });

    expect(Object.keys(copy)).toEqual(Object.keys(structuredClone({ b: 1, a: 2, 2: 'two', 1: 'one' })));
  });

  it('leaves out keys that are symbols or not enumerable, as structuredClone does', () => {
    const source: Record<string | symbol, unknown> = { kept: 1, [Symbol('hidden')]: 2 };
    Object.defineProperty(source, 'quiet', { value: 3, enumerable: false });

    const copy = expectSameAsStructuredClone(source) as Record<string | symbol, unknown>;

    expect(Object.getOwnPropertySymbols(copy)).toEqual([]);
    expect(Object.keys(copy)).toEqual(['kept']);
  });

  it('keeps one object reached twice as one, as structuredClone does', () => {
    const shared = { name: 'HP' };

    const copy = expectSameAsStructuredClone({ a: shared, b: [shared] }) as { a: object; b: object[] };

    expect(copy.a).toBe(copy.b[0]);
    expect(copy.a).not.toBe(shared);
  });

  it('copies data that holds itself, as structuredClone does', () => {
    const source: Record<string, unknown> = { name: 'loop' };
    source['self'] = source;

    const copy = copySyncData(source);

    expect(copy['self']).toBe(copy);
    expect(copy).not.toBe(source);
  });

  function holedArray(): number[] {
    const array = [1, 2, 3];
    delete array[1];
    return array;
  }

  it('keeps a hole in an array and a property an array carries of its own', () => {
    const holed = holedArray();
    const named = Object.assign([1, 2], { note: 'extra' });

    const copy = expectSameAsStructuredClone({ holed, named }) as { holed: unknown[]; named: unknown[] };

    expect(1 in copy.holed).toBe(false);
    expect((copy.named as unknown as { note: string }).note).toBe('extra');
  });

  it('keeps a hole in an array whose own property makes up the count of its keys', () => {
    const both = Object.assign(holedArray(), { note: 'extra' });

    const copy = expectSameAsStructuredClone(both) as unknown[];

    expect(1 in copy).toBe(false);
  });

  it('copies a date, a map, a set, bytes and a class instance as structuredClone does', () => {
    class Point {
      constructor(
        readonly x: number,
        readonly y: number
      ) {}
    }
    const source = {
      at: new Date(0),
      map: new Map([['a', 1]]),
      set: new Set([1]),
      bytes: new Uint8Array([1, 2]),
      point: new Point(1, 2),
    };

    const copy = expectSameAsStructuredClone(source) as typeof source;

    expect(copy.at).toBeInstanceOf(Date);
    expect(copy.map.get('a')).toBe(1);
    expect(copy.bytes).toBeInstanceOf(Uint8Array);
    expect(Object.getPrototypeOf(copy.point)).toBe(Object.prototype);
  });

  it('copies a key named __proto__ as a key, as structuredClone does', () => {
    const source = JSON.parse('{"__proto__": {"polluted": true}, "name": "x"}') as Record<string, unknown>;

    const copy = copySyncData(source);

    expect(Object.hasOwn(copy, '__proto__')).toBe(true);
    expect(Object.getPrototypeOf(copy)).toBe(Object.prototype);
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
  });

  it('refuses a function or a symbol as structuredClone does', () => {
    const error = (run: () => unknown): string => {
      try {
        run();
      } catch (thrown) {
        return (thrown as Error).name;
      }
      return 'none';
    };

    for (const value of [{ act: () => 1 }, { tag: Symbol('x') }, [() => 1]]) {
      expect(error(() => copySyncData(value))).toBe(error(() => structuredClone(value)));
      expect(error(() => copySyncData(value))).not.toBe('none');
    }
  });
});
