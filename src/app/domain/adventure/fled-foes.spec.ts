import { partFled } from '@axe/domain/adventure/fled-foes';
import type { RunBand } from '@axe/domain/adventure/run-records';
import { readRunBands } from '@axe/domain/adventure/run-records';

const bandOf = (id: string, pieces: string[], over: Partial<RunBand> = {}): RunBand => ({
  id,
  room: 1,
  mood: 'guard',
  boss: false,
  roused: true,
  pieces,
  ...over,
});

describe('fled-foes', () => {
  it('has a band nobody got away from beaten, and leaves alone those that did not fight', () => {
    const bands = [bandOf('0', ['a', 'b'], { boss: true }), bandOf('1', ['c'])];
    expect(partFled(bands, ['0'], new Set(['c']))).toEqual({ bands, beaten: ['0'] });
  });

  it('parts those who got away as a band of their own, which keeps the floor where theirs did', () => {
    const bands = [bandOf('0', ['a', 'b', 'c'], { boss: true })];
    expect(partFled(bands, ['0'], new Set(['b']))).toEqual({
      bands: [
        bandOf('0', ['a', 'c'], { boss: false }),
        bandOf('0/fled', ['b'], { boss: true, roused: false, fled: true }),
      ],
      beaten: ['0'],
    });
  });

  it('has a band all of whom got away be the one it was, roused no more and not beaten', () => {
    const bands = [bandOf('0', ['b'], { boss: true })];
    const { bands: parted, beaten } = partFled(bands, ['0'], new Set(['b']));
    expect(parted).toEqual([bandOf('0', ['b'], { boss: true, roused: false, fled: true })]);
    expect(beaten).toEqual([]);
  });

  it('goes on telling who has split off another of the band on either side', () => {
    const bands = [bandOf('0', ['a', 'b', 'c', 'd'], { halves: ['b', 'c'] })];
    const { bands: parted } = partFled(bands, ['0'], new Set(['b', 'd']));
    expect(parted.map(({ halves }) => halves)).toEqual([['c'], ['b']]);
  });

  it('is kept with the floor, and with who has split off', () => {
    const bands = [bandOf('0/fled', ['b'], { fled: true, halves: ['b'], roused: false })];
    const [read] = readRunBands(JSON.stringify(bands));
    expect(read).toMatchObject({ id: '0/fled', fled: true, halves: ['b'] });
    expect(readRunBands(JSON.stringify([bandOf('0', ['a'])]))[0]).not.toHaveProperty('fled');
  });
});
