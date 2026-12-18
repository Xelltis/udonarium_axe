import { FIGHT_TOLD_MS } from '@axe/application/adventure/fight-call.service';
import { FIGHT_MOTIONS, type FightMotion } from '@axe/features/dungeon-run/fight-call/fight-call-motion';

describe('how the start of a fight moves', () => {
  const motions = Object.entries<FightMotion>(FIGHT_MOTIONS);

  it.each(motions)('has %s done by the time it is told', (_, { frames, duration, delay }) => {
    const offsets = frames.map(({ offset }) => offset ?? -1);
    expect(offsets).toEqual([...offsets].sort((one, other) => one - other));
    expect([offsets[0], offsets.at(-1)]).toEqual([0, 1]);
    expect(delay + duration).toBeLessThanOrEqual(FIGHT_TOLD_MS);
  });

  it.each(['dim', 'rays', 'crack', 'ink', 'flash', 'shard', 'words', 'names'] as const)(
    'leaves nothing of %s behind',
    (name) => expect(FIGHT_MOTIONS[name].frames.at(-1)).toMatchObject({ opacity: 0 })
  );

  it('rushes the two halves in from their own sides, and out to them again', () => {
    const across = (name: 'fromLeft' | 'fromRight') =>
      FIGHT_MOTIONS[name].frames.map(({ translate }) => parseFloat(`${translate}`));
    const left = across('fromLeft');
    expect(left[0]).toBeLessThan(-100);
    expect(left.at(-1)).toBeLessThan(-100);
    expect(left.some((x) => Math.abs(x) < 1e-9)).toBe(true);
    across('fromRight').forEach((x, at) => expect(x + left[at]).toBeCloseTo(0));
  });
});
