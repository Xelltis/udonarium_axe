/**
 * The games of chance the room can play together while it waits, each one part of the minigames panel
 * that the reader turns to. They share the points a browser plays with, the dressings of the table and
 * what may be staked; what is called and what it pays is each game's own.
 */
export type MinigameName = 'chohan' | 'sicbo';

/** Every game, in the order the panel offers them. */
export const MINIGAMES: readonly MinigameName[] = ['chohan', 'sicbo'];

/** The game the panel shows before the reader has turned it to any. */
export const FIRST_MINIGAME: MinigameName = 'chohan';

/** Whether a value names one of the games. */
export function isMinigameName(value: unknown): value is MinigameName {
  return typeof value === 'string' && (MINIGAMES as readonly string[]).includes(value);
}
