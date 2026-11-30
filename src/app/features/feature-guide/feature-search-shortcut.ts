export type FeatureSearchCommand = 'toggle' | 'close';

export interface FeatureSearchKeyContext {
  /** Ctrl is down, or command on an Apple keyboard, where command is what such a key goes with. */
  mod: boolean;
  alt: boolean;
  shift: boolean;
  /** A word is still being composed, as Japanese is before it is settled on. */
  composing: boolean;
  /** Whether the search is out, which is the only time escape has anything to put away. */
  searching: boolean;
}

/**
 * What a key press asks of the search for a feature.
 *
 * Ctrl+K brings it out and puts it away again, from anywhere, the chat box included: it is asked
 * for in the middle of doing something else, and a key that only worked off the text boxes would
 * not be there when it was wanted. Escape puts it away while it is out.
 */
export function featureSearchKeyDown(key: string, context: FeatureSearchKeyContext): FeatureSearchCommand | null {
  if (context.composing) return null;
  if (context.mod && !context.alt && !context.shift && key.toLowerCase() === 'k') return 'toggle';
  if (key === 'Escape' && context.searching && !context.mod && !context.alt) return 'close';
  return null;
}
