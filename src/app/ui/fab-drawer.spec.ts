import {
  FAB_TWO_COLUMN_LIST_CLASSES,
  fabDrawerCramped,
  fabDrawerPlaceClasses,
  FabDrawerSide,
  fabDrawerSide,
  fabLabelSideClasses,
  fabPopoverSideClasses,
  fabSheetRoom,
  fabSubmenuAnchor,
  fabSubmenuFit,
} from '@axe/ui/fab-drawer';

const VIEW = { width: 1000, height: 800 };

function buttonAt(left: number, top: number) {
  return { left, top, width: 56, height: 48 };
}

/** The table's part of a window as tall as `VIEW`, with nothing docked at the top or the bottom. */
const WHOLE = { top: 0, bottom: 800 };

describe('fabSheetRoom()', () => {
  it('is the window below the top of a button the sheet hangs down from, less a gap at the edge', () => {
    expect(fabSheetRoom(buttonAt(12, 12), WHOLE, { up: false, left: false })).toBe(776);
    expect(fabSheetRoom(buttonAt(12, 300), WHOLE, { up: false, left: false })).toBe(488);
  });

  it('is the window above the bottom of a button the sheet hangs up from, less the same gap', () => {
    expect(fabSheetRoom(buttonAt(12, 740), WHOLE, { up: true, left: false })).toBe(776);
    expect(fabSheetRoom(buttonAt(12, 500), WHOLE, { up: true, left: false })).toBe(536);
  });

  it('stops short of a band docked at the edge it grows toward', () => {
    expect(fabSheetRoom(buttonAt(12, 12), { top: 0, bottom: 600 }, { up: false, left: false })).toBe(576);
    expect(fabSheetRoom(buttonAt(12, 740), { top: 150, bottom: 800 }, { up: true, left: false })).toBe(626);
  });

  it('is never less than nothing, on a window shorter than the gap', () => {
    expect(fabSheetRoom(buttonAt(12, 4), { top: 0, bottom: 10 }, { up: false, left: false })).toBe(0);
  });
});

describe('fabDrawerCramped()', () => {
  /** Fifteen items a square of 44px each, in a drawer that adds 14px to them: 674px in one column. */
  const FIFTEEN = { items: 15, pitch: 44, frame: 14 };

  it('stands the items in one column where they fit down to the bottom of the window', () => {
    expect(fabDrawerCramped(buttonAt(12, 12), WHOLE, { up: false, left: false }, FIFTEEN)).toBe(false);
  });

  it('is cramped on a window too short for the column under the button', () => {
    expect(fabDrawerCramped(buttonAt(12, 12), { top: 0, bottom: 720 }, { up: false, left: false }, FIFTEEN)).toBe(true);
  });

  it('is cramped where a band docked at the bottom takes the room the column would have run into', () => {
    expect(fabDrawerCramped(buttonAt(12, 12), { top: 0, bottom: 680 }, { up: false, left: false }, FIFTEEN)).toBe(true);
  });

  it('measures a drawer hanging up from the button against the top, and what is docked there', () => {
    const low = buttonAt(12, 740);
    expect(fabDrawerCramped(low, WHOLE, { up: true, left: false }, FIFTEEN)).toBe(false);
    expect(fabDrawerCramped(low, { top: 120, bottom: 800 }, { up: true, left: false }, FIFTEEN)).toBe(true);
  });

  it('is never cramped by fewer items than fit', () => {
    expect(
      fabDrawerCramped(buttonAt(12, 12), { top: 0, bottom: 680 }, { up: false, left: false }, { ...FIFTEEN, items: 12 })
    ).toBe(false);
  });
});

describe('fabDrawerSide()', () => {
  it('opens down and to the right from the top left corner', () => {
    expect(fabDrawerSide(buttonAt(12, 12), VIEW)).toEqual({ up: false, left: false });
  });

  it('opens up and to the left from the bottom right corner', () => {
    expect(fabDrawerSide(buttonAt(930, 740), VIEW)).toEqual({ up: true, left: true });
  });

  it('takes each half on its own, so a corner is not needed for either', () => {
    expect(fabDrawerSide(buttonAt(930, 12), VIEW)).toEqual({ up: false, left: true });
    expect(fabDrawerSide(buttonAt(12, 740), VIEW)).toEqual({ up: true, left: false });
  });

  it('goes by the middle of the button rather than its corner', () => {
    // Each edge is still in the near half; each middle has crossed over.
    expect(fabDrawerSide(buttonAt(480, 12), VIEW).left).toBe(true);
    expect(fabDrawerSide(buttonAt(12, 380), VIEW).up).toBe(true);
  });
});

