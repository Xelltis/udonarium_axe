/** The error type a session ends with when its seat, dropped from its room, could not get back in. */
export const ROOM_REJOIN_GAVE_UP_ERROR = 'room-rejoin-gave-up';

/** The seat was dropped from its room and every try at joining it again failed; the last failure is its cause. */
export class RoomRejoinGaveUpError extends Error {
  override readonly name = ROOM_REJOIN_GAVE_UP_ERROR;

  constructor(cause: Error) {
    super(`Could not join the room again: ${cause.message}`, { cause });
  }
}
