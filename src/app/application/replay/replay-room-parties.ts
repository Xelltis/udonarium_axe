import type { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { Party } from '@axe/domain/party/party';
import type { ReplayParties } from '@axe/domain/replay/replay-visibility';

/**
 * Who stands in which party in the room as it is now, for judging who sees through a piece in
 * stealth as an event about it is recorded: every character by its owner and party, wherever it is,
 * and every party by the players it names, as the table reads them to seat a player.
 */
export function partiesInRoom(store: ObjectStore): ReplayParties {
  return { members: store.getObjects<GameCharacter>(GameCharacter), parties: store.getObjects<Party>(Party) };
}
