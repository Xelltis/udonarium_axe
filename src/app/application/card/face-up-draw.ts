import { Network } from '@axe/core/network/network';
import { serverSupports } from '@axe/core/network/server/protocol-versions';

/**
 * Whether a card this seat takes out of another seat's hand may enter a hand still face up, where
 * the room shows every hand. Always over SkyWay, where each peer takes what it is sent. A room
 * server takes it from a seat other than the game master only from the protocol version that
 * allows it on; an older one lets such a seat take a card out of another's hand only face down and
 * with nobody peeking, so there it enters face down, as it does while the seat is not let into the
 * room and the server's version is not known. The game master's writes are not held to that. This
 * is the one place that answers it for every way a card enters a hand.
 */
export function keepsFaceUpOutOfAnotherHand(asGameMaster: boolean): boolean {
  if (asGameMaster || Network.transport !== 'server') return true;
  const version = Network.serverProtocolVersion;
  return version !== null && serverSupports('handFaceUpDraw', version);
}
