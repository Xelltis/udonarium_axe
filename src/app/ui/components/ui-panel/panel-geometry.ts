import type { DockColumns } from '@axe/domain/ui/panel-dock';
import { PANEL_BAR_PX, type PanelObstacle } from '@axe/domain/ui/tool-spread';

/** Where a panel stands and how large it is, in pixels. */
export interface PanelBox {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** How large the window a panel is drawn in is, in pixels. */
export interface ViewSize {
  readonly width: number;
  readonly height: number;
}

/** The edges of a panel on screen, as `getBoundingClientRect` reads them. */
export interface ScreenRect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
}

/**
 * The box that fills the window: a sideways panel fills it along its turned axes, so its box is
 * the window's turned a quarter and centred on it.
 */
export function fullScreenBox(view: ViewSize, sideways: boolean): PanelBox {
  const width = sideways ? view.height : view.width;
  const height = sideways ? view.width : view.height;
  return { left: (view.width - width) / 2, top: (view.height - height) / 2, width, height };
}

/**
 * Where a panel's corner stands once it grows to a size: each way it grows, it grows toward the side
 * of it with more room, keeping the edge nearer the window's where it was, so that a panel standing by
 * an edge does not run over it, nor over what stands along it. A way it does not grow leaves the
 * corner where it is.
 */
export function grownCorner(box: PanelBox, size: ViewSize, view: ViewSize): { left: number; top: number } {
  const along = (start: number, length: number, grown: number, room: number) => {
    const more = grown - length;
    if (more <= 0) return start;
    return start > room - (start + length) ? start - more : start;
  };
  return {
    left: along(box.left, box.width, size.width, view.width),
    top: along(box.top, box.height, size.height, view.height),
  };
}

/**
 * How far a panel has to move to stand inside the window: one wider or taller than the window is
 * centred on it, one over an edge is brought back to that edge, and one inside it stays put.
 */
export function viewportShift(rect: ScreenRect, view: ViewSize): { x: number; y: number } {
  let x = 0;
  let y = 0;

  if (view.width < rect.width) x = view.width / 2 - (rect.left + rect.width / 2);
  else if (rect.left < 0) x = -rect.left;
  else if (view.width < rect.right) x = view.width - rect.right;

  if (view.height < rect.height) y = view.height / 2 - (rect.top + rect.height / 2);
  else if (rect.top < 0) y = -rect.top;
  else if (view.height < rect.bottom) y = view.height - rect.bottom;

  return { x, y };
}

/** The edges a floating panel keeps within, as screen coordinates; an infinite one where it keeps within none. */
export interface PanelFence {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/**
 * The edges of the table's part of the screen a floating panel keeps within: each one beside an edge
 * of the screen something is docked at, a column or a band, open or put away, and none where nothing
 * is, so that a panel may still be left hanging past the window's own edge there.
 */
export function dockedFence(range: PanelFence, docked: DockColumns): PanelFence {
  return {
    left: docked.left > 0 ? range.left : -Infinity,
    top: docked.top > 0 ? range.top : -Infinity,
    right: docked.right > 0 ? range.right : Infinity,
    bottom: docked.bottom > 0 ? range.bottom : Infinity,
  };
}

/**
 * How far a panel has to move to stand within a fence (see `dockedFence`): one over an edge is
 * brought back to that edge, one within it stays put, and one wider or taller than the room between
 * two edges has its left or its top brought to the fence's, so that its bar stands within it.
 */
export function fenceShift(rect: ScreenRect, fence: PanelFence): { x: number; y: number } {
  const across = (from: number, to: number, start: number, end: number) => {
    if (to - from > end - start || from < start) return start - from;
    if (to > end) return end - to;
    return 0;
  };
  return {
    x: across(rect.left, rect.right, fence.left, fence.right),
    y: across(rect.top, rect.bottom, fence.top, fence.bottom),
  };
}

/**
 * The fence a floating panel keeps within once the toolbars floating over the table are taken in (see
 * `dockedFence`): its top brought down a gap below each toolbar that comes over the panel's bar where
 * the fence draws the panel in, and below each one it comes over there in turn, so that no toolbar is
 * left over its bar wherever the edges docked at put it.
 */
export function fenceBelowToolbars(
  rect: ScreenRect,
  fence: PanelFence,
  toolbars: readonly PanelObstacle[],
  gap: number
): PanelFence {
  let top = fence.top;
  for (let round = 0; round <= toolbars.length; round++) {
    const shift = fenceShift(rect, { ...fence, top });
    const left = rect.left + shift.x;
    const right = rect.right + shift.x;
    const barTop = rect.top + shift.y;
    const below = toolbars
      .filter((bar) => bar.left < right && left < bar.left + bar.width)
      .filter((bar) => bar.top < barTop + PANEL_BAR_PX && barTop < bar.top + bar.height)
      .map((bar) => bar.top + bar.height + gap);
    const lowered = Math.max(top, ...below);
    if (lowered === top) break;
    top = lowered;
  }
  return { ...fence, top };
}

/**
 * The size a floating panel is drawn at in the room the table's part of the screen leaves it: as large
 * as it was left, but no wider or taller than that room, nor smaller than its least. A panel turned a
 * quarter is held to the room turned with it, its width running up the screen.
 */
export function sizeWithinRoom(size: ViewSize, least: ViewSize, room: ViewSize, sideways: boolean): ViewSize {
  const across = sideways ? room.height : room.width;
  const down = sideways ? room.width : room.height;
  return {
    width: Math.min(size.width, Math.max(least.width, across)),
    height: Math.min(size.height, Math.max(least.height, down)),
  };
}

/**
 * What to write on a panel to keep it at least as large as its content needs and inside the
 * window: a side that is too short is grown to the least, and a corner the least size would push
 * over the window's edge is pulled back, though never past the window's own corner. Nothing for
 * what is already as it should be; a width or height that could not be read is left alone.
 */
export function leastSizeCorrection(now: PanelBox, least: ViewSize, view: ViewSize): Partial<PanelBox> {
  const correction: { -readonly [K in keyof PanelBox]?: number } = {};
  if (now.width < least.width) correction.width = least.width;
  if (now.height < least.height) correction.height = least.height;

  const overRight = now.left + least.width - view.width;
  if (overRight >= 0) correction.left = Math.max(0, now.left - overRight);

  const overBottom = now.top + least.height - view.height;
  if (overBottom >= 0) correction.top = Math.max(0, now.top - overBottom);

  return correction;
}
