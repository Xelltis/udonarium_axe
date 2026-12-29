import { Network } from '@axe/core/network/network';
import { isNetworkIsolated } from '@axe/core/network/network-isolation';
import { loadIdentity, saveIdentity } from '@axe/core/storage/identity-storage';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';

/**
 * Puts this seat in a role and has the tab come back in it on a reload. Whether the seat may take the role is for
 * whoever calls this to have asked.
 *
 * Outside a room only the role is written, beside the tab's user id and the room it was last in, which waiting or
 * playing offline knows nothing of; but a game master's role taken there forgets that room where the seat was not one,
 * as it would come back as one beside the room's own. Nothing is written while a replay's board is on the table, cut
 * off from the room, where the role is taken on the recording's cursor and goes with it.
 */
export function takeOwnRole(role: PeerRole): void {
  const cursor = PeerCursor.myCursor;
  cursor.role = role;
  cursor.update();
  const peer = Network.instance.peerContext;
  if (isNetworkIsolated()) return;
  if (!peer.isRoom) {
    const saved = loadIdentity();
    if (!saved) return;
    const promoted = role === PeerRole.GameMaster && saved.roomRole !== PeerRole.GameMaster;
    saveIdentity(
      promoted ? { ...saved, role, roomRole: '', roomId: '', roomName: '', roomKey: '' } : { ...saved, role }
    );
    return;
  }
  saveIdentity({
    userId: peer.userId,
    roomId: peer.roomId,
    roomName: peer.roomName,
    role,
    reConnectPass: cursor.reConnectPass,
    roomKey: Network.instance.roomKey ?? '',
  });
}
