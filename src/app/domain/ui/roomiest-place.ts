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
 * Where something of a size is best placed inside an area, out of the way of the boxes already
 * taken there: where it covers the least of them, a box being kept `gap` clear of round about; of
 * places covering as little, the one nearest the corner wished for. The wish itself is tried first,
 * pulled inside the area, so where it covers nothing it is the place. Otherwise the corners tried lie
 * a step apart across the area, from its top left to where the thing reaches its far edges. Something
 * larger than the area one way stands at the area's near edge that way.
 */
export function roomiestPlace(
  size: PlaceSize,
  area: ScreenBox,
  taken: readonly ScreenBox[],
  wish: PlaceCorner,
  gap = 0,
  step = PLACE_STEP_PX
): PlaceCorner {
  const kept = taken.map((box) => ({
    left: box.left - gap,
    top: box.top - gap,
    right: box.right + gap,
    bottom: box.bottom + gap,
  }));
  const lefts = cornersAlong(area.left, area.right - size.width, wish.left, step);
  const tops = cornersAlong(area.top, area.bottom - size.height, wish.top, step);
  const wished = { left: lefts[0], top: tops[0] };
  let best = wished;
  let bestCover = coverOf(wished, size, kept);
  if (bestCover === 0) return wished;
  let bestReach = 0;
  for (const top of tops) {
    for (const left of lefts) {
      const cover = coverOf({ left, top }, size, kept);
      if (cover > bestCover) continue;
      const reach = (left - wished.left) ** 2 + (top - wished.top) ** 2;
      if (cover < bestCover || reach < bestReach) {
        best = { left, top };
        bestCover = cover;
        bestReach = reach;
      }
    }
  }
  return best;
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

/** How much of the boxes taken something placed at a corner covers, counted box by box. */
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
