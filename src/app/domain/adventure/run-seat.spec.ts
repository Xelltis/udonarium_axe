import { type RunSeat, runSeatOf } from '@axe/domain/adventure/run-seat';

describe('runSeatOf', () => {
  const seat = (id: string, over: Partial<RunSeat> = {}): RunSeat => ({
    id,
    userId: `user-${id}`,
    isGameMaster: false,
    isAble: true,
    ...over,
  });
  const master = { isGameMaster: true };
  const nobody = { claim: null, startedBy: '' };

  it('is a game master before whoever began it, and whoever began it before the first of the rest', () => {
    const seats = [seat('c'), seat('b', master), seat('a')];
    expect(runSeatOf(seats, { claim: null, startedBy: 'user-c' })).toBe('b');
    expect(runSeatOf([seat('c'), seat('a')], { claim: null, startedBy: 'user-c' })).toBe('c');
    expect(runSeatOf([seat('c'), seat('a')], nobody)).toBe('a');
  });

  it('is the one that runs it already for as long as it is here, whoever else comes', () => {
    const claim = { seat: 'c', count: 2 };
    expect(runSeatOf([seat('a', master), seat('c')], { claim, startedBy: '' })).toBe('c');
    expect(runSeatOf([seat('a', master), seat('b')], { claim, startedBy: '' })).toBe('a');
  });

  it('is never one that only watches or whose version knows nothing of it', () => {
    const unable = { isAble: false };
    const claim = { seat: 'a', count: 1 };
    expect(runSeatOf([seat('a', { ...master, ...unable }), seat('b')], { claim, startedBy: 'user-a' })).toBe('b');
    expect(runSeatOf([seat('a', unable)], nobody)).toBeNull();
  });

  it('takes nobody for whoever began it where that is not known', () => {
    expect(runSeatOf([seat('b', { userId: '' }), seat('a')], nobody)).toBe('a');
  });

  it('is the same one in whatever order the seats are told', () => {
    const seats = [seat('b', master), seat('a', master), seat('c')];
    expect(runSeatOf(seats, nobody)).toBe('a');
    expect(runSeatOf([...seats].reverse(), nobody)).toBe('a');
  });
});
