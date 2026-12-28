import {
  alongEdge,
  bandRoomFor,
  columnWidthAt,
  DOCK_BAND_LEAST_PX,
  DOCK_COLUMN_LEAST_PX,
  DOCK_EDGE_PX,
  DOCK_FOLDED_BAND_PX,
  DOCK_FOLDED_PX,
  DOCK_ISLAND_GAP_PX,
  DOCK_MARK_INSET_PX,
  DOCK_MARK_LENGTH_PX,
  DOCK_MARK_THICK_PX,
  DOCK_SCREEN_LEAST_PX,
  DOCK_SIDES,
  DOCK_SLOT_LEAST_PX,
  DOCK_STOWED_PX,
  DOCK_TABLE_LEAST_HEIGHT_PX,
  DOCK_TABLE_LEAST_PX,
  DOCK_TOOL_HEAD_BAND_PX,
  DOCK_TOOL_HEAD_PX,
  DOCK_TOP_EDGE_PX,
  dockBandHeightOf,
  dockColumnWidthOf,
  dockCutAt,
  dockCutOf,
  dockEdgeBox,
  dockFits,
  dockInsetsOf,
  dockLandingAt,
  dockLeasts,
  dockMarkAt,
  dockMarkBox,
  dockOrderAt,
  dockScrolledBoxes,
  dockScrollMost,
  dockSharesOf,
  dockSideAt,
  dockSlotBoxes,
  dockSlotLengths,
  dockSlotsFolded,
  dockSplitLines,
  dockToolLane,
  dockToolsToFold,
  dockToolsToUnfold,
  draggedBandHeight,
  draggedColumnWidth,
  draggedShares,
  EVEN_DOCK_SHARES,
  fitDockColumns,
  hasDockColumns,
  isDockBand,
  isDockSide,
  isDockTool,
  keptAcross,
  keptDown,
  NO_DOCK_COLUMNS,
  NO_FOLDED_BANDS,
  PANEL_DOCK_LEASTS,
  pulledOff,
  pulledOffCorner,
  readDockShares,
  sharesAt,
  spreadDockTools,
  tableInsetsOf,
  tableRangeCentre,
  tableRangeOf,
  tableStripBox,
  tableStripHeightOf,
  UNDOCK_PULL_PX,
  withColumnWidth,
  withShares,
} from '@axe/domain/ui/panel-dock';

