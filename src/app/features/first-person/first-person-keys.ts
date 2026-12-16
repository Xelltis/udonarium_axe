import {
  FirstPersonLattice,
  FirstPersonMove,
  offersMove,
} from '@axe/domain/tabletop/first-person/first-person-lattice';

export type FirstPersonCommand =
  | { kind: 'move'; move: FirstPersonMove }
  | { kind: 'turn'; turn: 1 | -1 }
  | { kind: 'examine' }
  | { kind: 'pressSwitch' }
  | { kind: 'torch' }
  | { kind: 'exit' }
  | { kind: 'target' }
  | { kind: 'clearTargets' }
  | { kind: 'targetAll' }
  | { kind: 'targetSide' }
  | { kind: 'castPicks' }
  | { kind: 'cancelPicks' }
  | { kind: 'endLook' };

export interface FirstPersonKeyContext {
  typing: boolean;
  composing: boolean;
  /** Ctrl or meta is down, so the key belongs to the browser or another shortcut. */
  chord: boolean;
  /** Alt is down, with which T aims at a whole set of pieces and no other key is read. */
  alt?: boolean;
  busy: boolean;
  shift: boolean;
  picking: boolean;
  forced: boolean;
  lattice: FirstPersonLattice;
  /** Whether the view is dragged about or left looking away, which Escape brings back ahead before anything else. */
  looking?: boolean;
}

const MOVES = new Map<string, FirstPersonMove>([
  ['KeyW', 'forward'],
  ['ArrowUp', 'forward'],
  ['KeyS', 'back'],
  ['ArrowDown', 'back'],
  ['KeyA', 'left'],
  ['KeyD', 'right'],
  ['KeyZ', 'backLeft'],
  ['KeyC', 'backRight'],
]);

const TURNS = new Map<string, 1 | -1>([
  ['KeyQ', -1],
  ['ArrowLeft', -1],
  ['KeyE', 1],
  ['ArrowRight', 1],
]);

/**
 * What a key press in the first-person view asks for, read by where the key stands on the keyboard.
 * T aims at the piece ahead and Shift+T takes every aim away; Alt+T aims at every piece on the
 * table, and Alt+Shift+T at every piece on the side of the piece looked out of, as on the table.
 */
export function firstPersonKeyDown(code: string, context: FirstPersonKeyContext): FirstPersonCommand | null {
  if (context.typing || context.composing || context.chord || context.busy) return null;
  if (context.alt) {
    if (code !== 'KeyT') return null;
    return context.shift ? { kind: 'targetSide' } : { kind: 'targetAll' };
  }
  const move = MOVES.get(code);
  if (move) return offersMove(context.lattice, move) ? { kind: 'move', move } : null;
  const turn = TURNS.get(code);
  if (turn) return { kind: 'turn', turn };
  if (code === 'KeyT') return context.shift ? { kind: 'clearTargets' } : { kind: 'target' };
  if (code === 'Enter' || code === 'NumpadEnter') return context.picking ? { kind: 'castPicks' } : null;
  if (code === 'Space') return { kind: 'examine' };
  if (code === 'KeyR') return { kind: 'pressSwitch' };
  if (code === 'KeyF') return { kind: 'torch' };
  if (code === 'Escape') {
    if (context.looking) return { kind: 'endLook' };
    if (context.picking) return { kind: 'cancelPicks' };
    return context.forced ? null : { kind: 'exit' };
  }
  return null;
}
