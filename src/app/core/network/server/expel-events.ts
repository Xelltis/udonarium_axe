/**
 * What a seat and a room server trade over having somebody leave the room, which a room server takes from
 * protocol version 11 on (`SERVER_FEATURE_VERSIONS.expelMember`).
 *
 * - REQUEST (to the server): `{ peerId, bar }`, a GM having somebody leave the room, and with `bar` keeping
 *   them from coming back. Their seats are closed with {@link EXPELLED}
 * - REJECTED (from the server): `{ peerId, reason }`, a request turned down
 * - ADMIT (to the server): `{ userId }`, a GM letting somebody kept out come back
 * - BARRED (from the server, to a GM): `{ members: { userId, name, barredAt }[] }`, everybody kept out
 */
export const ExpelEvent = {
  REQUEST: 'EXPEL_REQUEST',
  REJECTED: 'EXPEL_REJECTED',
  ADMIT: 'ADMIT_REQUEST',
  BARRED: 'BARRED_MEMBERS',
} as const;

/** Those of them only the room server sends. */
export const EXPEL_ANSWERS: readonly string[] = [ExpelEvent.REJECTED, ExpelEvent.BARRED];

/** The code a room server closes the seats of somebody with whom a GM has leave the room, or keeps out of it. */
export const EXPELLED = 'expelled';

/** Why a room server turned such a request down. */
export const EXPEL_REJECT_REASONS = ['not-game-master', 'unknown-peer', 'game-master'] as const;
export type ExpelRejectReason = (typeof EXPEL_REJECT_REASONS)[number];
