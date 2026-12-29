import { PROTOCOL_VERSION, SPOKEN_PROTOCOL_VERSIONS } from '@axe/core/network/server/server-protocol';
import { Transport } from '@axe/core/network/transport';

/**
 * The version to say hello at next after a room server refused the way in with protocol-mismatch,
 * given every version it refused on that way so far, or null when none is left to try. A server that
 * says its own version is met at that one alone, where this client speaks it and was not refused at
 * it already; one whose word was lost, as when its close overtook it, is tried at each version spoken
 * in turn, newest first.
 */
export function protocolVersionAfterMismatch(
  refused: readonly number[],
  serverVersion: number | null,
  spoken: readonly number[] = SPOKEN_PROTOCOL_VERSIONS
): number | null {
  const untried = spoken.filter((version) => !refused.includes(version));
  if (serverVersion === null) return untried[0] ?? null;
  return untried.includes(serverVersion) ? serverVersion : null;
}

/**
 * The features a room server takes only from some protocol version on, each with the oldest version
 * that takes it. A feature goes here when a server older than that would refuse what it writes, undo
 * it or keep it from the others, and its screens ask `serverSupports` before offering it. Peers take
 * every feature, nothing standing between them.
 */
export const SERVER_FEATURE_VERSIONS = {
  /** Drawing a card from somebody else's hand face up, in a room where every hand is shown. */
  handFaceUpDraw: 8,
  /** Hands held by characters, whose faces reach the character's owner. */
  characterHands: 8,
  /**
   * Stamps a guest puts on lines, where the room lets guests react, and takes back off: an older server
   * takes back whatever a guest writes but the lines it may say.
   */
  guestReactions: 8,
  /**
   * Keeping players to their own pieces, the board to the game master and making things from players,
   * where the room sets it: an older server neither keeps the settings to the game master's hand nor
   * a player from taking or giving away a piece, and lets in a version that knows none of them.
   */
  playLimits: 8,
  /**
   * Chat tabs opened to seats chosen one by one: an older server goes by the seat's role alone, and
   * hands such a tab to the game master and to none of those chosen.
   */
  chatTabReaders: 11,
  /** A game master having somebody leave the room, and keeping them from coming back into it. */
  expelMember: 11,
  /** Clocks of progress kept to the game master: an older server hands them to everybody. */
  masterClocks: 11,
  /** Phones let in by a code a seat shows: an older server knows no such code. */
  handheld: 12,
} as const satisfies Record<string, number>;

/** A feature that needs a room server of some protocol version on. */
export type ServerFeature = keyof typeof SERVER_FEATURE_VERSIONS;

/**
 * Whether what holds the room takes a feature, given the version a room server let the seat in at:
 * with none, as among peers or outside any room, every feature; on a room server, those its version
 * reaches. Where a deployment holds its rooms on a room server, ask {@link featureOffered} instead,
 * which knows the version is not known there before the seat is let in.
 */
export function serverSupports(feature: ServerFeature, serverVersion: number | null): boolean {
  return serverVersion === null || SERVER_FEATURE_VERSIONS[feature] <= serverVersion;
}

/**
 * Whether a feature may be offered and written in this deployment: always among peers, and on a room
 * server only once it has let the seat in at a version that takes the feature, nothing being offered
 * there while that version is not known. This is the one place every screen and write that needs a
 * newer room server asks.
 */
export function featureOffered(feature: ServerFeature, transport: Transport, serverVersion: number | null): boolean {
  return transport !== 'server' || (serverVersion !== null && serverSupports(feature, serverVersion));
}

/**
 * Whether a room server let the seat in at a version older than the newest this client speaks, so
 * that what needs the newest is kept from the reader until the server is brought up to date.
 */
export function isServerBehind(serverVersion: number | null, newest: number = PROTOCOL_VERSION): boolean {
  return serverVersion !== null && serverVersion < newest;
}
