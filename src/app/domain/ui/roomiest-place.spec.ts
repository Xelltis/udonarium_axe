import { type PlaceTaken, roomiestPlace } from '@axe/domain/ui/roomiest-place';
import type { ScreenBox } from '@axe/domain/ui/screen-box';

const AREA: ScreenBox = { left: 0, top: 0, right: 1280, bottom: 800 };
const SIZE = { width: 400, height: 300 };

function box(left: number, top: number, right: number, bottom: number): ScreenBox {
  return { left, top, right, bottom };
}

/** Panels standing, which what is placed would be drawn over. */
function panels(...boxes: ScreenBox[]): PlaceTaken {
  return { under: boxes, over: [] };
}

describe('roomiestPlace()', () => {
  it('keeps the corner wished for where it covers nothing taken', () => {
    expect(roomiestPlace(SIZE, AREA, panels(box(600, 0, 1280, 800)), { left: 105, top: 70 })).toEqual({
      left: 105,
      top: 70,
    });
  });

  it('pulls a corner wished for outside the area back inside it', () => {
    expect(roomiestPlace(SIZE, AREA, panels(), { left: 1200, top: -40 })).toEqual({ left: 880, top: 0 });
  });

  it('moves out of what the wish would cover, to the clear place nearest the wish', () => {
    const chat = box(0, 0, 525, 800);

    expect(roomiestPlace(SIZE, AREA, panels(chat), { left: 105, top: 70 })).toEqual({ left: 528, top: 70 });
  });

  it('keeps a gap round what is taken', () => {
    const chat = box(0, 0, 525, 800);

    expect(roomiestPlace(SIZE, AREA, panels(chat), { left: 105, top: 70 }, 8)).toEqual({ left: 544, top: 70 });
  });

  it('covers as little as it can where no place is clear, nearest the wish of those', () => {
    const left = box(0, 0, 700, 800);
    const right = box(800, 0, 1280, 800);

    expect(roomiestPlace(SIZE, AREA, panels(left, right), { left: 0, top: 0 })).toEqual({ left: 400, top: 0 });
  });

  it('would rather cover a panel than be hidden under what stands over the panels', () => {
    const menu = box(0, 0, 360, 800);
    const chat = box(400, 0, 1280, 800);

    expect(roomiestPlace(SIZE, AREA, { under: [chat], over: [menu] }, { left: 105, top: 70 })).toEqual({
      left: 368,
      top: 70,
    });
  });

  it('is hidden as little as it can be where every place is under something, nearest the wish of those', () => {
    const left = box(0, 0, 700, 800);
    const right = box(800, 0, 1280, 800);

    expect(roomiestPlace(SIZE, AREA, { under: [], over: [left, right] }, { left: 0, top: 0 })).toEqual({
      left: 400,
      top: 0,
    });
  });

  it('stands something larger than the area at its near edge that way', () => {
    expect(
      roomiestPlace({ width: 1400, height: 300 }, AREA, panels(box(0, 0, 1280, 200)), { left: 300, top: 0 })
    ).toEqual({
      left: 0,
      top: 208,
    });
  });

  it('keeps out of the way of a panel opened before it, as a second copy of one does', () => {
    const first = box(105, 70, 505, 370);

    const placed = roomiestPlace(SIZE, AREA, panels(first), { left: 110, top: 90 });

    const second = box(placed.left, placed.top, placed.left + 400, placed.top + 300);
    const overlaps = second.left < first.right && first.left < second.right && second.top < first.bottom;
    expect(overlaps && first.top < second.bottom).toBe(false);
  });
});
