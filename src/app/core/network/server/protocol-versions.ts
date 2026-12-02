import { PROTOCOL_VERSION, SPOKEN_PROTOCOL_VERSIONS } from '@axe/core/network/server/server-protocol';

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
} as const satisfies Record<string, number>;

/** A feature that needs a room server of some protocol version on. */
export type ServerFeature = keyof typeof SERVER_FEATURE_VERSIONS;

/**
 * Whether what holds the room takes a feature, given the version a room server let the seat in at:
 * with none, as among peers or outside any room, every feature; on a room server, those its version
 * reaches.
 */
export function serverSupports(feature: ServerFeature, serverVersion: number | null): boolean {
  return serverVersion === null || SERVER_FEATURE_VERSIONS[feature] <= serverVersion;
}

/**
 * Whether a room server let the seat in at a version older than the newest this client speaks, so
 * that what needs the newest is kept from the reader until the server is brought up to date.
 */
export function isServerBehind(serverVersion: number | null, newest: number = PROTOCOL_VERSION): boolean {
  return serverVersion !== null && serverVersion < newest;
}