/** How far each edge's island stands in from the edge of the screen, from the next island and from the table. */
const GAP = DOCK_ISLAND_GAP_PX;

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

      expect(fitted.left + fitted.right).toBe(1000 - DOCK_TABLE_LEAST_PX - 4 * GAP);
      expect(fitted.left / fitted.right).toBeCloseTo(400 / 600, 2);
    });

    it('narrows no column below the least, the other giving up the rest', () => {
      const fitted = fitDockColumns({ left: 220, right: 900, top: 0, bottom: 0 }, 800);

      expect(fitted).toEqual({
        left: DOCK_COLUMN_LEAST_PX,
        right: 800 - DOCK_TABLE_LEAST_PX - 4 * GAP - DOCK_COLUMN_LEAST_PX,
        top: 0,
        bottom: 0,
      });
    });

    it('gives a lone column all the screen the table and the gaps round its island leave', () => {
      expect(fitDockColumns({ left: 700, right: 0, top: 0, bottom: 0 }, 900)).toEqual({
        left: 900 - DOCK_TABLE_LEAST_PX - 2 * GAP,
        right: 0,
        top: 0,
        bottom: 0,
      });
      expect(fitDockColumns({ left: 0, right: 700, top: 0, bottom: 0 }, 900)).toEqual({
        left: 0,
        right: 900 - DOCK_TABLE_LEAST_PX - 2 * GAP,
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

    it('leaves room for two columns at their least, the gaps round them and the table at its least on the narrowest screen', () => {
      expect(DOCK_COLUMN_LEAST_PX * 2 + 4 * GAP + DOCK_TABLE_LEAST_PX).toBeLessThanOrEqual(DOCK_SCREEN_LEAST_PX);
    });

    it('draws a column or a band put away as its strip, whatever it asks for, and leaves the rest as it was', () => {
      const asked = { left: 360, right: 300, top: 200, bottom: 0 };

      expect(fitDockColumns(asked, 1280, 800, NO_FOLDED_BANDS, PANEL_DOCK_LEASTS, ['left', 'top'])).toEqual({
        left: DOCK_STOWED_PX,
        right: 300,
        top: DOCK_STOWED_PX,
        bottom: 0,
      });
    });

    it('draws no strip where nothing is docked at an edge put away', () => {
      expect(
        fitDockColumns({ left: 0, right: 300, top: 0, bottom: 0 }, 1280, 800, NO_FOLDED_BANDS, PANEL_DOCK_LEASTS, [
          'left',
          'top',
        ])
      ).toEqual({ left: 0, right: 300, top: 0, bottom: 0 });
    });

    it('draws a band put away as its strip rather than as high as the bars it holds folded', () => {
      const asked = { left: 0, right: 0, top: 200, bottom: 200 };

      expect(fitDockColumns(asked, 1280, 800, { top: 40, bottom: 40 }, PANEL_DOCK_LEASTS, ['top'])).toEqual({
        left: 0,
        right: 0,
        top: DOCK_STOWED_PX,
        bottom: 40,
      });
    });

    it('keeps a column put away at its strip on a screen too narrow for the columns asked for', () => {
      const fitted = fitDockColumns(
        { left: 400, right: 900, top: 0, bottom: 0 },
        900,
        800,
        NO_FOLDED_BANDS,
        PANEL_DOCK_LEASTS,
        ['left']
      );

      expect(fitted.left).toBe(DOCK_STOWED_PX);
      expect(fitted.right).toBe(900 - DOCK_TABLE_LEAST_PX - 4 * GAP - DOCK_STOWED_PX);
    });
  });

  describe('dockEdgeBox()', () => {
    const screen = { width: 1280, height: 800 };
    const columns = { left: DOCK_STOWED_PX, right: 300, top: 120, bottom: DOCK_STOWED_PX };

    it('draws a column as an island in from its edge, from the top of the screen down to the band at the foot', () => {
      const height = 800 - GAP - (DOCK_STOWED_PX + 2 * GAP);

      expect(dockEdgeBox('left', columns, screen)).toEqual({ left: GAP, top: GAP, width: DOCK_STOWED_PX, height });
      expect(dockEdgeBox('right', columns, screen)).toEqual({ left: 1280 - GAP - 300, top: GAP, width: 300, height });
    });

    it('draws the band at the top between the columns and the one at the foot across the screen', () => {
      const left = DOCK_STOWED_PX + 2 * GAP;

      expect(dockEdgeBox('top', columns, screen)).toEqual({
        left,
        top: GAP,
        width: 1280 - left - (300 + 2 * GAP),
        height: 120,
      });
      expect(dockEdgeBox('bottom', columns, screen)).toEqual({
        left: GAP,
        top: 800 - GAP - DOCK_STOWED_PX,
        width: 1280 - 2 * GAP,
        height: DOCK_STOWED_PX,
      });
    });

    it('draws the band at the top from a gap in from the edge of the screen where no column stands', () => {
      const band = { left: 0, right: 0, top: 120, bottom: 0 };

      expect(dockEdgeBox('top', band, screen)).toEqual({ left: GAP, top: GAP, width: 1280 - 2 * GAP, height: 120 });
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

  describe('the marks at the edges', () => {
    const screen = { width: 1280, height: 800 };

    it('stands each mark in the middle along its edge, a little in from it, lying along it', () => {
      expect(dockMarkBox('left', screen)).toEqual({
        left: DOCK_MARK_INSET_PX,
        top: (800 - DOCK_MARK_LENGTH_PX) / 2,
        width: DOCK_MARK_THICK_PX,
        height: DOCK_MARK_LENGTH_PX,
      });
      expect(dockMarkBox('right', screen)).toEqual({
        left: 1280 - DOCK_MARK_INSET_PX - DOCK_MARK_THICK_PX,
        top: (800 - DOCK_MARK_LENGTH_PX) / 2,
        width: DOCK_MARK_THICK_PX,
        height: DOCK_MARK_LENGTH_PX,
      });
      expect(dockMarkBox('top', screen)).toEqual({
        left: (1280 - DOCK_MARK_LENGTH_PX) / 2,
        top: DOCK_MARK_INSET_PX,
        width: DOCK_MARK_LENGTH_PX,
        height: DOCK_MARK_THICK_PX,
      });
      expect(dockMarkBox('bottom', screen)).toEqual({
        left: (1280 - DOCK_MARK_LENGTH_PX) / 2,
        top: 800 - DOCK_MARK_INSET_PX - DOCK_MARK_THICK_PX,
        width: DOCK_MARK_LENGTH_PX,
        height: DOCK_MARK_THICK_PX,
      });
    });

    it('finds the mark a point is over among those shown, and none where it is over none of them', () => {
      const top = dockMarkBox('top', screen);

      expect(dockMarkAt(top.left + 1, top.top + top.height - 1, DOCK_SIDES, screen)).toBe('top');
      expect(dockMarkAt(top.left - 1, top.top + 1, DOCK_SIDES, screen)).toBeNull();
      expect(dockMarkAt(top.left + 1, top.top + 1, ['left', 'right', 'bottom'], screen)).toBeNull();
      expect(dockMarkAt(640, 400, DOCK_SIDES, screen)).toBeNull();
    });
  });

  describe('spreadDockTools()', () => {
    it('gives what a band has to spare to the tools that spread, up to the most each makes use of', () => {
      expect(spreadDockTools('bottom', [660, 300], [2212, null], 1424)).toEqual([1124, 300]);
      expect(spreadDockTools('bottom', [660], [900], 1424)).toEqual([900]);
      expect(spreadDockTools('top', [200, true, 100], [500, null, 400], 1000)).toEqual([
        500,
        true,
        1000 - 500 - DOCK_FOLDED_BAND_PX,
      ]);
    });

    it('leaves each as wide as it is of itself in a band already full, and in a column', () => {
      expect(spreadDockTools('bottom', [660, 900], [2212, null], 1424)).toEqual([660, 900]);
      expect(spreadDockTools('left', [120, false], [900, null], 800)).toEqual([120, false]);
    });
  });

  describe('dockSlotLengths()', () => {
    it('shares a column between its unfolded panels by their shares, evenly where none are kept', () => {
      expect(dockSlotLengths('left', [false], 800)).toEqual([800]);
      expect(dockSlotLengths('left', [false, false, false, false], 800)).toEqual([200, 200, 200, 200]);
      expect(dockSlotLengths('left', [false, false, false], 800, [0.25, 0.25, 0.5])).toEqual([200, 200, 400]);
    });

    it('gives each tool its own length and each folded panel its bar, in their order, and the unfolded the rest', () => {
      expect(dockSlotLengths('left', [120, false, true, 80, false], 800)).toEqual([
        120,
        (800 - 120 - 80 - DOCK_FOLDED_PX) / 2,
        DOCK_FOLDED_PX,
        80,
        (800 - 120 - 80 - DOCK_FOLDED_PX) / 2,
      ]);
    });

    it('gives a folded panel in a band the width of a card, and the unfolded panels the whole band beside it', () => {
      expect(dockSlotLengths('top', [true, false], 1000)).toEqual([DOCK_FOLDED_BAND_PX, 1000]);
    });

    it('leaves the rest of an edge holding no unfolded panel empty, and runs on past its end for what has no room', () => {
      expect(dockSlotLengths('left', [300, true], 800)).toEqual([300, DOCK_FOLDED_PX]);
      expect(dockSlotLengths('left', [700, 200], 800)).toEqual([700, 200]);
    });

    it('gives each unfolded panel its least beside tools that leave it less, running on past the end of the edge', () => {
      expect(dockSlotLengths('left', [700, 200, false], 800)).toEqual([700, 200, DOCK_SLOT_LEAST_PX]);
      expect(dockSlotLengths('left', [700, false, false], 800)).toEqual([700, DOCK_SLOT_LEAST_PX, DOCK_SLOT_LEAST_PX]);
    });

    it('gives the unfolded panels of a band the whole of it, whatever stands in its row of tools', () => {
      expect(dockSlotLengths('top', [900, false], 1000)).toEqual([900, 1000]);
      expect(dockSlotLengths('bottom', [600, 700, true, false, false], 1000)).toEqual([
        600,
        700,
        DOCK_FOLDED_BAND_PX,
        500,
        500,
      ]);
    });

    it('gives an unfolded panel its share would leave shorter than its least its least, the others sharing the rest', () => {
      expect(dockSlotLengths('left', [false, false, false], 600, [0.1, 0.3, 0.6])).toEqual([
        DOCK_SLOT_LEAST_PX,
        160,
        320,
      ]);
      expect(dockSlotLengths('left', [false, false, false], 400, [0.1, 0.3, 0.6])).toEqual([
        DOCK_SLOT_LEAST_PX,
        DOCK_SLOT_LEAST_PX,
        160,
      ]);
      expect(dockSlotLengths('left', [false, false], 200, [0.1, 0.9])).toEqual([100, 100]);
    });

    it('shares evenly where the shares are not one for each unfolded panel', () => {
      expect(dockSlotLengths('left', [false, false], 800, [0.25, 0.25, 0.5])).toEqual([400, 400]);
      expect(dockSlotLengths('left', [false, false], 800, [Number.NaN, 1])).toEqual([400, 400]);
    });

    it('adds the lengths up to the edge, however they round', () => {
      const lengths = dockSlotLengths('left', [false, false, false], 800);

      expect(lengths.reduce((sum, length) => sum + length, 0)).toBe(800);
    });
  });

  describe('dockSlotBoxes()', () => {
    const screen = { width: 1280, height: 800 };
    const columns = { left: 300, right: 240, top: 0, bottom: 0 };

    it('draws a panel alone in its column down the whole height of its island', () => {
      expect(dockSlotBoxes('left', [false], columns, screen)).toEqual([
        { left: GAP, top: GAP, width: 300, height: 800 - 2 * GAP },
      ]);
      expect(dockSlotBoxes('right', [false], columns, screen)).toEqual([
        { left: 1280 - GAP - 240, top: GAP, width: 240, height: 800 - 2 * GAP },
      ]);
    });

    it('draws what a column holds one under another, as wide as the column', () => {
      const shared = 800 - 2 * GAP - 120;

      expect(dockSlotBoxes('left', [120, false, false], columns, screen, [0.25, 0.75])).toEqual([
        { left: GAP, top: GAP, width: 300, height: 120 },
        { left: GAP, top: GAP + 120, width: 300, height: shared / 4 },
        { left: GAP, top: GAP + 120 + shared / 4, width: 300, height: (shared * 3) / 4 },
      ]);
    });

    it('draws nothing at a side no column is drawn at', () => {
      expect(dockSlotBoxes('left', [false], NO_DOCK_COLUMNS, screen)).toEqual([]);
    });
  });

  describe('scrolling an edge that runs on past its end', () => {
    const screen = { width: 1280, height: 800 };
    const columns = { left: 300, right: 0, top: 0, bottom: 0 };
    const island = dockEdgeBox('left', columns, screen);

    it('scrolls a column as far as the last box runs past the foot of its island, and none where all fit', () => {
      const boxes = dockSlotBoxes('left', [400, 500], columns, screen);

      expect(dockScrollMost('left', boxes, island)).toBe(400 + 500 - island.height);
      expect(dockScrollMost('left', dockSlotBoxes('left', [400, 300], columns, screen), island)).toBe(0);
      expect(dockScrollMost('left', [], island)).toBe(0);
    });

    it('scrolls the tools of a band as far as the last runs past the right of its island', () => {
      const band = { left: 0, right: 0, top: 0, bottom: 100 };
      const edge = dockEdgeBox('bottom', band, screen);
      const slots = [900, 600];
      const boxes = dockSlotBoxes('bottom', slots, band, screen);

      expect(dockScrollMost('bottom', boxes, edge, slots)).toBe(900 + 600 - edge.width);
    });

    it('scrolls the tools of a band short of its cards, held at its right end, and never its panels', () => {
      const band = { left: 0, right: 0, top: 0, bottom: 200 };
      const edge = dockEdgeBox('bottom', band, screen);
      const slots = [900, 600, true, false];
      const boxes = dockSlotBoxes('bottom', slots, band, screen, [], 40);
      const lane = dockToolLane('bottom', slots, boxes, edge);

      expect(boxes[2].left).toBe(edge.left + edge.width - DOCK_FOLDED_BAND_PX);
      expect(lane).toEqual({ left: edge.left, top: boxes[0].top, width: edge.width - DOCK_FOLDED_BAND_PX, height: 40 });
      expect(dockScrollMost('bottom', boxes, edge, slots)).toBe(900 + 600 - lane.width);
      const scrolled = dockScrolledBoxes('bottom', boxes, 300, slots);
      expect(scrolled.map((box) => box.left)).toEqual([edge.left - 300, edge.left + 600, boxes[2].left, boxes[3].left]);
      expect(dockCutAt('bottom', slots, scrolled, 0, edge)).toEqual({ before: 300, after: 0 });
      expect(dockCutAt('bottom', slots, scrolled, 1, edge)).toEqual({ before: 0, after: 600 + 600 - lane.width });
      expect(dockCutAt('bottom', slots, scrolled, 2, edge)).toEqual({ before: 0, after: 0 });
      expect(dockCutAt('bottom', slots, scrolled, 3, edge)).toEqual({ before: 0, after: 0 });
    });

    it('moves every box up a column, or to the left across a band, as far as it is scrolled', () => {
      const boxes = dockSlotBoxes('left', [400, 500], columns, screen);

      expect(dockScrolledBoxes('left', boxes, 100).map((box) => box.top)).toEqual([GAP - 100, GAP + 300]);
      expect(dockScrolledBoxes('top', [{ left: 50, top: 8, width: 200, height: 40 }], 30, [200])[0].left).toBe(20);
      expect(dockScrolledBoxes('left', boxes, 0)).toEqual(boxes);
    });

    it('tells how much of a box is scrolled off the island before it and after it, as far as the box runs', () => {
      const box = (top: number, height: number) => ({ left: GAP, top, width: 300, height });

      expect(dockCutOf('left', box(GAP - 40, 100), island)).toEqual({ before: 40, after: 0 });
      expect(dockCutOf('left', box(island.top + island.height - 30, 100), island)).toEqual({ before: 0, after: 70 });
      expect(dockCutOf('left', box(GAP - 200, 100), island)).toEqual({ before: 100, after: 0 });
      expect(dockCutOf('left', box(GAP, 100), island)).toEqual({ before: 0, after: 0 });
    });
  });

  describe('dockFits()', () => {
    it('lets one more panel in while every unfolded panel keeps its least', () => {
      expect(dockFits('left', [false, false], 800, false)).toBe(true);
      expect(dockFits('left', [false, false, false, false, false, false], 800, false)).toBe(false);
      expect(dockFits('left', [560, false], 800, false)).toBe(true);
      expect(dockFits('left', [561, false], 800, false)).toBe(false);
      expect(dockFits('top', [false, false], 600, false)).toBe(true);
      expect(dockFits('top', [false, false], 599, false)).toBe(false);
    });

    it('lets a tool in however little room is left, the edge running on past its end', () => {
      expect(dockFits('left', [false, false], 800, 560)).toBe(true);
      expect(dockFits('left', [false, false], 800, 561)).toBe(true);
      expect(dockFits('top', [300, 400], 1000, 301)).toBe(true);
      expect(dockFits('left', [900], 800, 200)).toBe(true);
    });

    it('lets no panel in beside tools that leave it less than its least', () => {
      expect(dockFits('left', [680], 800, false)).toBe(true);
      expect(dockFits('left', [681], 800, false)).toBe(false);
    });

    it('counts a folded panel as its bar in a column, and as nothing in a band, whose cards stand among its tools', () => {
      expect(dockFits('left', [true, true], 800, false)).toBe(true);
      expect(dockFits('left', [true, true], DOCK_SLOT_LEAST_PX + 2 * DOCK_FOLDED_PX - 1, false)).toBe(false);
      expect(dockFits('top', [true, true, 900], DOCK_COLUMN_LEAST_PX, false)).toBe(true);
      expect(dockFits('top', [true, false], 2 * DOCK_COLUMN_LEAST_PX - 1, false)).toBe(false);
    });
  });

  describe('dockSlotsFolded()', () => {
    it('takes each tool that may be folded as long as its head, and leaves the rest as they stand', () => {
      expect(dockSlotsFolded('right', [200, false, 120, 20, true], [true, false, false, true, false])).toEqual([
        DOCK_TOOL_HEAD_PX,
        false,
        120,
        20,
        true,
      ]);
    });

    it('leaves a band as it stands, whose panels take nothing from its tools', () => {
      expect(dockSlotsFolded('top', [600, false], [true, false])).toEqual([600, false]);
    });
  });

  describe('dockToolsToFold()', () => {
    it('folds none where the unfolded panels have half the edge already', () => {
      expect(dockToolsToFold('right', [200, 200, false], [true, true, false], 800)).toEqual([]);
    });

    it('folds the tools from the last back till the panels have half the edge, past their least, and no further', () => {
      expect(dockToolsToFold('right', [200, 200, 200, false], [true, true, true, false], 1000)).toEqual([2]);
      expect(dockToolsToFold('right', [200, 200, 200, false], [true, true, true, false], 800)).toEqual([2, 1]);
    });

    it('passes over a tool that may not be folded, and folds them all where even that leaves too little', () => {
      expect(dockToolsToFold('right', [200, 200, false, 200], [true, true, false, false], 900)).toEqual([1]);
      expect(dockToolsToFold('right', [400, 400, false], [true, true, false], 100)).toEqual([1, 0]);
    });

    it('folds nothing in a band, whose panels stand in a row of their own', () => {
      expect(dockToolsToFold('bottom', [500, 500, false], [true, true, false], 800)).toEqual([]);
    });
  });

  describe('with what the panels want of the tools that say what they show on their heads', () => {
    const folded = DOCK_TOOL_HEAD_PX;
    const wants = { wanted: 790, brief: [true, true, false, false] };

    it('folds those tools for it, and the rest for no more than the half every tool gives way for', () => {
      expect(dockToolsToFold('right', [120, 120, 80, false], [true, true, true, false], 900, wants)).toEqual([1, 0]);
      expect(dockToolsToFold('right', [120, 120, 80, false], [true, true, true, false], 1200, wants)).toEqual([]);
    });

    it('unfolds them again only where the panels keep what they want', () => {
      const were = [120, 120, null, null];
      expect(dockToolsToUnfold('right', [folded, folded, 80, false], were, 900, wants)).toEqual([]);
      expect(dockToolsToUnfold('right', [folded, folded, 80, false], were, 1020, wants)).toEqual([0]);
    });
  });

  describe('the strip under the table', () => {
    const screen = { width: 1440, height: 900 };
    const columns = { left: 0, right: 472, top: 0, bottom: 0 };

    it('takes its height from the table alone, a gap off the foot of the screen and one under the table', () => {
      const with276 = { ...columns, under: 276 };

      expect(tableRangeOf(screen, with276)).toMatchObject({ top: 0, bottom: 900 - 8 - 276 - 8 });
      expect(tableInsetsOf(with276)).toMatchObject({ left: 0, right: tableInsetsOf(columns).right });
      expect(tableStripBox(screen, with276)).toEqual({ left: 8, top: 616, width: 944, height: 276 });
      expect(tableRangeOf(screen, columns).bottom).toBe(900);
    });

    it('stands over a band at the foot of the screen, between the columns', () => {
      const between = { left: 300, right: 472, top: 0, bottom: 200, under: 200 };
      const { bottom } = dockInsetsOf(between);

      expect(tableStripBox(screen, between)).toEqual({
        left: dockInsetsOf(between).left,
        top: 900 - bottom - 200,
        width: 1440 - dockInsetsOf(between).left - dockInsetsOf(between).right,
        height: 200,
      });
    });

    it('is as high as asked, as far as the table keeps its least over it', () => {
      expect(tableStripHeightOf(276, 900, columns)).toBe(276);
      expect(tableStripHeightOf(0, 900, columns)).toBe(0);
      const most = tableStripHeightOf(5000, 900, columns);
      expect(tableRangeOf(screen, { ...columns, under: most }).height).toBe(DOCK_TABLE_LEAST_HEIGHT_PX);
    });
  });

  describe('dockToolsToUnfold()', () => {
    it('unfolds every tool folded for room where no panel needs the room', () => {
      const folded = DOCK_TOOL_HEAD_PX;
      expect(dockToolsToUnfold('right', [folded, folded], [200, 300], 400)).toEqual([0, 1]);
    });

    it('unfolds from the first on, each only while the unfolded panels keep their room', () => {
      const folded = DOCK_TOOL_HEAD_PX;
      expect(dockToolsToUnfold('right', [folded, folded, folded, false], [300, 300, 100, null], 1000)).toEqual([0, 2]);
    });

    it('leaves alone what was not folded for room', () => {
      expect(dockToolsToUnfold('right', [DOCK_TOOL_HEAD_PX, 200, false], [null, null, null], 800)).toEqual([]);
    });

    it('unfolds every tool folded for room in a band, whose panels need none', () => {
      expect(dockToolsToUnfold('top', [DOCK_TOOL_HEAD_BAND_PX, false, 300], [600, null, null], 400)).toEqual([0]);
    });
  });

  describe('dockLandingAt()', () => {
    const screen = { width: 1280, height: 800 };
    const columns = { left: 300, right: 0, top: 0, bottom: 0 };
    const landing = (slots: (boolean | number)[], y: number, adding: boolean | number = false) =>
      dockLandingAt('left', y, slots, dockSlotBoxes('left', slots, columns, screen), 800, adding);

    it('lands at the first place of an empty edge', () => {
      expect(dockLandingAt('left', 700, [], [], 800, false)).toEqual({ side: 'left', place: 0, join: false });
    });

    it('lands between the two things whose middles the pointer lies between, after them all past the last', () => {
      const slots = [false, false, false];

      expect(landing(slots, 100)).toEqual({ side: 'left', place: 0, join: false });
      expect(landing(slots, 200)).toEqual({ side: 'left', place: 1, join: false });
      expect(landing(slots, 500)).toEqual({ side: 'left', place: 2, join: false });
      expect(landing(slots, 700)).toEqual({ side: 'left', place: 3, join: false });
    });

    it('goes into the panel under the pointer as a tab where one more does not fit, and nowhere over a tool', () => {
      const slots = [false, false, false, false, false, 100];

      expect(landing(slots, 150)).toEqual({ side: 'left', place: 1, join: true });
      expect(landing(slots, 790)).toBeNull();
    });

    it('lands a tool at the place the pointer is at, however little room is left', () => {
      expect(landing([false, false], 100, 200)).toEqual({ side: 'left', place: 0, join: false });
      expect(landing([false, false], 100, 700)).toEqual({ side: 'left', place: 0, join: false });
    });

    it('reads a band across, the place by how far across the pointer is', () => {
      const band = { left: 0, right: 0, top: 160, bottom: 0 };
      const slots = [false, 300];
      const boxes = dockSlotBoxes('top', slots, band, screen);

      expect(alongEdge('top', { x: 100, y: 2 })).toBe(100);
      expect(alongEdge('left', { x: 100, y: 2 })).toBe(2);
      expect(dockLandingAt('top', 1200, slots, boxes, 1280, false)).toEqual({ side: 'top', place: 1, join: false });
      expect(dockLandingAt('top', 100, slots, boxes, 1280, false)).toEqual({ side: 'top', place: 0, join: false });
    });

    it('lands a panel among the unfolded panels of a band, and a tool among its tools, each in its row', () => {
      const band = { left: 0, right: 0, top: 200, bottom: 0 };
      const slots = [300, false, 200, false];
      const boxes = dockSlotBoxes('top', slots, band, screen, [], 40);
      const half = boxes[1].left + boxes[1].width / 2;

      expect(dockLandingAt('top', half - 1, slots, boxes, 1264, false)).toEqual({ side: 'top', place: 1, join: false });
      expect(dockLandingAt('top', half + 1, slots, boxes, 1264, false)).toEqual({ side: 'top', place: 3, join: false });
      expect(dockLandingAt('top', 1200, slots, boxes, 1264, false)).toEqual({ side: 'top', place: 4, join: false });
      expect(dockLandingAt('top', 100, slots, boxes, 1264, 150)).toEqual({ side: 'top', place: 0, join: false });
      expect(dockLandingAt('top', 400, slots, boxes, 1264, 150)).toEqual({ side: 'top', place: 2, join: false });
      expect(dockLandingAt('top', 1200, slots, boxes, 1264, 150)).toEqual({ side: 'top', place: 3, join: false });
    });

    it('has a panel a band has no room for go into the unfolded panel under the pointer, and land nowhere where none is', () => {
      const band = { left: 0, right: 0, top: 200, bottom: 0 };
      const full = [300, false, false];
      const boxes = dockSlotBoxes('top', full, band, screen, [], 40);
      const length = 2 * DOCK_COLUMN_LEAST_PX + 1;

      expect(dockLandingAt('top', boxes[2].left + 10, full, boxes, length, false)).toEqual({
        side: 'top',
        place: 2,
        join: true,
      });
      expect(dockLandingAt('top', -50, full, boxes, length, false)).toBeNull();
    });
  });

  describe('dockOrderAt()', () => {
    it('gives the first thing at an edge any order', () => {
      expect(dockOrderAt(1, [])).toBe(0);
    });

    it('stands one before the first, after the last, or halfway between the two it comes between', () => {
      expect(dockOrderAt(0, [3, 5])).toBe(2);
      expect(dockOrderAt(2, [3, 5])).toBe(6);
      expect(dockOrderAt(1, [3, 5])).toBe(4);
      expect(dockOrderAt(1, [3, 3.5])).toBe(3.25);
    });
  });

  describe('the lines between unfolded panels', () => {
    const screen = { width: 1280 + 2 * GAP, height: 800 + 2 * GAP };
    const columns = { left: 300, right: 0, top: 0, bottom: 0 };

    it('draws a line between each two unfolded panels next to one another, none beside a tool or a folded panel', () => {
      const slots = [false, false, true, false, 100, false, false];
      const boxes = dockSlotBoxes('left', slots, columns, screen);

      expect(dockSplitLines('left', slots, boxes).map((line) => line.after)).toEqual([0, 5]);
      expect(dockSplitLines('left', slots, boxes)[0].at).toBe(boxes[0].top + boxes[0].height);
    });

    it('shares out the two panels beside a line as it is dragged, the others keeping what they take', () => {
      const slots = [false, false, false, false];
      const boxes = dockSlotBoxes('left', slots, columns, screen);

      expect(draggedShares('left', slots, boxes, 1, GAP + 350)).toEqual([0.25, 0.1875, 0.3125, 0.25]);
    });

    it('leaves neither of the two less than its least, and shares two too small for both evenly', () => {
      const slots = [false, false];
      const boxes = dockSlotBoxes('left', slots, columns, screen);

      expect(draggedShares('left', slots, boxes, 0, GAP + 10)).toEqual([
        DOCK_SLOT_LEAST_PX / 800,
        1 - DOCK_SLOT_LEAST_PX / 800,
      ]);
      const low = dockSlotBoxes('left', slots, columns, { width: 1280, height: 200 });
      expect(draggedShares('left', slots, low, 0, GAP + 10)).toEqual([0.5, 0.5]);
    });

    it('shares the panels of a band across, none narrower than a column', () => {
      const band = { left: 0, right: 0, top: 160, bottom: 0 };
      const slots = [false, false];
      const boxes = dockSlotBoxes('top', slots, band, screen);

      expect(draggedShares('top', slots, boxes, 0, GAP + 320)).toEqual([0.25, 0.75]);
      expect(draggedShares('top', slots, boxes, 0, GAP + 20)).toEqual([
        DOCK_COLUMN_LEAST_PX / 1280,
        1 - DOCK_COLUMN_LEAST_PX / 1280,
      ]);
    });
  });

  describe('the shares of each edge', () => {
    it('read and change the shares at one edge, leaving the others', () => {
      const shares = withShares(EVEN_DOCK_SHARES, 'left', [0.25, 0.75]);

      expect(sharesAt(shares, 'left')).toEqual([0.25, 0.75]);
      expect(sharesAt(shares, 'right')).toEqual([]);
    });

    it('gives as many panels as the shares count those shares, made to add up to 1, and evenly otherwise', () => {
      expect(dockSharesOf([1, 3], 2)).toEqual([0.25, 0.75]);
      expect(dockSharesOf([1, 3], 3)).toEqual([1 / 3, 1 / 3, 1 / 3]);
      expect(dockSharesOf([0, 1], 2)).toEqual([0.5, 0.5]);
      expect(dockSharesOf([], 0)).toEqual([]);
    });

    it('reads shares written as a list, or as the share of the upper of two by an older version', () => {
      expect(readDockShares([0.2, 0.3, 0.5])).toEqual([0.2, 0.3, 0.5]);
      expect(readDockShares(undefined, 0.25)).toEqual([0.25, 0.75]);
      expect(readDockShares([0.5, 0.5], 0.25)).toEqual([0.5, 0.5]);
    });

    it('reads as even shares that cannot be read', () => {
      expect(readDockShares(undefined)).toEqual([]);
      expect(readDockShares([], '')).toEqual([]);
      expect(readDockShares(['', 1])).toEqual([]);
      expect(readDockShares([0.5, -1], Number.NaN)).toEqual([]);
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
    it('makes a column as wide as the edge of its island is dragged across the screen', () => {
      expect(draggedColumnWidth('left', GAP + 420, 1280, 0)).toBe(420);
      expect(draggedColumnWidth('right', 1000 - GAP, 1280, 300)).toBe(280);
    });

    it('makes it no narrower than a column is drawn, and leaves the table its least beside the other column', () => {
      expect(draggedColumnWidth('left', 40, 1280, 0)).toBe(DOCK_COLUMN_LEAST_PX);
      expect(draggedColumnWidth('left', 1200, 1280, 300)).toBe(1280 - DOCK_TABLE_LEAST_PX - (300 + 2 * GAP) - 2 * GAP);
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
      expect(keptAcross(range.left, range.width, range, 8)).toBe(range.left);
    });

    it('moves a box reaching over a column in from its edge by the gap given', () => {
      expect(keptAcross(100, 200, range, 8)).toBe(range.left + 8);
      expect(keptAcross(1000, 200, range, 8)).toBe(range.right - 200 - 8);
      expect(keptAcross(1000, 200, range, 0)).toBe(range.right - 200);
    });

    it('keeps a box wider than the table to the left column', () => {
      expect(keptAcross(1000, 900, range, 8)).toBe(range.left + 8);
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

    it('is what the columns and the gaps round their islands leave of the screen, the whole of its height', () => {
      expect(tableRangeOf({ width: 1280, height: 800 }, { left: 300, right: 200, top: 0, bottom: 0 })).toEqual({
        left: 300 + 2 * GAP,
        top: 0,
        right: 1280 - 200 - 2 * GAP,
        bottom: 800,
        width: 1280 - 300 - 200 - 4 * GAP,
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

    /** How wide the band at the top is between the columns, with the gaps round their islands. */
    const between = 1280 - (300 + 2 * GAP) - (200 + 2 * GAP);

    it('draws the band at the top between the columns and the one at the foot across the screen, the columns over it', () => {
      expect(dockSlotBoxes('top', [false], columns, SCREEN)).toEqual([
        { left: 300 + 2 * GAP, top: GAP, width: between, height: 160 },
      ]);
      expect(dockSlotBoxes('bottom', [false], columns, SCREEN)).toEqual([
        { left: GAP, top: 800 - GAP - 180, width: 1280 - 2 * GAP, height: 180 },
      ]);
      expect(dockSlotBoxes('left', [false], columns, SCREEN)).toEqual([
        { left: GAP, top: GAP, width: 300, height: 800 - (180 + 2 * GAP) - GAP },
      ]);
    });

    it('stands the tools of a band in a row of their own at the top, and its panels side by side under them', () => {
      const left = 300 + 2 * GAP;

      expect(dockSlotBoxes('top', [180, false, false], columns, SCREEN, [], 40)).toEqual([
        { left, top: GAP, width: 180, height: 40 },
        { left, top: GAP + 40, width: between / 2, height: 120 },
        { left: left + between / 2, top: GAP + 40, width: between / 2, height: 120 },
      ]);
    });

    it('stands the row of tools of the band at the foot under its panels, by the edge of the screen', () => {
      const top = 800 - GAP - 180;

      expect(dockSlotBoxes('bottom', [false, 180], columns, SCREEN, [], 40)).toEqual([
        { left: GAP, top, width: 1280 - 2 * GAP, height: 140 },
        { left: GAP, top: top + 140, width: 180, height: 40 },
      ]);
    });

    it('puts the panels folded to their heads at the right end of the row of tools as cards, in their order', () => {
      const left = 300 + 2 * GAP;
      const end = left + between;

      expect(dockSlotBoxes('top', [true, 180, true, false], columns, SCREEN, [], 40).slice(0, 3)).toEqual([
        { left: end - 2 * DOCK_FOLDED_BAND_PX, top: GAP, width: DOCK_FOLDED_BAND_PX, height: 40 },
        { left, top: GAP, width: 180, height: 40 },
        { left: end - DOCK_FOLDED_BAND_PX, top: GAP, width: DOCK_FOLDED_BAND_PX, height: 40 },
      ]);
    });

    it('draws a band with no unfolded panel, or with nothing beside them, as one row as high as the band', () => {
      const left = 300 + 2 * GAP;

      expect(dockSlotBoxes('top', [180, true], columns, SCREEN, [], 40)).toEqual([
        { left, top: GAP, width: 180, height: 160 },
        { left: left + between - DOCK_FOLDED_BAND_PX, top: GAP, width: DOCK_FOLDED_BAND_PX, height: 160 },
      ]);
      expect(dockSlotBoxes('top', [false], columns, SCREEN, [], 40)).toEqual([
        { left, top: GAP, width: between, height: 160 },
      ]);
    });

    it('keeps a band holding a panel at least as high as a panel is drawn with its row of tools beside it', () => {
      const asked = { left: 0, right: 0, top: 100, bottom: 100 };

      expect(dockLeasts(asked, () => true, { top: 40, bottom: 0 })).toEqual({
        left: DOCK_COLUMN_LEAST_PX,
        right: DOCK_COLUMN_LEAST_PX,
        top: DOCK_BAND_LEAST_PX + 40,
        bottom: DOCK_BAND_LEAST_PX,
      });
    });

    it('draws a line between two unfolded panels of a band next to one another in their row, past the tools between them', () => {
      const slots = [false, 180, true, false];
      const boxes = dockSlotBoxes('top', slots, columns, SCREEN, [], 40);

      expect(dockSplitLines('top', slots, boxes)).toEqual([{ after: 0, at: boxes[3].left }]);
      const [first, second] = draggedShares('top', slots, boxes, 0, boxes[0].left + between * 0.4);
      expect(first).toBeCloseTo(0.4);
      expect(second).toBeCloseTo(0.6);
    });

    it('leaves the table what lies between the columns and the bands, and the gaps round them', () => {
      expect(tableRangeOf(SCREEN, columns)).toEqual({
        left: 300 + 2 * GAP,
        top: 160 + 2 * GAP,
        right: 1280 - 200 - 2 * GAP,
        bottom: 800 - 180 - 2 * GAP,
        width: between,
        height: 800 - 160 - 180 - 4 * GAP,
      });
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

      expect(fitted.top).toBe((600 - DOCK_TABLE_LEAST_HEIGHT_PX - 4 * GAP) / 2);
      expect(fitted.bottom).toBe(fitted.top);
      expect(600 - fitted.top - fitted.bottom - 4 * GAP).toBe(DOCK_TABLE_LEAST_HEIGHT_PX);
      const low = fitDockColumns({ ...NO_DOCK_COLUMNS, top: 300, bottom: 300 }, 1280, 400);
      expect([low.top, low.bottom]).toEqual([DOCK_BAND_LEAST_PX, DOCK_BAND_LEAST_PX]);
    });

    it('draws a band folded to its bars as high as they are, or its highest tool, leaving the table the rest', () => {
      const fitted = fitDockColumns({ ...NO_DOCK_COLUMNS, top: 300, bottom: 200 }, 1280, 800, {
        top: DOCK_FOLDED_PX,
        bottom: 0,
      });

      expect([fitted.top, fitted.bottom]).toEqual([DOCK_FOLDED_PX, 200]);
      expect(fitDockColumns({ ...NO_DOCK_COLUMNS, top: 0 }, 1280, 800, { top: DOCK_FOLDED_PX, bottom: 0 }).top).toBe(0);
      expect(fitDockColumns({ ...NO_DOCK_COLUMNS, top: 300 }, 1280, 800, { top: 46, bottom: 0 }).top).toBe(46);
    });

    it('draws no band on a screen too narrow to dock on', () => {
      expect(fitDockColumns({ ...NO_DOCK_COLUMNS, top: 200 }, DOCK_SCREEN_LEAST_PX - 1, 800)).toEqual(NO_DOCK_COLUMNS);
    });

    it('makes a band as high as the edge of its island is dragged, leaving the table its least height', () => {
      expect(draggedBandHeight('top', GAP + 250, 800, 0)).toBe(250);
      expect(draggedBandHeight('bottom', 600 - GAP, 800, 0)).toBe(200);
      expect(draggedBandHeight('top', 20, 800, 0)).toBe(DOCK_BAND_LEAST_PX);
      expect(draggedBandHeight('top', 780, 800, 200)).toBe(
        800 - DOCK_TABLE_LEAST_HEIGHT_PX - (200 + 2 * GAP) - 2 * GAP
      );
    });

    it('opens a band only where it and the table both fit', () => {
      expect(bandRoomFor(800, 0)).toBe(true);
      const other = 800 - DOCK_TABLE_LEAST_HEIGHT_PX - DOCK_BAND_LEAST_PX - 4 * GAP;

      expect(bandRoomFor(800, other)).toBe(true);
      expect(bandRoomFor(800, other + 1)).toBe(false);
    });

    it('keeps a box off the bands, as far in as the gap', () => {
      const range = tableRangeOf(SCREEN, columns);

      expect(keptDown(10, 40, range, 8)).toBe(range.top + 8);
      expect(keptDown(600, 40, range, 8)).toBe(range.bottom - 40 - 8);
      expect(keptDown(300, 40, range, 8)).toBe(300);
    });

    it('reads the width kept for a band as its height, and writes it so', () => {
      expect(columnWidthAt(columns, 'bottom')).toBe(180);
      expect(withColumnWidth(columns, 'top', 220)).toEqual({ ...columns, top: 220 });
    });
  });
  describe('tools docked beside panels', () => {
    const screen = { width: 1280, height: 800 };

    it('tells a tool, given as its length along its edge, from a panel, given as whether it is folded', () => {
      expect(isDockTool(48)).toBe(true);
      expect(isDockTool(0)).toBe(true);
      expect(isDockTool(false)).toBe(false);
      expect(isDockTool(true)).toBe(false);
    });

    it('draws a tool alone in a column as high as it is laid out, at the top of the column, past its foot where it is longer', () => {
      const columns = { left: 64, right: 0, top: 0, bottom: 0 };

      expect(dockSlotBoxes('left', [300], columns, screen)).toEqual([{ left: GAP, top: GAP, width: 64, height: 300 }]);
      expect(dockSlotBoxes('left', [1200], columns, screen)[0].height).toBe(1200);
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

    it('draws a tool in a band at its own width, from the left column', () => {
      const columns = { left: 200, right: 0, top: 44, bottom: 0 };

      expect(dockSlotBoxes('top', [600], columns, screen)).toEqual([
        { left: 200 + 2 * GAP, top: GAP, width: 600, height: 44 },
      ]);
    });

    it('opens a band for a tool wherever the tool and the table both fit', () => {
      expect(bandRoomFor(340, 0)).toBe(false);
      expect(bandRoomFor(340, 0, 44)).toBe(true);
      expect(bandRoomFor(340, 80, 44)).toBe(false);
    });
  });
});
