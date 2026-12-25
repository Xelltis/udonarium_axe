import type { FirstPersonMove } from '@axe/domain/tabletop/first-person/first-person-lattice';

/** What a key on the table asks for, done to the pieces picked out on it. */
export type TabletopShortcutCommand =
  | 'target'
  | 'clearTargets'
  | 'targetAll'
  | 'targetSide'
  | 'nextTarget'
  | 'previousTarget'
  | 'toggleDisclosure'
  | 'toggleRuler'
  | 'copy'
  | 'paste'
  | TabletopWalkCommand;

/** A step the pieces picked out are to take, by the way it goes from the top of the screen. */
export type TabletopWalkCommand = `walk:${FirstPersonMove}`;

/**
 * The keys that walk the pieces, by where they stand on the keyboard and as the first-person view has them:
 * the four in the hand on squares, and Z and C besides on hexes, whose ways back lie aslant.
 */
const WALKS: ReadonlyMap<string, FirstPersonMove> = new Map([
  ['KeyW', 'forward'],
  ['KeyS', 'back'],
  ['KeyA', 'left'],
  ['KeyD', 'right'],
  ['KeyZ', 'backLeft'],
  ['KeyC', 'backRight'],
] as const);

/** The way a command walks the pieces, or null for a command that walks none. */
export function walkOfCommand(command: TabletopShortcutCommand): FirstPersonMove | null {
  return command.startsWith('walk:') ? (command.slice('walk:'.length) as FirstPersonMove) : null;
}

/**
 * Where the focus is as a key is pressed: on nothing; on a control pressed with the pointer, which
 * keeps the focus though the reader went back to the table; or on one moved to from the keyboard.
 */
export type TabletopKeyFocus = 'none' | 'pressed' | 'keyboard';

export interface TabletopKeyContext {
  /** Where the focus is; a key on the table is read where it is on nothing (see {@link tabletopKeyDown}). */
  focus: TabletopKeyFocus;
  /** Whether the pointer last pressed the table, whatever has kept the focus since. */
  onTable: boolean;
  /** Whether some words of the page are picked out, which copying is of. */
  wordsPicked: boolean;
  /** A dialog stands over the table, which takes the keys. */
  modal: boolean;
  typing: boolean;
  composing: boolean;
  /** Ctrl or meta is down, so the key belongs to the browser or another shortcut. */
  chord: boolean;
  /** Alt is down, which turns aiming at the picked pieces into aiming at a whole set of them. */
  alt: boolean;
  /** Shift is down, which turns aiming at the picked pieces into taking every aim away. */
  shift: boolean;
  /**
   * Where on the keyboard the key is, as `KeyboardEvent.code` tells, which the keys that walk the pieces are
   * read by, and a key held with Alt, since Option on a Mac writes another letter in its place.
   */
  code: string;
}

/**
 * What a key press on the table asks of the picked pieces.
 *
 * T aims at them and Shift+T takes every aim away, as the same keys do in the first-person view.
 * Alt+T aims at every piece on the table, and Alt+Shift+T at every piece on the side of the one
 * picked, the T read where it stands on the keyboard. Tab aims at the next piece of the other side,
 * nearest first, and Shift+Tab at the one before. G switches who they are disclosed to, and M takes
 * the ruler up or puts it away. W, A, S and D, and on hexes Z and C, walk the pieces a step ({@link WALKS}).
 * The letters are read without regard to case and in their full-width
 * forms too, for a board left in Japanese input.
 *
 * Ctrl+C copies the pieces picked and Ctrl+V lays what was copied, with Command on a Mac, where the reader is
 * at the table: with the focus on nothing or left on a control as they went back there. While words of the
 * page are picked out, the copying is the browser's.
 *
 * Nothing is read while text is typed or under a dialog, nor any other key with Ctrl or meta down, or but T
 * with Alt down. The letters are read with the focus on nothing alone. Tab is read too with the focus left on a control the
 * pointer pressed, as the reader went back to the table; with the focus moved from the keyboard, it
 * moves the focus on, as it does everywhere else.
 */
export function tabletopKeyDown(key: string, context: TabletopKeyContext): TabletopShortcutCommand | null {
  if (context.typing || context.composing || context.modal) return null;
  if (context.chord) return chordOf(key, context);
  if (context.alt) {
    if (context.focus !== 'none' || context.code !== 'KeyT') return null;
    return context.shift ? 'targetSide' : 'targetAll';
  }
  if (key === 'Tab') {
    if (context.focus === 'keyboard') return null;
    return context.shift ? 'previousTarget' : 'nextTarget';
  }
  if (context.focus !== 'none') return null;
  const letter = key.normalize('NFKC').toLowerCase();
  if (letter === 't') return context.shift ? 'clearTargets' : 'target';
  if (letter === 'g' && !context.shift) return 'toggleDisclosure';
  if (letter === 'm' && !context.shift) return 'toggleRuler';
  const walk = context.shift ? undefined : WALKS.get(context.code);
  return walk ? `walk:${walk}` : null;
}

function chordOf(key: string, context: TabletopKeyContext): TabletopShortcutCommand | null {
  if (context.alt || context.shift) return null;
  if (context.focus === 'keyboard' || (context.focus === 'pressed' && !context.onTable)) return null;
  const letter = key.toLowerCase();
  if (letter === 'c') return context.wordsPicked ? null : 'copy';
  return letter === 'v' ? 'paste' : null;
}
