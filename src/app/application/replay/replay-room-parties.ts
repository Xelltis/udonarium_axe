import type { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { Party } from '@axe/domain/party/party';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import type { ReplayParties } from '@axe/domain/replay/replay-visibility';
import { playersAmong } from '@axe/domain/tabletop/vision-scene';

/**
 * Who stands in which party in the room as it is now, for judging who sees through a piece in
 * stealth as an event about it is recorded: every character by its owner and party, wherever it is,
 * and every party by the players it names, as the table reads them to seat a player; and who is in the
 * room as a player, as the table reads them to seat a guest.
 */
export function partiesInRoom(store: ObjectStore): ReplayParties {
  return {
    members: store.getObjects<GameCharacter>(GameCharacter),
    parties: store.getObjects<Party>(Party),
    players: playersAmong(store.getObjects<PeerCursor>(PeerCursor)),
  };
}
