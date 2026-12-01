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
