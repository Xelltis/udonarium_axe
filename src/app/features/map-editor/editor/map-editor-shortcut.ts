export { isTypingTarget } from '@axe/core/input/typing-target';

/**
 * The keys of the map editor.
 *
 * It decides only what to do from the key pressed; the panel does it. Nothing happens
 * while something is being typed — a layer being renamed would lose its letters to the
 * tools otherwise.
 */

export type MapEditorCommand =
  | 'panStart'
  | 'panEnd'
  | 'undo'
  | 'redo'
  | 'deleteSelection'
  | 'cancelDraft'
  | 'commitDraft'
  | 'pickTool'
  | 'copyThings'
  | 'groupThings'
  | 'pickAllThings'
  | 'turnThings'
  | 'nudgeThings'
  | 'nudgeRoom'
  | 'changeStorey'
  | 'glide'
  | 'glideEnd'
  | 'changeView';

export interface MapEditorKeyContext {
  /** The focus is in a field. */
  typing: boolean;
  /** The control or command key is held. */
  chord: boolean;
  shift: boolean;
  alt: boolean;
  /** Whether there is anything to delete. */
  hasSelection: boolean;
  /** Whether any of the things set down on the map is picked. */
  hasThings?: boolean;
  /** Whether a room is picked. */
  hasRoom?: boolean;
  /** Whether a thing is held to be set down. */
  holdsThing?: boolean;
  /** Whether the map has more than one storey. */
  hasStoreys?: boolean;
  /** The letters that pick a tool, in upper case. */
  toolKeys: ReadonlySet<string>;
}

export interface MapEditorKeyAction {
  command: MapEditorCommand;
  /** The letter of the tool to pick, for a shortcut that chooses one. */
  shortcut?: string;
  /** How far to turn things, in degrees clockwise, or how many storeys to go up. */
  by?: number;
  /** How far to move things, in cells, or which way the view goes over the map: to the right and down it. */
  x?: number;
  y?: number;
  /** Whether to stop what the browser would otherwise do, such as scrolling or going back. */
  preventDefault: boolean;
}

/** The keys that turn things, and how far, in degrees clockwise. */
const TURNS: Readonly<Record<string, number>> = { '[': -15, ']': 15, '{': -45, '}': 45 };
/** The keys that move things, and which way. */
const ARROWS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
/** How far an arrow moves things, in cells; a whole cell with Shift. */
const NUDGE_CELLS = 0.25;

/**
 * The editor command for a key going down, or null to leave the key to the browser.
 *
 * Space starts panning, Ctrl+Z undoes, Ctrl+Y or Ctrl+Shift+Z redoes, Delete and Backspace remove
 * the selection when there is one, Escape and Enter cancel or finish a draft, and a bare letter
 * picks its tool. Things set down on the map are turned by the brackets, moved by the arrows, copied
 * with Ctrl+D, grouped with Ctrl+G and all picked with Ctrl+A. A room is moved a cell at an arrow.
 * Page Up and Page Down go from storey to storey of a map of several. With nothing picked, the arrows go over the map for
 * as long as they are held.
 */
export function mapEditorKeyDown(key: string, code: string, context: MapEditorKeyContext): MapEditorKeyAction | null {
  if (context.typing) return null;
  // Held down it drags the view, and it is read by its place on the keyboard rather than its letter.
  if (code === 'Space') return { command: 'panStart', preventDefault: true };

  const letter = key.toLowerCase();
  if (context.chord && letter === 'z' && !context.shift) return { command: 'undo', preventDefault: true };
  if (context.chord && (letter === 'y' || (context.shift && letter === 'z'))) {
    return { command: 'redo', preventDefault: true };
  }

  if (context.hasStoreys && !context.chord && (key === 'PageUp' || key === 'PageDown')) {
    return { command: 'changeStorey', by: key === 'PageUp' ? 1 : -1, preventDefault: true };
  }

  if (context.chord && letter === 'a') return { command: 'pickAllThings', preventDefault: true };
  if (context.hasThings || context.holdsThing) {
    const turn = TURNS[key];
    if (turn && !context.chord) return { command: 'turnThings', by: turn, preventDefault: true };
  }
  if (context.hasRoom && ARROWS[key] && !context.chord) {
    const [x, y] = ARROWS[key];
    return { command: 'nudgeRoom', x, y, preventDefault: true };
  }
  if (context.hasThings) {
    if (context.chord && letter === 'd') return { command: 'copyThings', preventDefault: true };
    if (context.chord && letter === 'g') return { command: 'groupThings', preventDefault: true };
    const way = ARROWS[key];
    const step = context.shift ? 1 : NUDGE_CELLS;
    if (way && !context.chord) {
      return { command: 'nudgeThings', x: way[0] * step, y: way[1] * step, preventDefault: true };
    }
  }

  if (ARROWS[key] && !context.chord && !context.alt) {
    const [x, y] = ARROWS[key];
    return { command: 'glide', x, y, preventDefault: true };
  }

  // With nothing selected the key belongs to the browser, which walks back through the history.
  if (key === 'Delete' || key === 'Backspace') {
    return context.hasSelection ? { command: 'deleteSelection', preventDefault: true } : null;
  }
  if (key === 'Escape') return { command: 'cancelDraft', preventDefault: false };
  if (key === 'Enter') return { command: 'commitDraft', preventDefault: false };

  const shortcut = key.toUpperCase();
  if (!context.chord && !context.alt && shortcut === 'Q') return { command: 'changeView', preventDefault: true };
  if (!context.chord && !context.alt && context.toolKeys.has(shortcut)) {
    return { command: 'pickTool', shortcut, preventDefault: true };
  }
  return null;
}

/** Ends panning when Space comes up, and going over the map as an arrow does; every other key does nothing on release. */
export function mapEditorKeyUp(code: string): MapEditorKeyAction | null {
  if (code === 'Space') return { command: 'panEnd', preventDefault: false };
  return code in ARROWS ? { command: 'glideEnd', preventDefault: false } : null;
}
