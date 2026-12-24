import { atOnce, inSlices, type Slow } from '@axe/core/util/slices';

/** Counts up to a number, one step at a time, and answers with it. */
function* counting(to: number, seen: number[] = []): Slow<number> {
  for (let at = 1; at <= to; at++) {
    seen.push(at);
    yield;
  }
  return to;
}

describe('something long', () => {
  it('is done all at once where nothing else is to be let in', () => {
    const seen: number[] = [];
    expect([atOnce(counting(3, seen)), seen]).toEqual([3, [1, 2, 3]]);
  });

  it('is done at one go where it is over in no time', async () => {
    expect(await inSlices(counting(100), () => 0)).toEqual({ value: 100, isBroken: false });
  });

  it('lets the rest of the app in whenever it has gone on for long', async () => {
    let clock = 0;
    const seen: number[] = [];
    const work = inSlices(counting(10, seen), () => (clock += 5));
    expect(seen.length).toBeLessThan(10);
    expect(await work).toEqual({ value: 10, isBroken: true });
    expect(seen).toHaveLength(10);
  });

  it('fails as what it does fails, after a break as well', async () => {
    let clock = 0;
    function* failing(): Slow<void> {
      yield* counting(5);
      throw new Error('gone wrong');
    }
    await expect(inSlices(failing(), () => (clock += 5))).rejects.toThrow('gone wrong');
  });
});
