import { DOCK_ISLAND_GAP_PX, NO_DOCK_COLUMNS, tableRangeOf } from '@axe/domain/ui/panel-dock';
import { heightClearOver, roomClearOf, ScreenBox } from '@axe/domain/ui/screen-box';

const SCREEN = { width: 1280, height: 800 };
const WHOLE = tableRangeOf(SCREEN, NO_DOCK_COLUMNS);

function box(left: number, top: number, right: number, bottom: number): ScreenBox {
  return { left, top, right, bottom };
}

describe('roomClearOf()', () => {
  it('is the whole range, a gap in from its edges, with nothing standing at them', () => {
    expect(roomClearOf(WHOLE, [], 8)).toEqual(box(8, 8, 1272, 792));
  });

  it('starts past a column standing down the left side, as the menu does', () => {
    expect(roomClearOf(WHOLE, [box(12, 70, 68, 610)], 8)).toEqual(box(76, 8, 1272, 792));
  });

  it('ends short of a column standing down the right side', () => {
    expect(roomClearOf(WHOLE, [box(1212, 12, 1268, 600)], 8)).toEqual(box(8, 8, 1204, 792));
  });

  it('starts under a bar along the top, and ends over one along the foot', () => {
    expect(roomClearOf(WHOLE, [box(230, 8, 1050, 52), box(190, 705, 1088, 787)], 8)).toEqual(box(8, 60, 1272, 697));
  });

  it('takes a button in a corner off the top or the foot, leaving the width whole', () => {
    expect(roomClearOf(WHOLE, [box(1228, 16, 1264, 52)], 8)).toEqual(box(8, 60, 1272, 792));
    expect(roomClearOf(WHOLE, [box(12, 752, 48, 788)], 8)).toEqual(box(8, 8, 1272, 744));
  });

  it('keeps clear of the furthest in of several at one edge', () => {
    const room = roomClearOf(WHOLE, [box(830, 16, 1216, 52), box(945, 50, 1240, 125), box(80, 20, 160, 44)], 8);

    expect(room).toEqual(box(8, 133, 1272, 792));
  });

  it('keeps to the table between the panels docked at its sides, a box over one of them taking nothing', () => {
    const range = tableRangeOf(SCREEN, { left: 300, right: 320, top: 0, bottom: 0 });
    const left = 300 + 2 * DOCK_ISLAND_GAP_PX;
    const right = 1280 - 320 - 2 * DOCK_ISLAND_GAP_PX;

    expect(roomClearOf(range, [box(12, 70, 68, 610)], 8)).toEqual(box(left + 8, 8, right - 8, 792));
    expect(roomClearOf(range, [box(290, 70, left + 30, 610)], 8)).toEqual(box(left + 38, 8, right - 8, 792));
  });
});

describe('heightClearOver()', () => {
  const corner = box(1000, 62, 1270, 161);
  const toolbar = box(230, 8, 1050, 52);
  const hotbar = box(190, 705, 1088, 787);

  it('leaves the height over a span whole beside a box standing in a far corner', () => {
    expect(heightClearOver(WHOLE, [corner], { left: 100, right: 500 }, 8)).toEqual({ top: 8, bottom: 792 });
  });

  it('keeps under and over the boxes standing over or under any part of the span', () => {
    expect(heightClearOver(WHOLE, [corner, toolbar, hotbar], { left: 100, right: 500 }, 8)).toEqual({
      top: 60,
      bottom: 697,
    });
    expect(heightClearOver(WHOLE, [corner, toolbar], { left: 1060, right: 1200 }, 8)).toEqual({
      top: 169,
      bottom: 792,
    });
  });

  it('counts a box that only touches the span’s edge as beside it', () => {
    expect(heightClearOver(WHOLE, [toolbar], { left: 1050, right: 1200 }, 8)).toEqual({ top: 8, bottom: 792 });
  });
});
