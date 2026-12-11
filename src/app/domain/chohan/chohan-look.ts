/**
 * The dressings a chō-han table can wear, to sit in with the setting a session is played in: the
 * table, the cup, the dice, the tokens bet, the things around and the light. The rules are the same
 * in every one.
 */
export type ChohanLook = 'wa' | 'tavern' | 'casino' | 'neon' | 'court' | 'pirate' | 'starship' | 'festival';

/** Every dressing, in the order they are offered. */
export const CHOHAN_LOOKS: readonly ChohanLook[] = [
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
export const DEFAULT_CHOHAN_LOOK: ChohanLook = 'wa';

/** Whether a value names a dressing. */
export function isChohanLook(value: unknown): value is ChohanLook {
  return typeof value === 'string' && (CHOHAN_LOOKS as readonly string[]).includes(value);
}

/** Reads a dressing, taking anything unknown, such as nothing at all, as the default one. */
export function asChohanLook(value: unknown): ChohanLook {
  return isChohanLook(value) ? value : DEFAULT_CHOHAN_LOOK;
}
