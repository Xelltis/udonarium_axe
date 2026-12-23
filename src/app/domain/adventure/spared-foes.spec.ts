import type { RunBand } from '@axe/domain/adventure/run-records';
import { readRunBands } from '@axe/domain/adventure/run-records';
import { isSpared, noteSpared, partWoken } from '@axe/domain/adventure/spared-foes';
import { KNOCKED_OUT } from '@axe/domain/rules5e/knocked-out';

const bandOf = (id: string, pieces: string[], over: Partial<RunBand> = {}): RunBand => ({
  id,
  room: 1,
  mood: 'asleep',
  boss: false,
  roused: true,
  pieces,
  ...over,
});

describe('foes spared as they were brought down', () => {
  it('are those that lie steady, or knocked out with a hit point left, and not those that are dead', () => {
    const effects = [{ name: KNOCKED_OUT, from: 'a', condition: 'unconscious' as const }];
    expect([isSpared({ steady: true }), isSpared({ effects })]).toEqual([true, true]);
    expect([isSpared({ steady: true, dead: true }), isSpared({ effects, dead: true }), isSpared({})]).toEqual([
      false,
      false,
      false,
    ]);
  });

  it('are those talked into leaving, or out of fighting, for as long as they heed that', () => {
    const told = (obeys: 'leave' | 'desist' | 'flee', turns = 14400) => [
      { name: 'x', from: 'a', turns, boon: { obeys } },
    ];
    expect(isSpared({ effects: told('leave') })).toBe(true);
    expect(isSpared({ effects: told('desist') })).toBe(true);
    expect([isSpared({ effects: told('flee') }), isSpared({ effects: told('leave', 1) })]).toEqual([false, false]);
  });

  it('are noted on the bands beaten alone, and read back', () => {
    const bands = [bandOf('0', ['a', 'b']), bandOf('1', ['c']), bandOf('2', ['d'])];
    const noted = noteSpared(bands, ['0', '2'], new Set(['b', 'c']));
    expect(noted).toEqual([bandOf('0', ['a', 'b'], { spared: ['b'] }), bandOf('1', ['c']), bandOf('2', ['d'])]);
    expect(readRunBands(JSON.stringify(noted))).toEqual(noted);
  });

  it('are parted as a band nobody roused yet once they are up, and nothing is once none of them is', () => {
    const bands = [bandOf('0', ['a', 'b', 'c'], { boss: true, spared: ['b', 'c'] }), bandOf('1', ['d'])];
    expect(partWoken(bands, new Set(['d']))).toBeNull();
    const first = partWoken(bands, new Set(['b']))!;
    expect(first).toEqual([
      bandOf('0', ['a', 'c'], { boss: true, spared: ['c'] }),
      bandOf('0/woken', ['b'], { mood: 'guard', roused: false, woken: true }),
      bandOf('1', ['d']),
    ]);
    expect(readRunBands(JSON.stringify(first))).toEqual(first);
    const second = partWoken(first, new Set(['b', 'c']))!;
    expect(second.map(({ id, pieces }) => [id, pieces])).toEqual([
      ['0', ['a']],
      ['0/woken2', ['c']],
      ['0/woken', ['b']],
      ['1', ['d']],
    ]);
    expect(second[0].spared).toBeUndefined();
    expect(partWoken(second, new Set(['b', 'c']))).toBeNull();
  });

  it('are the band they were where all of it was spared, the floor’s keeper among it', () => {
    const bands = [bandOf('0', ['a', 'b'], { boss: true, spared: ['a', 'b'], halves: ['b'] })];
    expect(partWoken(bands, new Set(['a', 'b']))).toEqual([
      bandOf('0', ['a', 'b'], { boss: true, mood: 'guard', roused: false, woken: true }),
    ]);
  });
});
