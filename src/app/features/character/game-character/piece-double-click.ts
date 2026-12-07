import { isElementNode } from '@axe/core/util/dom-node';
import { HUD_CONTROLS } from '@axe/ui/tabletop/hud-controls';

/** The pointers that pass over a piece without pressing it, as a mouse and a pen do and a finger does not. */
const HOVERING_POINTERS: ReadonlySet<string> = new Set(['mouse', 'pen']);

/** What a double click on a piece is read from. */
export interface PieceDoubleClick {
  /** The kind of pointer that last pressed the piece, as its press said: `mouse`, `pen` or `touch`; empty where none did. */
  readonly pressedBy: string;
  /** Whether a key was held, which makes the presses Alt's aim, Ctrl's pick or Shift's other move rather than plain ones. */
  readonly withKey: boolean;
  /** Whether it landed on the piece itself (see {@link landsOnPiece}). */
  readonly onPiece: boolean;
  /** Whether the pointer moved off the point it pressed at, as it does when the piece is dragged. */
  readonly moved: boolean;
  /** Whether a press on a piece picks it just now, as while the targets of an effect or a card are picked. */
  readonly picking: boolean;
}

/**
 * Whether a double click opens the piece's detail: a plain double click on the piece itself, made with
 * a pointer that can pass over things without pressing them. A finger's double tap does not, nor one on
 * a handle, a control or a label hung over the piece, nor the end of a drag, nor one while presses on
 * pieces pick them.
 */
export function opensDetailOnDoubleClick(click: PieceDoubleClick): boolean {
  return HOVERING_POINTERS.has(click.pressedBy) && !click.withKey && click.onPiece && !click.moved && !click.picking;
}

/**
 * Whether a press lands on the piece itself: its picture or its pedestal, or the box of the piece the
 * table's canvas hands a press on what it draws of the piece to. A press on a handle or a control is
 * its own, and one on a label hung over the piece, its name, bars or buffs, is not on the piece.
 */
export function landsOnPiece(target: EventTarget | null, box: Element | null): boolean {
  if (!box || !isElementNode(target) || !box.contains(target)) return false;
  if (target.closest(HUD_CONTROLS)) return false;
  return target === box || target.closest('[data-part]') !== null;
}