describe('fabDrawerPlaceClasses()', () => {
  const corners: FabDrawerSide[] = [
    { up: false, left: false },
    { up: false, left: true },
    { up: true, left: false },
    { up: true, left: true },
  ];

  it('hangs the drawer under the button when it opens downward', () => {
    expect(fabDrawerPlaceClasses({ up: false, left: false })).toContain('top-[calc(100%+10px)]');
    expect(fabDrawerPlaceClasses({ up: false, left: false })).toContain('left-0');
  });

  it('hangs it over the button, from its right edge, in the far corner', () => {
    const classes = fabDrawerPlaceClasses({ up: true, left: true });
    expect(classes).toContain('bottom-[calc(100%+10px)]');
    expect(classes).toContain('right-0');
    expect(classes).toContain('origin-bottom-right');
  });

  it('grows out of the corner it is anchored to', () => {
    expect(fabDrawerPlaceClasses({ up: false, left: true })).toContain('origin-top-right');
    expect(fabDrawerPlaceClasses({ up: true, left: false })).toContain('origin-bottom-left');
  });

  /**
   * The drawer moves; what is in it does not. Turning the list round to suit the direction
   * it grew in is exactly what this is here to prevent.
   */
  it('never turns the order of what is in it round', () => {
    for (const side of corners) {
      const classes = fabDrawerPlaceClasses(side);
      expect(classes).not.toContain('reverse');
      expect(classes).not.toContain('flex-col-reverse');
      expect(classes).not.toContain('flex-row-reverse');
    }
  });
});

describe('fabLabelSideClasses()', () => {
  it('writes a name outward from a drawer at the right edge', () => {
    expect(fabLabelSideClasses({ up: false, left: true })).toContain('after:right-[calc(100%+10px)]');
    expect(fabLabelSideClasses({ up: false, left: true })).toContain('after:left-auto');
  });

  it('leaves a name where it was for a drawer at the left edge', () => {
    expect(fabLabelSideClasses({ up: true, left: false })).toBe('');
  });
});

describe('FAB_TWO_COLUMN_LIST_CLASSES', () => {
  it('reads a cramped drawer down a column and then the column to its left', () => {
    expect(FAB_TWO_COLUMN_LIST_CLASSES).toContain('[column-count:2]');
    expect(FAB_TWO_COLUMN_LIST_CLASSES).toContain('[direction:rtl]');
  });

  it('keeps the writing in each item the right way round', () => {
    expect(FAB_TWO_COLUMN_LIST_CLASSES).toContain('[&>*]:[direction:ltr]');
  });

  it('does not let an item be split between two columns', () => {
    expect(FAB_TWO_COLUMN_LIST_CLASSES).toContain('break-inside-avoid');
  });
});

describe('fabPopoverSideClasses()', () => {
  it('opens beside the drawer on the side its names are written on', () => {
    expect(fabPopoverSideClasses({ up: false, left: false })).toBe('left-[calc(100%+10px)]');
    expect(fabPopoverSideClasses({ up: true, left: true })).toBe('right-[calc(100%+10px)]');
  });
});

describe('fabSubmenuAnchor()', () => {
  const opener = { offsetTop: 500, height: 44, drawerHeight: 640, windowHeight: 800 };

  it('hangs a menu down from the top of an item in the upper half of the window', () => {
    expect(fabSubmenuAnchor({ ...opener, centerInWindow: 300 })).toEqual({ top: 500, bottom: null });
  });

  it('raises a menu from the bottom of an item in the lower half, so it stays on the screen', () => {
    expect(fabSubmenuAnchor({ ...opener, centerInWindow: 600 })).toEqual({ top: null, bottom: 96 });
  });
});

describe('fabSubmenuFit()', () => {
  const menu = { items: 10, pitch: 34, rows: null };

  it('leaves a menu that stands within the window where it stands', () => {
    expect(fabSubmenuFit({ ...menu, top: 200, height: 352 }, 800)).toEqual({ top: 200, rows: null });
  });

  it('moves a menu that rises past the top of the window down, and one that hangs past its bottom up', () => {
    expect(fabSubmenuFit({ ...menu, top: -146, height: 352 }, 800)).toEqual({ top: 8, rows: null });
    expect(fabSubmenuFit({ ...menu, top: 600, height: 352 }, 800)).toEqual({ top: 440, rows: null });
  });

  it('lays a menu taller than the window out in even columns that stand within it, rather than cutting it off', () => {
    const tall = { items: 19, pitch: 34, rows: null, top: -146, height: 658 };

    expect(fabSubmenuFit(tall, 600)).toEqual({ top: 8, rows: 10 });
    expect(fabSubmenuFit({ ...tall, rows: 10, height: 352 }, 600)).toEqual({ top: 8, rows: 10 });
  });
});
