import { CONCEALED_LOCATION } from '@axe/domain/tabletop/board-switch/concealed-place';
import { castKeeperOf, type CastKeeperSeat, locationFor } from '@axe/domain/tabletop/cast-place/bench-standing';
import type { CastBoard } from '@axe/domain/tabletop/cast-place/cast-place';

const BENCH: CastBoard = { identifier: 'bench', place: 'bench', benchTakes: '', benchSeenBy: '' };
const MASTERS: CastBoard = { ...BENCH, identifier: 'hidden', benchSeenBy: 'gm' };

describe('locationFor()', () => {
  it('has a piece wait on a bench, off whatever face it stood on', () => {
    expect(locationFor({ name: 'table', x: 5, y: 6, surface: 'north-wall' }, BENCH)).toEqual({
      name: 'table',
      x: 5,
      y: 6,
      bench: 'bench',
    });
  });

  it('puts a piece out of sight on a bench only the master sees, and back in sight on another or off it', () => {
    const hidden = locationFor({ name: 'table', x: 5, y: 6 }, MASTERS);

    expect(hidden).toEqual({ name: CONCEALED_LOCATION, x: 5, y: 6, bench: 'hidden' });
    expect(locationFor(hidden, BENCH).name).toBe('table');
    expect(locationFor(hidden, null)).toEqual({ name: 'table', x: 5, y: 6 });
  });

  it('leaves the face a piece stands on, and one put out of sight by hand, as they are off a bench', () => {
    const onWall = { name: 'table', x: 5, y: 6, surface: 'north-wall' };

    expect(locationFor({ ...onWall, bench: 'bench' }, null)).toEqual(onWall);
    expect(locationFor({ name: CONCEALED_LOCATION, x: 5, y: 6 }, null).name).toBe(CONCEALED_LOCATION);
  });
});

describe('castKeeperOf()', () => {
  const seat = (peerId: string, gameMaster: boolean, edits = true): CastKeeperSeat => ({ peerId, gameMaster, edits });

  it('is the same master on every seat, before any player', () => {
    expect(castKeeperOf([seat('a', false), seat('c', true), seat('b', true)])).toBe('b');
    expect(castKeeperOf([seat('b', true), seat('c', true), seat('a', false)])).toBe('b');
  });

  it('is a player where no master is in the room, and never a guest', () => {
    expect(castKeeperOf([seat('a', false, false), seat('b', false)])).toBe('b');
    expect(castKeeperOf([seat('a', false, false)])).toBeNull();
  });
});
