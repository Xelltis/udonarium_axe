import {
  dockedFence,
  fenceBelowToolbars,
  fenceShift,
  fullScreenBox,
  grownCorner,
  leastSizeCorrection,
  sizeWithinRoom,
  viewportShift,
} from '@axe/ui/components/ui-panel/panel-geometry';

describe('fullScreenBox()', () => {
  it('fills the window from its corner', () => {
    expect(fullScreenBox({ width: 1200, height: 800 }, false)).toEqual({ left: 0, top: 0, width: 1200, height: 800 });
  });

  it('turns the window a quarter and centres it for a sideways panel', () => {
    expect(fullScreenBox({ width: 1200, height: 800 }, true)).toEqual({
      left: 200,
      top: -200,
      width: 800,
      height: 1200,
    });
  });
});

describe('grownCorner()', () => {
  const view = { width: 1280, height: 800 };

  it('grows a panel standing toward the right edge leftward, keeping its right edge', () => {
    expect(grownCorner({ left: 704, top: 62, width: 420, height: 600 }, { width: 760, height: 600 }, view)).toEqual({
      left: 364,
      top: 62,
    });
  });

  it('grows a panel standing toward the left edge rightward, keeping its left edge', () => {
    expect(grownCorner({ left: 80, top: 62, width: 420, height: 600 }, { width: 760, height: 600 }, view)).toEqual({
      left: 80,
      top: 62,
    });
  });

  it('grows a panel standing toward the foot upward, keeping its foot', () => {
    expect(grownCorner({ left: 80, top: 500, width: 420, height: 200 }, { width: 420, height: 400 }, view)).toEqual({
      left: 80,
      top: 300,
    });
  });

  it('leaves the corner where it is on a side that does not grow', () => {
    expect(grownCorner({ left: 900, top: 500, width: 420, height: 200 }, { width: 300, height: 150 }, view)).toEqual({
      left: 900,
      top: 500,
    });
  });
});

describe('viewportShift()', () => {
  const view = { width: 1000, height: 600 };

  function rect(left: number, top: number, width: number, height: number) {
    return { left, top, width, height, right: left + width, bottom: top + height };
  }

  it('leaves a panel inside the window where it is', () => {
    expect(viewportShift(rect(100, 100, 300, 200), view)).toEqual({ x: 0, y: 0 });
  });

  it('brings a panel over the near edges back to them', () => {
    expect(viewportShift(rect(-40, -15, 300, 200), view)).toEqual({ x: 40, y: 15 });
  });

  it('brings a panel over the far edges back to them', () => {
    expect(viewportShift(rect(800, 500, 300, 200), view)).toEqual({ x: -100, y: -100 });
  });

  it('centres a panel larger than the window', () => {
    expect(viewportShift(rect(100, 50, 1400, 900), view)).toEqual({ x: -300, y: -200 });
  });
});

describe('fenceShift()', () => {
  function rect(left: number, top: number, width: number, height: number) {
    return { left, top, width, height, right: left + width, bottom: top + height };
  }

  const table = { left: 176, top: 62, right: 1124, bottom: 892 };
  const docked = dockedFence(table, { left: 160, top: 46, right: 300, bottom: 82 });

  it('leaves a panel within the fence where it is', () => {
    expect(fenceShift(rect(300, 100, 400, 300), docked)).toEqual({ x: 0, y: 0 });
  });

  it('brings a panel over the docked edges near the corner of the window back within them', () => {
    expect(fenceShift(rect(80, 10, 420, 300), docked)).toEqual({ x: 96, y: 52 });
  });

  it('brings a panel over the far docked edges back to them', () => {
    expect(fenceShift(rect(900, 700, 400, 300), docked)).toEqual({ x: -176, y: -108 });
  });

  it('brings the left and the top of a panel larger than the room between the docked edges to theirs, its bar within them', () => {
    expect(fenceShift(rect(300, 200, 1000, 900), docked)).toEqual({ x: -124, y: -138 });
  });

  it('leaves a panel hanging past the edge of the window where nothing is docked', () => {
    const leftOnly = dockedFence(table, { left: 160, top: 0, right: 0, bottom: 0 });

    expect(fenceShift(rect(1000, 700, 400, 300), leftOnly)).toEqual({ x: 0, y: 0 });
    expect(fenceShift(rect(100, -20, 400, 300), leftOnly)).toEqual({ x: 76, y: 0 });
  });
});

