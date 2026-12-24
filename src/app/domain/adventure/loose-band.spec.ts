import { withLoosened } from '@axe/domain/adventure/loose-band';
import type { RunBand } from '@axe/domain/adventure/run-records';

const band = (id: string, over: Partial<RunBand> = {}): RunBand => ({
  id,
  room: 3,
  mood: 'guard',
  boss: false,
  pieces: ['a'],
  roused: false,
  woken: false,
  ...over,
});

describe('the band of those called up who are under nobody any more', () => {
  it('is one of their own that nobody has roused, awake and with nothing to be had for it', () => {
    const [was, loose] = withLoosened([band('0')], 'zombie');
    expect(was).toEqual(band('0'));
    expect(loose).toMatchObject({ pieces: ['zombie'], roused: false, woken: true, boss: false });
    expect(loose.id).not.toBe('0');
  });

  it('takes the next in, till there has been a fight with it', () => {
    const once = withLoosened([], 'one');
    const twice = withLoosened(once, 'two');
    expect(twice.map(({ pieces }) => pieces)).toEqual([['one', 'two']]);
    const fought = twice.map((one) => ({ ...one, roused: true }));
    const again = withLoosened(fought, 'three');
    expect(again.map(({ pieces }) => pieces)).toEqual([['one', 'two'], ['three']]);
    expect(new Set(again.map(({ id }) => id)).size).toBe(2);
  });
});
