import {
  DOCK_COLUMN_LEAST_PX,
  DOCK_SCREEN_LEAST_PX,
  DOCK_SLOT_LEAST_PX,
  DOCK_TABLE_LEAST_PX,
  dockColumnWidthOf,
  fitDockColumns,
  hasDockColumns,
  keptAcross,
  NO_DOCK_COLUMNS,
  splitDockColumn,
  tableRangeCentre,
  tableRangeOf,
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
      expect(fitDockColumns(NO_DOCK_COLUMNS, 1280)).toEqual({ left: 0, right: 0 });
      expect(hasDockColumns(fitDockColumns(NO_DOCK_COLUMNS, 1280))).toBe(false);
    });

    it('keeps the widths asked for while the table keeps its least width', () => {
      expect(fitDockColumns({ left: 300, right: 400 }, 1280)).toEqual({ left: 300, right: 400 });
      expect(fitDockColumns({ left: 0, right: 400 }, 1280)).toEqual({ left: 0, right: 400 });
    });

    it('draws a column asked for narrower than a column is drawn at the least width', () => {
      expect(fitDockColumns({ left: 120, right: 0 }, 1280)).toEqual({ left: DOCK_COLUMN_LEAST_PX, right: 0 });
    });

    it('shrinks the columns together on a narrow screen, keeping their shares, to leave the table its least', () => {
      const fitted = fitDockColumns({ left: 400, right: 600 }, 1000);

      expect(fitted.left + fitted.right).toBe(1000 - DOCK_TABLE_LEAST_PX);
      expect(fitted.left / fitted.right).toBeCloseTo(400 / 600, 2);
    });

    it('narrows no column below the least, the other giving up the rest', () => {
      const fitted = fitDockColumns({ left: 220, right: 900 }, 800);

      expect(fitted).toEqual({ left: DOCK_COLUMN_LEAST_PX, right: 800 - DOCK_TABLE_LEAST_PX - DOCK_COLUMN_LEAST_PX });
    });

    it('gives a lone column all the screen the table leaves', () => {
      expect(fitDockColumns({ left: 700, right: 0 }, 900)).toEqual({ left: 900 - DOCK_TABLE_LEAST_PX, right: 0 });
      expect(fitDockColumns({ left: 0, right: 700 }, 900)).toEqual({ left: 0, right: 900 - DOCK_TABLE_LEAST_PX });
    });

    it('draws no column on a screen narrower than docking is offered on', () => {
      expect(fitDockColumns({ left: 300, right: 300 }, DOCK_SCREEN_LEAST_PX - 1)).toEqual(NO_DOCK_COLUMNS);
      expect(hasDockColumns(fitDockColumns({ left: 200, right: 200 }, DOCK_SCREEN_LEAST_PX))).toBe(true);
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

  describe('keptAcross()', () => {
    const range = tableRangeOf({ width: 1280, height: 800 }, { left: 300, right: 200 });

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
      expect(tableRangeOf({ width: 1280, height: 800 }, { left: 300, right: 200 })).toEqual({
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
      expect(tableRangeCentre(tableRangeOf({ width: 1280, height: 800 }, { left: 300, right: 200 }))).toEqual({
        x: 690,
        y: 400,
      });
    });
  });
});
