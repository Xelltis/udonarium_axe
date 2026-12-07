import {
  bandRoomFor,
  columnWidthAt,
  DOCK_BAND_LEAST_PX,
  DOCK_BAND_MOST,
  DOCK_COLUMN_LEAST_PX,
  DOCK_COLUMN_MOST,
  DOCK_EDGE_PX,
  DOCK_FOLDED_PX,
  DOCK_SCREEN_LEAST_PX,
  DOCK_SLOT_LEAST_PX,
  DOCK_TABLE_LEAST_HEIGHT_PX,
  DOCK_TABLE_LEAST_PX,
  DOCK_TOP_EDGE_PX,
  dockBandHeightOf,
  dockColumnHeights,
  dockColumnWidthOf,
  dockLandingAt,
  dockLeasts,
  dockOrderFor,
  dockSideAt,
  dockSlotBox,
  dockSlotHeights,
  draggedBandHeight,
  draggedColumnWidth,
  draggedUpperShare,
  fitDockColumns,
  hasDockColumns,
  isDockBand,
  isDockSide,
  isDockTool,
  keptAcross,
  keptDown,
  NO_DOCK_COLUMNS,
  pulledOff,
  pulledOffCorner,
  shareAt,
  splitDockColumn,
  tableRangeCentre,
  tableRangeOf,
  UNDOCK_PULL_PX,
  withColumnWidth,
  withShare,
} from '@axe/domain/ui/panel-dock';

