import { PeerRole } from '@axe/domain/peer/peer-role';
import { PUBLIC_VISIBILITY, type ReplayEvent, ReplayEventKind } from '@axe/domain/replay/replay-event';
import type { ReplayObjectSnapshot } from '@axe/domain/replay/replay-keyframe';
import { keepHeldThingsAsSeen, ReplayReadBack } from '@axe/domain/replay/replay-read-back';

describe('reading a recording back ahead of its events', () => {
  const thing = (
    identifier: string,
    aliasName: string,
    attributes: Record<string, unknown>,
    parentIdentifier?: string
  ): ReplayObjectSnapshot => ({
    identifier,
    aliasName,
    syncData: parentIdentifier ? { parentIdentifier, attributes } : { attributes },
  });
  const at = (x: number, y: number) => ({ name: 'table', x, y, surface: 'floor' });
  const cursor = (userId: string, role: string): ReplayObjectSnapshot => ({
    identifier: `cursor-${userId}`,
    aliasName: 'PeerCursor',
    syncData: { userId, role },
  });

  /**
   * A fogged table with two pairs of the party's eyes, a wall and a monster of the game master's, the
   * room holding the game master and a player.
   */
  const board = (table: Record<string, unknown> = { fogEnabled: true, fogMode: 'hard' }): ReplayObjectSnapshot[] => [
    thing('t1', 'game-table', { width: 20, height: 20, gridSize: 50, ...table }),
    { identifier: 'selecter', aliasName: 'TableSelecter', syncData: { viewTableIdentifier: 't1' } },
    cursor('gm', PeerRole.GameMaster),
    cursor('alice', PeerRole.Player),
    thing('scout', 'character', { owner: 'alice', visionRange: 3, location: at(100, 100) }),
    thing('stray', 'character', { visionRange: 3, location: at(300, 100) }),
    thing('monster', 'character', { owner: 'gm', isNpc: true, location: at(150, 150) }),
    thing(
      'wall',
      'terrain',
      { location: at(200, 200), width: 1, depth: 1, height: 2, hasWall: true, blocksSight: true },
      't1'
    ),
  ];

  const moved = (seq: number, identifier: string, aliasName: string, x: number): ReplayEvent => ({
    seq,
    at: seq * 1_000,
    t: seq * 1_000,
    kind: ReplayEventKind.ObjectMove,
    actorId: 'gm',
    targetId: identifier,
    detail: { from: { name: 'table', x: 0, y: 0 }, to: { name: 'table', x, y: 150 } },
    patch: { identifier, aliasName, before: {}, after: { 'attributes.location': at(x, 150) } },
    visibility: PUBLIC_VISIBILITY,
  });
  const events = [
    moved(1, 'wall', 'terrain', 250),
    moved(2, 'scout', 'character', 100),
    moved(3, 'monster', 'character', 200),
    moved(4, 'monster', 'character', 600),
  ];

  /** How many pieces reading ahead works out before it answers that nothing is left. */
  function piecesAhead(reading: ReplayReadBack): number {
    let pieces = 0;
    while (reading.readAhead()) pieces++;
    return pieces;
  }

  it('reads the eyes ahead a pair at a time at first and once the walls move, and not as a piece moves', () => {
    const reading = new ReplayReadBack(events, board());
    const pieces: number[] = [];
    while (reading.done < reading.total) {
      pieces.push(piecesAhead(reading));
      reading.readOn(1);
    }

    expect(pieces).toEqual([2, 2, 0, 0]);
    expect(reading.readAhead()).toBe(false);
  });

  it('reads nothing ahead where the table keeps nothing under the fog', () => {
    const reading = new ReplayReadBack(events, board({}));

    expect(piecesAhead(reading)).toBe(0);
    reading.readOn(1);
    expect(piecesAhead(reading)).toBe(0);
  });

  it('reads who shares a party with a piece in stealth again once another piece joins it', () => {
    const room: ReplayObjectSnapshot[] = [
      thing('t1', 'game-table', { width: 20, height: 20, gridSize: 50 }),
      { identifier: 'selecter', aliasName: 'TableSelecter', syncData: { viewTableIdentifier: 't1' } },
      cursor('gm', PeerRole.GameMaster),
      cursor('alice', PeerRole.Player),
      cursor('carol', PeerRole.Player),
      thing('scout', 'character', { owner: 'alice', partyIdentifier: 'p1', stealth: '1', location: at(100, 100) }),
      thing('mate', 'character', { owner: 'carol', partyIdentifier: '', location: at(300, 100) }),
    ];
    const joins: ReplayEvent = {
      seq: 2,
      at: 2_000,
      t: 2_000,
      kind: ReplayEventKind.ObjectUpdate,
      actorId: 'gm',
      targetId: 'mate',
      detail: {},
      patch: {
        identifier: 'mate',
        aliasName: 'character',
        before: { 'attributes.partyIdentifier': '' },
        after: { 'attributes.partyIdentifier': 'p1' },
      },
      visibility: PUBLIC_VISIBILITY,
    };
    const seenBy = (event: ReplayEvent) =>
      event.visibility.kind === 'direct' ? [...event.visibility.to].sort() : event.visibility.kind;

    const read = keepHeldThingsAsSeen(
      [moved(1, 'scout', 'character', 150), joins, moved(3, 'scout', 'character', 200)],
      room
    );

    expect([seenBy(read[0]), seenBy(read[2])]).toEqual([['alice'], ['alice', 'carol']]);
  });

  it('reads each event back as it reads without reading ahead', () => {
    const reading = new ReplayReadBack(events, board());
    while (reading.done < reading.total) {
      while (reading.readAhead());
      reading.readOn(1);
    }

    const asRead = keepHeldThingsAsSeen(events, board());
    expect(reading.result.map((event) => event.visibility)).toEqual(asRead.map((event) => event.visibility));
    expect([asRead[2].visibility, asRead[3].visibility.kind]).toEqual([PUBLIC_VISIBILITY, 'direct']);
  });
});
