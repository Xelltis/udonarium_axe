import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import type { SightSeat } from '@axe/domain/tabletop/board-switch/concealed-place';

/**
 * This seat, as what the master put out of sight is asked of it (`knowsOfOutOfSight`): its user, and
 * whether it holds the game master's seat. A seat not taken yet is no one's, and no master's.
 */
export function mySightSeat(): SightSeat {
  const my = PeerCursor.myCursor;
  return { userId: my?.userId ?? '', isGameMaster: my?.isGameMaster ?? false };
}