describe('panel dock', () => {
  describe('dockColumnWidthOf()', () => {
    it('makes a column as wide as the panel docked in it was', () => {
      expect(dockColumnWidthOf(320, 1280)).toBe(320);
      expect(dockColumnWidthOf(320.4, 1280)).toBe(320);
    });

    it('makes it no narrower than a column is drawn and no wider than half the screen', () => {
      expect(dockColumnWidthOf(120, 1280)).toBe(DOCK_COLUMN_LEAST_PX);
      expect(dockColumnWidthOf(900, 1280)).toBe(640);
      expect(dockColumnWidthOf(Number.NaN, 1280)).toBe(DOCK_COLUMN_LEAST_PX);
    });
  });

  describe('fitDockColumns()', () => {
    it('draws no column where none is asked for', () => {
      expect(fitDockColumns(NO_DOCK_COLUMNS, 1280)).toEqual({ left: 0, right: 0, top: 0, bottom: 0 });
      expect(hasDockColumns(fitDockColumns(NO_DOCK_COLUMNS, 1280))).toBe(false);
    });

    it('keeps the widths asked for while the table keeps its least width', () => {
      expect(fitDockColumns({ left: 300, right: 400, top: 0, bottom: 0 }, 1280)).toEqual({
        left: 300,
        right: 400,
        top: 0,
        bottom: 0,
      });
      expect(fitDockColumns({ left: 0, right: 400, top: 0, bottom: 0 }, 1280)).toEqual({
        left: 0,
        right: 400,
        top: 0,
        bottom: 0,
      });
    });

    it('draws a column asked for narrower than a column is drawn at the least width', () => {
      expect(fitDockColumns({ left: 120, right: 0, top: 0, bottom: 0 }, 1280)).toEqual({
        left: DOCK_COLUMN_LEAST_PX,
        right: 0,
        top: 0,
        bottom: 0,
      });
    });

    it('shrinks the columns together on a narrow screen, keeping their shares, to leave the table its least', () => {
      const fitted = fitDockColumns({ left: 400, right: 600, top: 0, bottom: 0 }, 1000);

      expect(fitted.left + fitted.right).toBe(1000 - DOCK_TABLE_LEAST_PX);
      expect(fitted.left / fitted.right).toBeCloseTo(400 / 600, 2);
    });

    it('narrows no column below the least, the other giving up the rest', () => {
      const fitted = fitDockColumns({ left: 220, right: 900, top: 0, bottom: 0 }, 800);

      expect(fitted).toEqual({
        left: DOCK_COLUMN_LEAST_PX,
        right: 800 - DOCK_TABLE_LEAST_PX - DOCK_COLUMN_LEAST_PX,
        top: 0,
        bottom: 0,
      });
    });

    it('gives a lone column all the screen the table leaves', () => {
      expect(fitDockColumns({ left: 700, right: 0, top: 0, bottom: 0 }, 900)).toEqual({
        left: 900 - DOCK_TABLE_LEAST_PX,
        right: 0,
        top: 0,
        bottom: 0,
      });
      expect(fitDockColumns({ left: 0, right: 700, top: 0, bottom: 0 }, 900)).toEqual({
        left: 0,
        right: 900 - DOCK_TABLE_LEAST_PX,
        top: 0,
        bottom: 0,
      });
    });

    it('draws no column on a screen narrower than docking is offered on', () => {
      expect(fitDockColumns({ left: 300, right: 300, top: 0, bottom: 0 }, DOCK_SCREEN_LEAST_PX - 1)).toEqual(
        NO_DOCK_COLUMNS
      );
      expect(hasDockColumns(fitDockColumns({ left: 200, right: 200, top: 0, bottom: 0 }, DOCK_SCREEN_LEAST_PX))).toBe(
        true
      );
    });

    it('leaves room for two columns at their least and the table at its least on the narrowest screen', () => {
      expect(DOCK_COLUMN_LEAST_PX * 2 + DOCK_TABLE_LEAST_PX).toBeLessThanOrEqual(DOCK_SCREEN_LEAST_PX);
    });
  });

  describe('splitDockColumn()', () => {
    it('gives the upper panel its share of the column and the lower the rest', () => {
      expect(splitDockColumn(0.5, 800)).toEqual([400, 400]);
      expect(splitDockColumn(0.25, 800)).toEqual([200, 600]);
    });

    it('keeps the share as the column is made lower, until a half is at its least', () => {
      expect(splitDockColumn(0.25, 400)).toEqual([DOCK_SLOT_LEAST_PX, 280]);
      expect(splitDockColumn(0.9, 400)).toEqual([280, DOCK_SLOT_LEAST_PX]);
    });

    it('splits a column too low for two halves evenly', () => {
      expect(splitDockColumn(0.1, 200)).toEqual([100, 100]);
    });

    it('splits evenly for a share that is no number', () => {
      expect(splitDockColumn(Number.NaN, 600)).toEqual([300, 300]);
    });
  });

  describe('dockSideAt()', () => {
    it('docks at a side whose edge the pointer is let go of near, and nowhere else', () => {
      expect(dockSideAt(0, 1280)).toBe('left');
      expect(dockSideAt(DOCK_EDGE_PX, 1280)).toBe('left');
      expect(dockSideAt(DOCK_EDGE_PX + 1, 1280)).toBeNull();
      expect(dockSideAt(1280 - DOCK_EDGE_PX - 1, 1280)).toBeNull();
      expect(dockSideAt(1280 - DOCK_EDGE_PX, 1280)).toBe('right');
      expect(dockSideAt(1400, 1280)).toBe('right');
    });

    it('docks nowhere on a screen of no size, or for a pointer at no place', () => {
      expect(dockSideAt(0, 0)).toBeNull();
      expect(dockSideAt(Number.NaN, 1280)).toBeNull();
    });
  });

  describe('dockSlotBox()', () => {
    const screen = { width: 1280, height: 800 };
    const columns = { left: 300, right: 240, top: 0, bottom: 0 };

    it('draws a panel alone in its column down the whole height of it', () => {
      expect(dockSlotBox({ side: 'left', place: 0 }, [false], columns, screen)).toEqual({
        left: 0,
        top: 0,
        width: 300,
        height: 800,
      });
      expect(dockSlotBox({ side: 'right', place: 0 }, [false], columns, screen)).toEqual({
        left: 1040,
        top: 0,
        width: 240,
        height: 800,
      });
    });

    it('draws two panels sharing a column one above the other, by the share of the upper', () => {
      expect(dockSlotBox({ side: 'left', place: 0 }, [false, false], columns, screen, 0.25)).toEqual({
        left: 0,
        top: 0,
        width: 300,
        height: 200,
      });
      expect(dockSlotBox({ side: 'left', place: 1 }, [false, false], columns, screen, 0.25)).toEqual({
        left: 0,
        top: 200,
        width: 300,
        height: 600,
      });
    });

    it('draws a panel folded beside another as its bar, and the other down the rest of the column', () => {
      expect(dockSlotBox({ side: 'left', place: 1 }, [false, true], columns, screen, 0.25)).toEqual({
        left: 0,
        top: 800 - DOCK_FOLDED_PX,
        width: 300,
        height: DOCK_FOLDED_PX,
      });
      expect(dockSlotBox({ side: 'left', place: 0 }, [false, true], columns, screen, 0.25)?.height).toBe(
        800 - DOCK_FOLDED_PX
      );
    });

    it('draws nothing at a side no column is drawn at', () => {
      expect(dockSlotBox({ side: 'left', place: 0 }, [false], NO_DOCK_COLUMNS, screen)).toBeNull();
    });
  });

  describe('dockColumnHeights()', () => {
    it('shares a column between two unfolded panels by the share of the upper', () => {
      expect(dockColumnHeights(0.25, 800, false, false)).toEqual([200, 600]);
    });

    it('gives a folded panel its bar and the other the rest', () => {
      expect(dockColumnHeights(0.25, 800, true, false)).toEqual([DOCK_FOLDED_PX, 800 - DOCK_FOLDED_PX]);
      expect(dockColumnHeights(0.25, 800, false, true)).toEqual([800 - DOCK_FOLDED_PX, DOCK_FOLDED_PX]);
    });

    it('draws two folded panels as their two bars, one under the other', () => {
      expect(dockColumnHeights(0.5, 800, true, true)).toEqual([DOCK_FOLDED_PX, DOCK_FOLDED_PX]);
    });
  });

  describe('dockLandingAt()', () => {
    const screen = { width: 1280, height: 800 };

    it('lands nowhere away from an edge', () => {
      expect(dockLandingAt({ x: 640, y: 400 }, screen, 0, 0)).toBeNull();
    });

    it('lands in an empty column whole, wherever down it', () => {
      expect(dockLandingAt({ x: 4, y: 700 }, screen, 0, 0)).toEqual({ side: 'left', place: 0, join: false });
    });

    it('lands beside one panel in the half of the screen the pointer is in', () => {
      expect(dockLandingAt({ x: 1279, y: 399 }, screen, 1, 800)).toEqual({ side: 'right', place: 0, join: false });
      expect(dockLandingAt({ x: 1279, y: 400 }, screen, 1, 800)).toEqual({ side: 'right', place: 1, join: false });
    });

    it('lands beside a full column in the panel drawn under the pointer', () => {
      expect(dockLandingAt({ x: 4, y: 199 }, screen, DOCK_COLUMN_MOST, 200)).toEqual({
        side: 'left',
        place: 0,
        join: true,
      });
      expect(dockLandingAt({ x: 4, y: 200 }, screen, DOCK_COLUMN_MOST, 200)).toEqual({
        side: 'left',
        place: 1,
        join: true,
      });
    });
  });

  describe('dockOrderFor()', () => {
    it('gives the first panel of a column any order', () => {
      expect(dockOrderFor(1, [])).toBe(0);
    });

    it('stands a second panel above or under the one there, as asked', () => {
      expect(dockOrderFor(0, [3])).toBe(2);
      expect(dockOrderFor(1, [3])).toBe(4);
    });

    it('gives no order in a column that holds as many as it may', () => {
      expect(dockOrderFor(0, [0, 1])).toBeNull();
    });
  });

  describe('draggedUpperShare()', () => {
    it('gives the upper panel the column down to where the line is dragged', () => {
      expect(draggedUpperShare(200, 800)).toBe(0.25);
    });

    it('leaves neither half lower than a half is drawn', () => {
      expect(draggedUpperShare(10, 800)).toBe(DOCK_SLOT_LEAST_PX / 800);
      expect(draggedUpperShare(790, 800)).toBe((800 - DOCK_SLOT_LEAST_PX) / 800);
    });

    it('shares evenly on a screen too low for two halves, or for a point at no place', () => {
      expect(draggedUpperShare(50, DOCK_SLOT_LEAST_PX * 2 - 1)).toBe(0.5);
      expect(draggedUpperShare(Number.NaN, 800)).toBe(0.5);
    });
  });

  describe('shareAt() and withShare()', () => {
    it('read and change the share at one side, leaving the other', () => {
      expect(shareAt({ left: 0.25, right: 0.75 }, 'right')).toBe(0.75);
      expect(withShare({ left: 0.25, right: 0.75 }, 'left', 0.5)).toEqual({ left: 0.5, right: 0.75 });
    });
  });

  describe('isDockSide()', () => {
    it('knows the four edges and nothing else', () => {
      for (const side of ['left', 'right', 'top', 'bottom']) expect(isDockSide(side)).toBe(true);
      expect(isDockSide('middle')).toBe(false);
      expect(isDockSide(0)).toBe(false);
    });
  });

  describe('columnWidthAt() and withColumnWidth()', () => {
    it('read and change the column at one side, leaving the other', () => {
      expect(columnWidthAt({ left: 300, right: 240, top: 0, bottom: 0 }, 'right')).toBe(240);
      expect(withColumnWidth({ left: 300, right: 240, top: 0, bottom: 0 }, 'left', 420)).toEqual({
        left: 420,
        right: 240,
        top: 0,
        bottom: 0,
      });
    });
  });

  describe('draggedColumnWidth()', () => {
    it('makes a column as wide as its edge is dragged across the screen', () => {
      expect(draggedColumnWidth('left', 420, 1280, 0)).toBe(420);
      expect(draggedColumnWidth('right', 1000, 1280, 300)).toBe(280);
    });

    it('makes it no narrower than a column is drawn, and leaves the table its least beside the other column', () => {
      expect(draggedColumnWidth('left', 40, 1280, 0)).toBe(DOCK_COLUMN_LEAST_PX);
      expect(draggedColumnWidth('left', 1200, 1280, 300)).toBe(1280 - DOCK_TABLE_LEAST_PX - 300);
    });
  });

  describe('pulling a docked panel off', () => {
    it('pulls it off once its bar is drawn far enough from where it was taken hold of', () => {
      expect(pulledOff({ x: 100, y: 10 }, { x: 104, y: 14 })).toBe(false);
      expect(pulledOff({ x: 100, y: 10 }, { x: 100 + UNDOCK_PULL_PX, y: 10 })).toBe(true);
    });

    it('stands it under the pointer at the size it floated at, as far across its bar in proportion and as far down', () => {
      const docked = { left: 0, top: 0, width: 480, height: 800 };
      const before = { left: 400, top: 120, width: 360, height: 420 };

      expect(pulledOffCorner({ x: 240, y: 10 }, { x: 600, y: 300 }, docked, before)).toEqual({ left: 420, top: 290 });
      expect(pulledOffCorner({ x: 0, y: 10 }, { x: 50, y: 30 }, docked, before)).toEqual({ left: 50, top: 20 });
    });

    it('stands a panel that comes away turned with the point of its bar taken hold of under the pointer', () => {
      const docked = { left: 0, top: 0, width: 480, height: 800 };
      const before = { left: 400, top: 120, width: 360, height: 420 };
      const grip = { x: 120, y: 10 };
      const pointer = { x: 600, y: 300 };
      const held = { x: (grip.x / docked.width) * before.width, y: grip.y };

      for (const degrees of [0, 90, 180, 270]) {
        const corner = pulledOffCorner(grip, pointer, docked, before, degrees);
        const middle = { x: corner.left + before.width / 2, y: corner.top + before.height / 2 };
        const turn = (degrees * Math.PI) / 180;
        const from = { x: held.x - before.width / 2, y: held.y - before.height / 2 };
        const drawn = {
          x: middle.x + from.x * Math.cos(turn) - from.y * Math.sin(turn),
          y: middle.y + from.x * Math.sin(turn) + from.y * Math.cos(turn),
        };

        expect(Math.round(drawn.x)).toBe(pointer.x);
        expect(Math.round(drawn.y)).toBe(pointer.y);
      }
      expect(pulledOffCorner(grip, pointer, docked, before, 90)).toEqual({
        left: 600 - 200 - 180,
        top: 300 + 90 - 210,
      });
    });
  });

  describe('keptAcross()', () => {
    const range = tableRangeOf({ width: 1280, height: 800 }, { left: 300, right: 200, top: 0, bottom: 0 });

    it('leaves a box clear of the columns where it was put', () => {
      expect(keptAcross(500, 200, range, 8)).toBe(500);
      expect(keptAcross(300, 780, range, 8)).toBe(300);
    });

    it('moves a box reaching over a column in from its edge by the gap given', () => {
      expect(keptAcross(100, 200, range, 8)).toBe(308);
      expect(keptAcross(1000, 200, range, 8)).toBe(872);
      expect(keptAcross(1000, 200, range, 0)).toBe(880);
    });

    it('keeps a box wider than the table to the left column', () => {
      expect(keptAcross(1000, 900, range, 8)).toBe(308);
    });

    it('moves nothing with nothing docked but a box past the window', () => {
      const whole = tableRangeOf({ width: 1280, height: 800 }, NO_DOCK_COLUMNS);
      expect(keptAcross(1000, 200, whole, 0)).toBe(1000);
      expect(keptAcross(1200, 200, whole, 0)).toBe(1080);
    });
  });

  describe('tableRangeOf()', () => {
    it('is the whole screen with nothing docked', () => {
      expect(tableRangeOf({ width: 1280, height: 800 }, NO_DOCK_COLUMNS)).toEqual({
        left: 0,
        top: 0,
        right: 1280,
        bottom: 800,
        width: 1280,
        height: 800,
      });
    });

    it('is what the columns leave of the screen, the whole of its height', () => {
      expect(tableRangeOf({ width: 1280, height: 800 }, { left: 300, right: 200, top: 0, bottom: 0 })).toEqual({
        left: 300,
        top: 0,
        right: 1080,
        bottom: 800,
        width: 780,
        height: 800,
      });
    });

    it('has its middle where the middle of the window is with nothing docked', () => {
      expect(tableRangeCentre(tableRangeOf({ width: 1281, height: 801 }, NO_DOCK_COLUMNS))).toEqual({
        x: 1281 / 2,
        y: 801 / 2,
      });
      expect(
        tableRangeCentre(tableRangeOf({ width: 1280, height: 800 }, { left: 300, right: 200, top: 0, bottom: 0 }))
      ).toEqual({
        x: 690,
        y: 400,
      });
    });
  });

  describe('the bands at the top and the bottom', () => {
    const SCREEN = { width: 1280, height: 800 };
    const columns = { left: 300, right: 200, top: 160, bottom: 180 };

    it('docks at the top only right against it, at the bottom as near as at the sides, and at a side in a corner', () => {
      expect(dockSideAt(640, 1280, DOCK_TOP_EDGE_PX, 800)).toBe('top');
      expect(dockSideAt(640, 1280, DOCK_TOP_EDGE_PX + 1, 800)).toBeNull();
      expect(dockSideAt(640, 1280, 14, 800)).toBeNull();
      expect(dockSideAt(640, 1280, 800 - DOCK_EDGE_PX, 800)).toBe('bottom');
      expect(dockSideAt(640, 1280, 800 - DOCK_EDGE_PX - 1, 800)).toBeNull();
      expect(dockSideAt(4, 1280, 2, 800)).toBe('left');
      expect(dockSideAt(1278, 1280, 798, 800)).toBe('right');
      expect(dockSideAt(640, 1280)).toBeNull();
      expect(isDockBand('top')).toBe(true);
      expect(isDockBand('left')).toBe(false);
    });

    it('draws a band between the columns, the columns keeping the corners', () => {
      expect(dockSlotBox({ side: 'top', place: 0 }, [false], columns, SCREEN)).toEqual({
        left: 300,
        top: 0,
        width: 780,
        height: 160,
      });
      expect(dockSlotBox({ side: 'bottom', place: 0 }, [false], columns, SCREEN)).toEqual({
        left: 300,
        top: 620,
        width: 780,
        height: 180,
      });
      expect(dockSlotBox({ side: 'left', place: 0 }, [false], columns, SCREEN)).toEqual({
        left: 0,
        top: 0,
        width: 300,
        height: 800,
      });
    });

    it('leaves the table what lies between the columns and the bands', () => {
      expect(tableRangeOf(SCREEN, columns)).toEqual({
        left: 300,
        top: 160,
        right: 1080,
        bottom: 620,
        width: 780,
        height: 460,
      });
    });

    it('holds one panel, which a second joins as a tab', () => {
      expect(DOCK_BAND_MOST).toBe(1);
      expect(dockLandingAt({ x: 640, y: 2 }, SCREEN, 0, 0)).toEqual({ side: 'top', place: 0, join: false });
      expect(dockLandingAt({ x: 640, y: 2 }, SCREEN, 1, 160)).toEqual({ side: 'top', place: 0, join: true });
      expect(dockLandingAt({ x: 640, y: 798 }, SCREEN, 1, 160)).toEqual({ side: 'bottom', place: 0, join: true });
      expect(dockOrderFor(0, [0], DOCK_BAND_MOST)).toBeNull();
      expect(dockOrderFor(0, [], DOCK_BAND_MOST)).toBe(0);
    });

    it('opens a band as high as the panel was, no lower than a band is drawn and no higher than half the screen', () => {
      expect(dockBandHeightOf(300, 800)).toBe(300);
      expect(dockBandHeightOf(40, 800)).toBe(DOCK_BAND_LEAST_PX);
      expect(dockBandHeightOf(700, 800)).toBe(400);
    });

    it('keeps each band at its height while the table keeps its least height between them', () => {
      const asked = { ...NO_DOCK_COLUMNS, top: 200, bottom: 250 };

      expect(fitDockColumns(asked, 1280, 800)).toEqual({ left: 0, right: 0, top: 200, bottom: 250 });
    });

    it('shrinks the bands together on a low screen, keeping their shares, but none lower than a band is drawn', () => {
      const fitted = fitDockColumns({ ...NO_DOCK_COLUMNS, top: 300, bottom: 300 }, 1280, 600);

      expect(fitted.top).toBe(180);
      expect(fitted.bottom).toBe(180);
      expect(600 - fitted.top - fitted.bottom).toBe(DOCK_TABLE_LEAST_HEIGHT_PX);
      const low = fitDockColumns({ ...NO_DOCK_COLUMNS, top: 300, bottom: 300 }, 1280, 400);
      expect([low.top, low.bottom]).toEqual([DOCK_BAND_LEAST_PX, DOCK_BAND_LEAST_PX]);
    });

    it('draws a band folded to its bar as high as the bar, leaving the table the rest', () => {
      const fitted = fitDockColumns({ ...NO_DOCK_COLUMNS, top: 300, bottom: 200 }, 1280, 800, {
        top: true,
        bottom: false,
      });

      expect([fitted.top, fitted.bottom]).toEqual([DOCK_FOLDED_PX, 200]);
      expect(fitDockColumns({ ...NO_DOCK_COLUMNS, top: 0 }, 1280, 800, { top: true, bottom: false }).top).toBe(0);
    });

    it('draws no band on a screen too narrow to dock on', () => {
      expect(fitDockColumns({ ...NO_DOCK_COLUMNS, top: 200 }, DOCK_SCREEN_LEAST_PX - 1, 800)).toEqual(NO_DOCK_COLUMNS);
    });

    it('makes a band as high as its edge is dragged, leaving the table its least height', () => {
      expect(draggedBandHeight('top', 250, 800, 0)).toBe(250);
      expect(draggedBandHeight('bottom', 600, 800, 0)).toBe(200);
      expect(draggedBandHeight('top', 20, 800, 0)).toBe(DOCK_BAND_LEAST_PX);
      expect(draggedBandHeight('top', 780, 800, 200)).toBe(800 - DOCK_TABLE_LEAST_HEIGHT_PX - 200);
    });

    it('opens a band only where it and the table both fit', () => {
      expect(bandRoomFor(800, 0)).toBe(true);
      expect(bandRoomFor(800, 800 - DOCK_TABLE_LEAST_HEIGHT_PX - DOCK_BAND_LEAST_PX)).toBe(true);
      expect(bandRoomFor(800, 800 - DOCK_TABLE_LEAST_HEIGHT_PX - DOCK_BAND_LEAST_PX + 1)).toBe(false);
    });

    it('keeps a box off the bands, as far in as the gap', () => {
      const range = tableRangeOf(SCREEN, columns);

      expect(keptDown(10, 40, range, 8)).toBe(168);
      expect(keptDown(600, 40, range, 8)).toBe(572);
      expect(keptDown(300, 40, range, 8)).toBe(300);
    });

    it('reads the width kept for a band as its height, and writes it so', () => {
      expect(columnWidthAt(columns, 'bottom')).toBe(180);
      expect(withColumnWidth(columns, 'top', 220)).toEqual({ ...columns, top: 220 });
    });
  });
  describe('tools docked beside panels', () => {
    const screen = { width: 1280, height: 800 };

    it('tells a tool, given as its height, from a panel, given as whether it is folded', () => {
      expect(isDockTool(48)).toBe(true);
      expect(isDockTool(0)).toBe(true);
      expect(isDockTool(false)).toBe(false);
      expect(isDockTool(true)).toBe(false);
    });

    it('draws a tool alone in a column as high as it is laid out, at the top of the column', () => {
      const columns = { left: 64, right: 0, top: 0, bottom: 0 };

      expect(dockSlotBox({ side: 'left', place: 0 }, [300], columns, screen)).toEqual({
        left: 0,
        top: 0,
        width: 64,
        height: 300,
      });
      expect(dockSlotBox({ side: 'left', place: 0 }, [1200], columns, screen)?.height).toBe(800);
    });

    it('draws a tool beside a panel as high as it is laid out, and the panel down the rest', () => {
      expect(dockSlotHeights([120, false], 0.5, 800)).toEqual([120, 680]);
      expect(dockSlotHeights([false, 120], 0.5, 800)).toEqual([680, 120]);
      expect(dockSlotHeights([120, true], 0.5, 800)).toEqual([120, DOCK_FOLDED_PX]);
      expect(dockSlotHeights([true, 120], 0.5, 800)).toEqual([DOCK_FOLDED_PX, 120]);
    });

    it('draws two tools in a column each as high as it is laid out, one under the other', () => {
      expect(dockSlotHeights([120, 200], 0.5, 800)).toEqual([120, 200]);
      expect(dockSlotHeights([700, 200], 0.5, 800)).toEqual([700, 100]);
    });

    it('shares a column between two panels as before', () => {
      expect(dockSlotHeights([false, false], 0.25, 800)).toEqual(dockColumnHeights(0.25, 800, false, false));
    });

    it('keeps an edge of tools alone at its size, and one with a panel at least as wide as a panel', () => {
      const asked = { left: 64, right: 64, top: 40, bottom: 40 };
      const leasts = dockLeasts(asked, (side) => side === 'right' || side === 'bottom');

      expect(leasts).toEqual({ left: 64, right: DOCK_COLUMN_LEAST_PX, top: 40, bottom: DOCK_BAND_LEAST_PX });
      expect(fitDockColumns(asked, 1280, 800, undefined, leasts)).toEqual({
        left: 64,
        right: DOCK_COLUMN_LEAST_PX,
        top: 40,
        bottom: DOCK_BAND_LEAST_PX,
      });
    });

    it('draws a band of a tool as high as the tool, across between the columns', () => {
      const columns = { left: 200, right: 0, top: 44, bottom: 0 };

      expect(dockSlotBox({ side: 'top', place: 0 }, [44], columns, screen)).toEqual({
        left: 200,
        top: 0,
        width: 1080,
        height: 44,
      });
    });

    it('opens a band for a tool wherever the tool and the table both fit', () => {
      expect(bandRoomFor(340, 0)).toBe(false);
      expect(bandRoomFor(340, 0, 44)).toBe(true);
      expect(bandRoomFor(340, 80, 44)).toBe(false);
    });
  });
});
