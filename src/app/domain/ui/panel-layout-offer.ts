import { clamp } from '@axe/core/util/clamp';
import { isDockBand } from '@axe/domain/ui/panel-dock';
import {
  fitLayoutFrame,
  PanelLayout,
  PanelLayoutBox,
  PanelLayoutFrame,
  readPanelLayoutFrame,
  trimPanelLayoutName,
} from '@axe/domain/ui/panel-layout';

/**
 * An arrangement of the room's panels handed round the chat, for the others to bring their screens
 * to. Its frames travel as they were kept, whatever a later version keeps in them, and are read the
 * way a browser reads the ones it keeps; where each stands is carried over to the reader's window
 * from the one it was kept in.
 */

/** The size of a window, in CSS pixels. */
export interface LayoutView {
  readonly width: number;
  readonly height: number;
}

/** How many frames an offered arrangement may bring; those past it are not read. */
export const MAX_OFFERED_FRAMES = 24;

/** How many panels an offered arrangement may open; those past it are not read. */
export const MAX_OFFERED_PANELS = 48;

/** An offered arrangement as it reads. */
export interface PanelLayoutOffer {
  readonly name: string;
  /** The window it was kept in; null where that cannot be read. */
  readonly view: LayoutView | null;
  readonly frames: readonly PanelLayoutFrame[];
  /** How many of the panels it names are not read: ones this version has not, in frames that cannot be read, or past the most it may bring. */
  readonly unread: number;
}

/** An arrangement kept in a window of a size, as it is handed round. */
export function panelLayoutOfferOf(
  layout: PanelLayout,
  view: LayoutView
): { name: string; view: LayoutView; frames: readonly PanelLayoutFrame[] } {
  return { name: layout.name, view: { width: view.width, height: view.height }, frames: layout.frames };
}

/**
 * Reads an offered arrangement as anyone may have written it, or null where it holds no frames at
 * all. A frame is read as a kept one is, and only so many frames and panels as an arrangement may
 * bring are read; every panel left unread is counted.
 */
export function readPanelLayoutOffer(body: unknown): PanelLayoutOffer | null {
  if (!isRecord(body) || !Array.isArray(body['frames'])) return null;
  const frames: PanelLayoutFrame[] = [];
  let read = 0;
  let unread = 0;
  for (const [at, value] of (body['frames'] as unknown[]).entries()) {
    const named = isRecord(value) && Array.isArray(value['panels']) ? value['panels'].length : 0;
    const frame = at < MAX_OFFERED_FRAMES ? readPanelLayoutFrame(value) : null;
    if (!frame || read + frame.panels.length > MAX_OFFERED_PANELS) {
      unread += named;
      continue;
    }
    frames.push(frame);
    read += frame.panels.length;
    unread += named - frame.panels.length;
  }
  const name = typeof body['name'] === 'string' ? trimPanelLayoutName(body['name']) : '';
  return { name, view: readView(body['view']), frames, unread };
}

/**
 * Where a frame kept in one window stands in another: no larger than the other, and as far across
 * the room left beside it as it stood in the first, so that a frame against an edge stays against
 * it. Kept where it was, inside the other, where the first window is not known. A frame docked at a
 * side comes away to its box before carried over the same way, and its column takes as much of the
 * width of the other window as it took of the first, a band at the top or the bottom as much of the
 * height. Anything else the frame carries is kept as it is.
 */
export function relocateLayoutFrame(
  frame: PanelLayoutFrame,
  from: LayoutView | null,
  to: LayoutView
): PanelLayoutFrame {
  const moved = { ...frame, ...relocateBox(frame, from, to) };
  if (!frame.dock) return moved;
  const across = isDockBand(frame.dock.side) ? 'height' : 'width';
  const columnWidth = from ? Math.round((frame.dock.columnWidth / from[across]) * to[across]) : frame.dock.columnWidth;
  return { ...moved, dock: { ...frame.dock, before: relocateBox(frame.dock.before, from, to), columnWidth } };
}

function relocateBox(frame: PanelLayoutBox, from: LayoutView | null, to: LayoutView): PanelLayoutBox {
  const width = Math.min(frame.width, to.width);
  const height = Math.min(frame.height, to.height);
  const box = {
    left: along(frame.left, frame.width, from?.width, to.width - width),
    top: along(frame.top, frame.height, from?.height, to.height - height),
    width,
    height,
  };
  return fitLayoutFrame(box, to);
}

/** An offered arrangement as one to bring back in a window of a size, under an id of its own. */
export function offeredPanelLayout(offer: PanelLayoutOffer, view: LayoutView, id: string): PanelLayout {
  return { id, name: offer.name, frames: offer.frames.map((frame) => relocateLayoutFrame(frame, offer.view, view)) };
}

function along(start: number, size: number, span: number | undefined, room: number): number {
  if (span === undefined) return start;
  const slack = span - size;
  return slack > 0 ? Math.round(clamp(start / slack, 0, 1) * room) : 0;
}

function readView(value: unknown): LayoutView | null {
  if (!isRecord(value)) return null;
  const { width, height } = value;
  const positive = (held: unknown): held is number => typeof held === 'number' && Number.isFinite(held) && held > 0;
  return positive(width) && positive(height) ? { width, height } : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
