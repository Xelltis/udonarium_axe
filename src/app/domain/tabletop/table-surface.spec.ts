import { benchIdOf, locationOnBench, standsInPlay } from '@axe/domain/tabletop/table-surface';

describe('table surface', () => {
  it.each([undefined, '', 'null', 'undefined'])('reads no bench from %s', (bench) => {
    expect(benchIdOf({ location: { bench } })).toBe('');
  });

  it('writes the bench with the place, off any face, and drops it with the last of it', () => {
    const place = { name: 'table', x: 1, y: 2, surface: 'north-wall' };
    const waited = { ...place, bench: 'a-bench' };

    expect(locationOnBench(place, 'a-bench')).toEqual({ name: 'table', x: 1, y: 2, bench: 'a-bench' });
    expect(locationOnBench(waited, '')).toEqual({ name: 'table', x: 1, y: 2 });
  });

  it('counts a thing as played with on the floor or a board, not on a wall or a bench', () => {
    const inPlay = (location: { surface?: string; bench?: string }) => standsInPlay({ location });

    expect([inPlay({}), inPlay({ surface: 'a-board' })]).toEqual([true, true]);
    expect([inPlay({ surface: 'north-wall' }), inPlay({ bench: 'a-bench' })]).toEqual([false, false]);
  });
});
