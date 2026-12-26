import { SyncObject, SyncVar } from '@axe/core/sync/decorator';
import { GameObject } from '@axe/core/sync/game-object';

/**
 * Somebody the game master keeps out of a room among peers, told to whoever comes in, as nobody else holds
 * the list there. It is the room's for as long as anybody is in it: a save leaves it out, as those who play
 * on from the save are no part of what happened in the room.
 */
@SyncObject('room-bar')
export class RoomBar extends GameObject {
  /** The peer kept out, by the id a page goes by in this room, reloaded or not. */
  @SyncVar() peerId: string = '';
  @SyncVar() userId: string = '';
  /** What they went by, for the game master to know whom to let back in. */
  @SyncVar() name: string = '';
  @SyncVar() barredAt: number = 0;
}
