import type { ScreenBox } from '@axe/domain/ui/screen-box';

/** The size of something to be placed on the screen, in px. */
export interface PlaceSize {
  readonly width: number;
  readonly height: number;
}

/** Where the top left corner of something placed on the screen stands, in px. */
export interface PlaceCorner {
  readonly left: number;
  readonly top: number;
}

/** How far apart the corners tried are, in px, across and down. */
export const PLACE_STEP_PX = 16;

/**
 * What already stands where something is to be placed: what it would be drawn over, and what would
 * be drawn over it.
 */
export interface PlaceTaken {
  /** What it would be drawn over, as the panels standing are by a panel opening in front of them. */
  readonly under: readonly ScreenBox[];
  /** What would be drawn over it, hiding what it shows there, as the tools standing over the panels. */
  readonly over: readonly ScreenBox[];
}

/**
 * Where something of a size is best placed inside an area, out of the way of what is taken there: where
 * as little of it as may be lies under what stands over it (`PlaceTaken.over`), and of those places,
 * where it covers the least of what it stands over (`PlaceTaken.under`), a box being kept `gap` clear
 * of round about; of places as good, the one nearest the corner wished for. Being hidden is always the
 * worse, as what it shows is not to be seen or reached there, where what it covers it is drawn in front
 * of. The wish itself is tried first, pulled inside the area, so where it is under nothing and covers
 * nothing it is the place. Otherwise the corners tried lie a step apart across the area, from its top
 * left to where the thing reaches its far edges. Something larger than the area one way stands at the
 * area's near edge that way.
 */
export function roomiestPlace(
  size: PlaceSize,
  area: ScreenBox,
  taken: PlaceTaken,
  wish: PlaceCorner,
  gap = 0,
  step = PLACE_STEP_PX
): PlaceCorner {
  const under = taken.under.map((box) => widened(box, gap));
  const over = taken.over.map((box) => widened(box, gap));
  const lefts = cornersAlong(area.left, area.right - size.width, wish.left, step);
  const tops = cornersAlong(area.top, area.bottom - size.height, wish.top, step);
  const wished = { left: lefts[0], top: tops[0] };
  let best = wished;
  let bestHidden = coverOf(wished, size, over);
  let bestCover = coverOf(wished, size, under);
  if (bestHidden === 0 && bestCover === 0) return wished;
  let bestReach = 0;
  for (const top of tops) {
    for (const left of lefts) {
      const hidden = coverOf({ left, top }, size, over);
      if (hidden > bestHidden) continue;
      const cover = coverOf({ left, top }, size, under);
      if (hidden === bestHidden && cover > bestCover) continue;
      const reach = (left - wished.left) ** 2 + (top - wished.top) ** 2;
      if (hidden < bestHidden || cover < bestCover || reach < bestReach) {
        best = { left, top };
        bestHidden = hidden;
        bestCover = cover;
        bestReach = reach;
      }
    }
  }
  return best;
}

/** How wide the widest stretch across an area is that none of the boxes stands anywhere in, kept `gap` clear of. */
export function widestAcross(area: ScreenBox, taken: readonly ScreenBox[], gap = 0): number {
  const inTheWay = taken
    .map((box) => widened(box, gap))
    .filter(({ top, bottom }) => top < area.bottom && bottom > area.top)
    .sort((a, b) => a.left - b.left);
  let widest = 0;
  let from = area.left;
  for (const { left, right } of inTheWay) {
    widest = Math.max(widest, Math.min(left, area.right) - from);
    from = Math.max(from, right);
  }
  return Math.max(widest, area.right - from);
}

/** A box grown by `gap` on every side. */
function widened(box: ScreenBox, gap: number): ScreenBox {
  return { left: box.left - gap, top: box.top - gap, right: box.right + gap, bottom: box.bottom + gap };
}

/**
 * The corners tried along one way, the wish pulled between the near and far ends first, then every
 * step from the near end, and the far end. Where the far end falls before the near one, as for
 * something larger than the area, only the near end is tried.
 */
function cornersAlong(near: number, far: number, wish: number, step: number): number[] {
  if (far <= near) return [near];
  const corners = [Math.min(Math.max(wish, near), far)];
  for (let at = near; at < far; at += step) corners.push(at);
  corners.push(far);
  return corners;
}

/** How much of the boxes given something placed at a corner overlaps, counted box by box. */
function coverOf(corner: PlaceCorner, size: PlaceSize, taken: readonly ScreenBox[]): number {
  const right = corner.left + size.width;
  const bottom = corner.top + size.height;
  let cover = 0;
  for (const box of taken) {
    const across = Math.min(right, box.right) - Math.max(corner.left, box.left);
    const down = Math.min(bottom, box.bottom) - Math.max(corner.top, box.top);
    if (across > 0 && down > 0) cover += across * down;
  }
  return cover;
}
