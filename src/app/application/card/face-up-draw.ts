import { Network } from '@axe/core/network/network';
import { featureOffered } from '@axe/core/network/server/protocol-versions';
import type { Card } from '@axe/domain/card/card';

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
  return asGameMaster || featureOffered('handFaceUpDraw', Network.transport, Network.serverProtocolVersion);
}

/**
 * Whether a card this seat takes into a hand comes out of another's hand, as what keeps the room
 * judges it: out of a hand this seat does not keep (`Card.isKeptByMe`). A room server that takes no
 * character's hand knows no keeper of one, and judges a hand this seat's own only where it is the
 * seat's, so there a card out of a character's hand comes out of another's, the hand of a character
 * this seat owns included. This is the one place that answers it for every way a card enters a hand.
 */
export function comesOutOfAnotherHand(card: Card): boolean {
  if (!card.isInAnyHand) return false;
  if (featureOffered('characterHands', Network.transport, Network.serverProtocolVersion)) return !card.isKeptByMe;
  return !card.isInMyHand;
}
