import { TestBed } from '@angular/core/testing';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import type { IPeerContext } from '@axe/core/network/peer-context';
import { setPeerContextProvider } from '@axe/core/network/peer-context-source';
import { GameCharacter } from '@axe/domain/character/game-character';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { beMyself } from '@axe/testing/peer-context-stub';

/**
 * Seats the spec in a room as a player going by `userId`, on a cursor of its own, since the limits a
 * room puts on its players hold back only a player in a room. Like `beMyself`, the seat lasts one
 * test; the cursor is the spec's to put back.
 */
export function sitAsPlayerInRoom(userId = 'me'): PeerCursor {
  const me = { ...beMyself(userId), isRoom: true, roomId: 'play-limits-room' } as IPeerContext;
  setPeerContextProvider({ peerContext: me, peerContexts: [me], peerIds: [me.peerId], peerId: me.peerId });
  const cursor = PeerCursor.createMyCursor();
  cursor.userId = userId;
  cursor.role = PeerRole.Player;
  return cursor;
}

/**
 * Has the room keep its players to their own pieces and those everyone may use, or lets them go, as
 * the game master's setting does, and tells whatever follows the room's settings. A spec that keeps
 * them lets them go again before the next.
 */
export function keepPlayersToOwnPieces(on: boolean): void {
  Config.instance.plOwnPiecesOnly = on;
  TestBed.inject(ObjectChangeService).notifyChanged('Config');
}

/**
 * Has the room keep the board to the game master, or lets the players change it, as the game master's
 * setting does, and tells whatever follows the room's settings. A spec that keeps it lets it go again
 * before the next.
 */
export function keepBoardToMaster(on: boolean): void {
  Config.instance.boardByMaster = on;
  TestBed.inject(ObjectChangeService).notifyChanged('Config');
}

/**
 * Has the room offer its players nothing to make but a character of their own and a range, or lets
 * them make things again, as the game master's setting does, and tells whatever follows the room's
 * settings. A spec that keeps them lets them go again before the next.
 */
export function keepPlayersFromMaking(on: boolean): void {
  Config.instance.plMakesNothing = on;
  TestBed.inject(ObjectChangeService).notifyChanged('Config');
}

/** A piece somebody else holds, which a player kept to their own pieces may not use. */
export function pieceHeldBy(owner: string, name = 'よその駒'): GameCharacter {
  const piece = GameCharacter.create(name, 1, '');
  piece.owner = owner;
  return piece;
}
