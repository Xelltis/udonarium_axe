/** The game system a seat rolls with before it has picked one: the plain dice bot. */
export const PLAIN_GAME_TYPE = 'DiceBot';

/**
 * The game system whose dice bot reads the lines a seat sends.
 *
 * Until the seat picks one itself, the plain dice bot it starts with stands for the room's default,
 * so a room set to a system rolls with it wherever a line is written. One picked by the seat is kept,
 * the plain dice bot included.
 *
 * @param own The game system the seat's input holds.
 * @param pickedByUser Whether the seat picked it, rather than being left on what it started with.
 * @param roomDefault The game system the room is set to, where the room holds one.
 */
export function gameTypeRolled(own: string, pickedByUser: boolean, roomDefault: string | undefined): string {
  return own === PLAIN_GAME_TYPE && !pickedByUser ? (roomDefault ?? own) : own;
}

/** What a seat's window holds of a game system, for {@link gameTypeSpoken} to fall back on. */
export interface HeldGameType {
  readonly own: string;
  readonly pickedByUser: boolean;
  readonly roomDefault: string | undefined;
}

/**
 * The game system a line said in a chat window is rolled with: the one the palette of the piece it is
 * said as is set to, else what the seat's window comes to (see {@link gameTypeRolled}).
 *
 * The plain dice bot a palette is made with counts as none set, or nothing chosen further along could
 * ever be heard.
 */
export function gameTypeSpoken(ofPiece: string, held: HeldGameType): string {
  if (ofPiece !== '' && ofPiece !== PLAIN_GAME_TYPE) return ofPiece;
  return gameTypeRolled(held.own, held.pickedByUser, held.roomDefault);
}
