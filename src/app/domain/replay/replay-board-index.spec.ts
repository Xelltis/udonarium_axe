import { PeerRole } from '@axe/domain/peer/peer-role';
import { LiveReplayBoard, replayBoardOf } from '@axe/domain/replay/replay-board-index';
import type { ReplayObjectSnapshot } from '@axe/domain/replay/replay-keyframe';
import { replayRosterOf } from '@axe/domain/replay/replay-vision-scene';

describe('who stands in which party on a recorded board', () => {
  const thing = (identifier: string, aliasName: string, attributes: Record<string, unknown>): ReplayObjectSnapshot => ({
    identifier,
    aliasName,
    syncData: { attributes },
  });
  const cursor = (userId: string, role: string): ReplayObjectSnapshot => ({
    identifier: `cursor-${userId}`,
    aliasName: 'PeerCursor',
    syncData: { userId, role },
  });
  const at = (x: number) => ({ name: 'table', x, y: 0 });
  const scout = (attributes: Record<string, unknown>) =>
    thing('scout', 'character', { owner: 'alice', partyIdentifier: 'p1', location: at(0), ...attributes });

  /** A board played forward from a scout of a player's in a party, a wall, and the player's seat. */
  function room(): { board: LiveReplayBoard; play: (change: ReplayObjectSnapshot | string) => void } {
    const objects = new Map(
      [
        scout({}),
        thing('p1', 'party', { players: '' }),
        cursor('alice', PeerRole.Player),
        thing('wall', 'terrain', {}),
      ].map((snapshot) => [snapshot.identifier, snapshot] as const)
    );
    const board = new LiveReplayBoard(objects);
    const play = (change: ReplayObjectSnapshot | string) => {
      const identifier = typeof change === 'string' ? change : change.identifier;
      if (typeof change === 'string') objects.delete(change);
      else objects.set(identifier, change);
      board.played([identifier]);
    };
    return { board, play };
  }

  it('is read again once anything it reads changes, and not as a piece crosses the floor or a wall moves', () => {
    const changes: [string, ReplayObjectSnapshot | string, boolean][] = [
      ['the scout crossing the floor', scout({ location: at(50) }), false],
      ['the wall moving', thing('wall', 'terrain', { location: at(50) }), false],
      ['the scout changing hands', scout({ owner: 'bob' }), true],
      ['the scout leaving its party', scout({ partyIdentifier: '' }), true],
      ['the party naming a player', thing('p1', 'party', { players: 'carol' }), true],
      ['the seat coming to watch', cursor('alice', PeerRole.Guest), true],
      ['a character made', thing('mate', 'character', { owner: 'carol' }), true],
      ['the scout taken away', 'scout', true],
    ];
    const read = changes.map(([what, change]) => {
      const { board, play } = room();
      const version = board.rosterVersion();
      const roster = replayRosterOf(board);
      play(change);
      return [what, board.rosterVersion() !== version, replayRosterOf(board) !== roster];
    });

    expect(read).toEqual(changes.map(([what, , changed]) => [what, changed, changed]));
  });

  it('reads what the scout now says once it changes hands', () => {
    const { board, play } = room();
    play(scout({ owner: 'bob' }));

    expect(replayRosterOf(board).members).toEqual([{ owner: 'bob', partyIdentifier: 'p1' }]);
  });

  it('is read once for a board laid out as it stands', () => {
    const board = replayBoardOf([scout({}), cursor('alice', PeerRole.Player)]);

    expect(board.rosterVersion()).toBe(board.rosterVersion());
    expect(replayRosterOf(board)).toBe(replayRosterOf(board));
  });
});
