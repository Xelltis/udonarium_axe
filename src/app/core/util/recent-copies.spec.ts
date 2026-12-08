import { RecentCopies } from '@axe/core/util/recent-copies';

describe('RecentCopies', () => {
  let clock: number;
  let released: string[];

  function copies(limit: number, inUseMs = 1_000): RecentCopies {
    return new RecentCopies(
      limit,
      inUseMs,
      (copy) => released.push(copy),
      () => clock
    );
  }

  /** Keeps a copy under a key, made as asked for, and lets the clock run on past its being in use. */
  function keepOld(kept: RecentCopies, key: string): void {
    kept.begin(key);
    kept.keep(key, `blob:${key}`);
    clock += 10_000;
  }

  beforeEach(() => {
    clock = 0;
    released = [];
  });

  it('keeps no more than its limit, letting go of the one used least lately first', () => {
    const kept = copies(2);
    keepOld(kept, 'a');
    keepOld(kept, 'b');
    kept.use('a');
    clock += 10_000;

    keepOld(kept, 'c');

    expect(kept.size).toBe(2);
    expect(released).toEqual([]);

    keepOld(kept, 'd');

    expect(released).toEqual(['blob:b']);
    expect(kept.use('b')).toBeUndefined();
  });

  it('lets go of none used lately, keeping more than its limit until they are not in use', () => {
    const kept = copies(1, 5_000);
    kept.begin('shown');
    kept.keep('shown', 'blob:shown');
    clock += 1_000;
    kept.begin('next');
    kept.keep('next', 'blob:next');

    expect(released).toEqual([]);
    expect(kept.size).toBe(2);

    clock += 10_000;
    kept.use('next');
    kept.begin('third');
    kept.keep('third', 'blob:third');

    expect(kept.size).toBe(2);
    expect(kept.use('next')).toBe('blob:next');
  });

  it('releases a copy let go of only once it has gone unused for as long again', () => {
    const kept = copies(1, 5_000);
    keepOld(kept, 'a');
    keepOld(kept, 'b');
    clock = 10_000 + 5_000;
    kept.begin('c');
    kept.keep('c', 'blob:c');

    expect(released).toEqual([]);

    clock += 1;
    kept.begin('d');
    kept.keep('d', 'blob:d');

    expect(released).toEqual(['blob:a']);
  });

  it('takes back a copy let go of that is asked for again before it is released, as one still shown is', () => {
    const kept = copies(1);
    keepOld(kept, 'shown');
    keepOld(kept, 'next');

    expect(kept.use('shown')).toBe('blob:shown');

    keepOld(kept, 'third');

    expect(released).not.toContain('blob:shown');
    expect(kept.begin('shown')).toBe(false);
  });

  it('makes each copy once, and again once it has been released', () => {
    const kept = copies(1);

    expect(kept.begin('a')).toBe(true);
    expect(kept.begin('a')).toBe(false);
    kept.keep('a', 'blob:a');
    expect(kept.begin('a')).toBe(false);
    clock += 10_000;
    keepOld(kept, 'b');
    expect(kept.begin('a')).toBe(false);
    keepOld(kept, 'c');

    expect(released).toContain('blob:a');
    expect(kept.begin('a')).toBe(true);
  });

  it('lets go of a copy made again over the one it replaces', () => {
    const kept = copies(4);
    keepOld(kept, 'a');
    kept.keep('a', 'blob:a-again');

    expect(released).toEqual(['blob:a']);
    expect(kept.use('a')).toBe('blob:a-again');
  });
});
