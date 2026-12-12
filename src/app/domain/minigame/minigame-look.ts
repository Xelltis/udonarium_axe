/**
 * The dressings the table of the room's games of chance can wear, to sit in with the setting a session
 * is played in: the table, the cup, the dice, the tokens bet, the things around and the light. The
 * rules are the same in every one, and every game wears the one chosen.
 */
export type MinigameLook = 'wa' | 'tavern' | 'casino' | 'neon' | 'court' | 'pirate' | 'starship' | 'festival';

/** Every dressing, in the order they are offered. */
export const MINIGAME_LOOKS: readonly MinigameLook[] = [
  'wa',
  'tavern',
  'casino',
  'neon',
  'court',
  'pirate',
  'starship',
  'festival',
];

/** The dressing a room wears until its game master picks one. */
export const DEFAULT_MINIGAME_LOOK: MinigameLook = 'wa';

/** Whether a value names a dressing. */
export function isMinigameLook(value: unknown): value is MinigameLook {
  return typeof value === 'string' && (MINIGAME_LOOKS as readonly string[]).includes(value);
}

/** Reads a dressing, taking anything unknown, such as nothing at all, as the default one. */
export function asMinigameLook(value: unknown): MinigameLook {
  return isMinigameLook(value) ? value : DEFAULT_MINIGAME_LOOK;
}
