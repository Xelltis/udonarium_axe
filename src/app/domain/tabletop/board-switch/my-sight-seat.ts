import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { knowsOfOutOfSight, type SightSeat } from '@axe/domain/tabletop/board-switch/concealed-place';

/**
 * This seat, as what the master put out of sight is asked of it (`knowsOfOutOfSight`): its user, and
 * whether it holds the game master's seat. A seat not taken yet is no one's, and no master's.
 */
export function mySightSeat(): SightSeat {
  const my = PeerCursor.myCursor;
  return { userId: my?.userId ?? '', isGameMaster: my?.isGameMaster ?? false };
}

/**
 * Whether this seat knows of a thing however the master may have put it out of sight
 * (`knowsOfOutOfSight`). What this seat writes out, a save of the room or a copy, carries only what
 * it does, so that a player's or a guest's file hands out nothing the master kept from them.
 */
export function knownHere(object: object): boolean {
  return knowsOfOutOfSight(object, mySightSeat());
}
