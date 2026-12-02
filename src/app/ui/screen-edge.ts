import type { TableRange } from '@axe/domain/ui/panel-dock';

/**
 * Marks what stands over the table at the edges of the screen: the menu, the toolbars, the widgets,
 * the music player, and the bars novel mode lays over the screen. What is read in the middle of the
 * screen, as a balloon of novel mode is, keeps clear of everything marked, so none of it is drawn
 * over or under what is read. A part that comes and goes is marked only while it is out.
 */
export const SCREEN_EDGE_ATTRIBUTE = 'data-screen-edge';

/** A box on the screen, in px from its top left corner. */
export interface ScreenBox {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

type Edge = 'top' | 'bottom' | 'left' | 'right';

/** The edges in the order a tie between them goes, the top and the foot first. */
const EDGES: readonly Edge[] = ['top', 'bottom', 'left', 'right'];

/** The boxes of what is marked as standing at the edges of the screen, as they are drawn now; one drawn at no size is left out. */
export function screenEdgeBoxes(document: Document): ScreenBox[] {
  return Array.from(document.querySelectorAll(`[${SCREEN_EDGE_ATTRIBUTE}]`))
    .map((element) => element.getBoundingClientRect())
    .filter((rect) => rect.width >= 1 && rect.height >= 1)
    .map(({ left, top, right, bottom }) => ({ left, top, right, bottom }));
}

/**
 * The part of the table's range clear of the boxes standing at its edges, `gap` in from each of them
 * and from the range's own edges.
 *
 * Each box is taken off the range by the thinnest strip along one of the range's edges that holds
 * the whole of it: a column down the left side moves the left edge past it, a bar along the top
 * moves the top edge under it, and a button in a corner, as thin one way as the other, is taken off
 * the top or the foot, which leaves the width whole. A box wholly outside the range, as one over a
 * docked panel is, takes nothing.
 */
export function roomClearOf(range: TableRange, boxes: readonly ScreenBox[], gap: number): ScreenBox {
  let { left, top, right, bottom } = range;
  for (const box of boxes) {
    if (box.right <= range.left || box.left >= range.right || box.bottom <= range.top || box.top >= range.bottom) {
      continue;
    }
    switch (thinnestEdge(range, box)) {
      case 'top':
        top = Math.max(top, box.bottom);
        break;
      case 'bottom':
        bottom = Math.min(bottom, box.top);
        break;
      case 'left':
        left = Math.max(left, box.right);
        break;
      case 'right':
        right = Math.min(right, box.left);
        break;
    }
  }
  return { left: left + gap, top: top + gap, right: right - gap, bottom: bottom - gap };
}

function thinnestEdge(range: TableRange, box: ScreenBox): Edge {
  return EDGES.reduce((thinnest, edge) =>
    stripWidth(range, box, edge) < stripWidth(range, box, thinnest) ? edge : thinnest
  );
}

/** How wide a strip along an edge of the range has to be to hold the whole of the box. */
function stripWidth(range: TableRange, box: ScreenBox, edge: Edge): number {
  switch (edge) {
    case 'top':
      return box.bottom - range.top;
    case 'bottom':
      return range.bottom - box.top;
    case 'left':
      return box.right - range.left;
    case 'right':
      return range.right - box.left;
  }
}