describe('fenceBelowToolbars()', () => {
  function rect(left: number, top: number, width: number, height: number) {
    return { left, top, width, height, right: left + width, bottom: top + height };
  }

  const table = { left: 0, top: 376, right: 1280, bottom: 720 };
  const topBand = dockedFence(table, { left: 0, top: 360, right: 0, bottom: 0 });
  const GAP = 8;

  it('leaves the fence as it is where no toolbar comes over the bar', () => {
    expect(
      fenceBelowToolbars(rect(650, 400, 630, 300), topBand, [{ left: 0, top: 600, width: 400, height: 46 }], GAP)
    ).toEqual(topBand);
  });

  it('brings the top down below a toolbar over the bar where the panel stands', () => {
    const open = dockedFence(table, { left: 0, top: 0, right: 0, bottom: 0 });

    expect(
      fenceBelowToolbars(rect(400, 100, 360, 420), open, [{ left: 300, top: 80, width: 600, height: 46 }], GAP).top
    ).toBe(80 + 46 + GAP);
  });

  it('brings the top down below a toolbar over the bar where the docked edges draw the panel in, not where it stood', () => {
    const bar = { left: 230, top: 380, width: 820, height: 46 };

    expect(fenceBelowToolbars(rect(650, 112, 630, 500), topBand, [bar], GAP).top).toBe(380 + 46 + GAP);
  });

  it('brings it down below each toolbar it comes over in turn', () => {
    const first = { left: 230, top: 380, width: 820, height: 46 };
    const second = { left: 600, top: 430, width: 300, height: 100 };

    expect(fenceBelowToolbars(rect(650, 112, 630, 500), topBand, [second, first], GAP).top).toBe(430 + 100 + GAP);
  });
});

describe('sizeWithinRoom()', () => {
  const least = { width: 200, height: 120 };
  const room = { width: 600, height: 500 };

  it('draws a panel that fits the room at the size it was left', () => {
    expect(sizeWithinRoom({ width: 400, height: 300 }, least, room, false)).toEqual({ width: 400, height: 300 });
  });

  it('draws a panel wider or taller than the room as wide and as tall as the room', () => {
    expect(sizeWithinRoom({ width: 720, height: 300 }, least, room, false)).toEqual({ width: 600, height: 300 });
    expect(sizeWithinRoom({ width: 400, height: 800 }, least, room, false)).toEqual({ width: 400, height: 500 });
  });

  it('draws a panel no smaller than its least, however little room there is', () => {
    expect(sizeWithinRoom({ width: 720, height: 800 }, least, { width: 150, height: 90 }, false)).toEqual(least);
  });

  it('holds a panel turned a quarter to the room turned with it', () => {
    expect(sizeWithinRoom({ width: 720, height: 300 }, least, room, true)).toEqual({ width: 500, height: 300 });
  });

  it('draws a panel as large as it was left in a room with no edge', () => {
    const open = { width: Infinity, height: Infinity };

    expect(sizeWithinRoom({ width: 720, height: 800 }, least, open, false)).toEqual({ width: 720, height: 800 });
  });
});

describe('leastSizeCorrection()', () => {
  const view = { width: 1000, height: 600 };
  const least = { width: 448, height: 252 };

  it('says nothing of a panel already large enough and inside the window', () => {
    expect(leastSizeCorrection({ left: 100, top: 100, width: 640, height: 360 }, least, view)).toEqual({});
  });

  it('grows a side that is shorter than the least', () => {
    expect(leastSizeCorrection({ left: 100, top: 100, width: 300, height: 360 }, least, view)).toEqual({
      width: 448,
    });
    expect(leastSizeCorrection({ left: 100, top: 100, width: 640, height: 100 }, least, view)).toEqual({
      height: 252,
    });
  });

  it('pulls a panel back from the edge the least size would push it over', () => {
    expect(leastSizeCorrection({ left: 700, top: 500, width: 640, height: 360 }, least, view)).toEqual({
      left: 552,
      top: 348,
    });
  });

  it('stops at the corner of the window rather than going past it', () => {
    const narrow = { width: 400, height: 200 };
    expect(leastSizeCorrection({ left: 10, top: 10, width: 640, height: 360 }, least, narrow)).toEqual({
      left: 0,
      top: 0,
    });
  });

  it('leaves a side it could not read alone', () => {
    expect(leastSizeCorrection({ left: 100, top: 100, width: NaN, height: NaN }, least, view)).toEqual({});
  });
});
