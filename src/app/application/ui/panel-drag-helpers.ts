import { clamp } from '@axe/core/util/clamp';
import { cornerHolding } from '@axe/domain/ui/panel-dock';

/** A box on the screen, in the terms `getBoundingClientRect` answers in. */
export interface DragRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Where a frame may be dropped on, and how far forward it stands. */
export interface PanelDropZone {
  bar: DragRect;
  strip: DragRect | null;
  /** How far forward the frame stands, so the one in front takes a drop meant for it. */
  z: number;
}

export interface TabbablePanelFacts {
  isCutIn: boolean;
  cutInIdentifier: string;
  layer: number;
  frameless: boolean;
  invisible: boolean;
  ghost: boolean;
  windowed: boolean;
}

/**
 * Whether a panel may share a frame with others.
 *
 * A cut-in is a window of its own making, wearing no box and sometimes no picture at all; a
 * panel given a shelf of its own is there to sit above something in particular, which a tab
 * cannot do; one in a window of its own is wearing the operating system's frame rather than
 * one of ours.
 */
export function isTabbablePanel(facts: TabbablePanelFacts): boolean {
  if (facts.isCutIn || facts.cutInIdentifier.length > 0) return false;
  if (facts.layer !== 0) return false;
  if (facts.frameless || facts.invisible || facts.ghost) return false;
  return !facts.windowed;
}

function holds(rect: DragRect | null, x: number, y: number): boolean {
  if (!rect) return false;
  return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
}

/**
 * Which zone a bar let go of here would join: the one in front, where they overlap.
 *
 * Only the bar and the row of names take a drop. Dropping on the body of a panel is how a
 * panel is put down beside another rather than into it, which is what dragging has always
 * done and goes on doing.
 */
export function findDropZone<T extends { zone: PanelDropZone }>(
  pointer: { x: number; y: number },
  zones: readonly T[]
): T | null {
  let found: T | null = null;
  for (const entry of zones) {
    if (!holds(entry.zone.bar, pointer.x, pointer.y) && !holds(entry.zone.strip, pointer.x, pointer.y)) continue;
    if (!found || entry.zone.z >= found.zone.z) found = entry;
  }
  return found;
}

/** Where the pointer is, whether it came from a mouse or a finger. */
export function pointerOf(event: MouseEvent | TouchEvent): { x: number; y: number } | null {
  if ('touches' in event) {
    const touch = event.touches[0] ?? event.changedTouches[0];
    return touch ? { x: touch.clientX, y: touch.clientY } : null;
  }
  return { x: event.clientX, y: event.clientY };
}

/** Where a name let go of at this point lands in a row of them. */
export function tabInsertIndex(x: number, pills: readonly DragRect[]): number {
  for (const [index, pill] of pills.entries()) {
    if (x < pill.left + (pill.right - pill.left) / 2) return index;
  }
  return pills.length;
}

/** How far down its bar a panel pulled out of a group is held, in px: the middle of the bar. */
const TEAR_OFF_HOLD_PX = 14;

/**
 * Where the corner of a panel pulled out of a group stands: under the pointer that pulled it, on
 * screen.
 *
 * Held by its bar rather than by its middle, since that is where the hand is. A panel turned by
 * `degrees` clockwise, as the frame it was pulled out of is turned, is held by its bar where the
 * turn carries it (see `cornerHolding`), and kept on screen as it is drawn turned.
 */
export function tearOffBox(
  pointer: { x: number; y: number },
  size: { width: number; height: number },
  viewport: { width: number; height: number },
  degrees = 0
): { left: number; top: number } {
  const corner = cornerHolding(pointer, { x: size.width / 2, y: TEAR_OFF_HOLD_PX }, size, degrees);
  const sideways = degrees === 90 || degrees === 270;
  const drawn = sideways ? { width: size.height, height: size.width } : size;
  const inset = { x: (size.width - drawn.width) / 2, y: (size.height - drawn.height) / 2 };
  const left = clamp(corner.left + inset.x, 0, Math.max(0, viewport.width - drawn.width)) - inset.x;
  const top = clamp(corner.top + inset.y, 0, Math.max(0, viewport.height - drawn.height)) - inset.y;
  return { left: Math.round(left), top: Math.round(top) };
}
