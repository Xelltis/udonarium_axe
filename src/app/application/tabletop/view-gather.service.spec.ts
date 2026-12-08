import { TestBed } from '@angular/core/testing';
import { mayGatherViewsTo, ViewGatherService } from '@axe/application/tabletop/view-gather.service';
import { Network } from '@axe/core/network/network';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import type { MockInstance } from 'vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('ViewGatherService', () => {
  let gather: ViewGatherService;
  let send: MockInstance<Network['send']>;
  let pieces: GameCharacter[];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    PeerCursor.createMyCursor();
    gather = TestBed.inject(ViewGatherService);
    pieces = [];
  });

  afterEach(() => {
    for (const piece of pieces) piece.destroy();
    for (const cursor of ObjectStore.instance.getObjects<PeerCursor>(PeerCursor)) cursor.destroy();
    PeerCursor.myCursor = null!;
    vi.restoreAllMocks();
  });

  function pieceAt(place = 'table'): GameCharacter {
    const piece = GameCharacter.create('コマ', 1, '');
    piece.setLocation(place);
    pieces.push(piece);
    return piece;
  }

  function startListening(): void {
    send = vi.spyOn(Network.instance, 'send').mockImplementation(() => undefined);
  }

  function sentEvents(): string[] {
    return send.mock.calls.map(([context]) => (context as { eventName: string }).eventName);
  }

  it('lets the game master alone call every view, and only to a piece on the table', () => {
    const onTable = { location: { name: 'table' } } as GameCharacter;
    const away = { location: { name: 'common' } } as GameCharacter;

    expect(mayGatherViewsTo(PeerRole.GameMaster, onTable)).toBe(true);
    expect(mayGatherViewsTo(PeerRole.Player, onTable)).toBe(false);
    expect(mayGatherViewsTo(PeerRole.Guest, onTable)).toBe(false);
    expect(mayGatherViewsTo(PeerRole.GameMaster, away)).toBe(false);
  });

  it('sends the game master’s call to the whole room once, naming the piece', () => {
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    const piece = pieceAt();
    startListening();

    expect(gather.gatherTo(piece)).toBe(true);

    expect(send).toHaveBeenCalledOnce();
    const [context, sendTo] = send.mock.calls[0];
    expect(context).toMatchObject({ eventName: 'GATHER_VIEWS', data: { identifier: piece.identifier } });
    expect(sendTo).toBeUndefined();
  });

  it('sends nothing for a player, a watcher, or a piece off the table', () => {
    const piece = pieceAt();
    const away = pieceAt('common');
    startListening();

    PeerCursor.myCursor.role = PeerRole.Player;
    expect(gather.gatherTo(piece)).toBe(false);
    PeerCursor.myCursor.role = PeerRole.Guest;
    expect(gather.gatherTo(piece)).toBe(false);
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    expect(gather.gatherTo(away)).toBe(false);

    expect(sentEvents()).not.toContain('GATHER_VIEWS');
  });

  it('writes nothing into the room, so a room saved and loaded again never calls it anew', () => {
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    const piece = pieceAt();
    const before = ObjectStore.instance.getCatalog();
    startListening();

    gather.gatherTo(piece);
    gather.gatherTo(piece);

    expect(ObjectStore.instance.getCatalog()).toEqual(before);
    expect(sentEvents()).toEqual(['GATHER_VIEWS', 'GATHER_VIEWS']);
  });
});
