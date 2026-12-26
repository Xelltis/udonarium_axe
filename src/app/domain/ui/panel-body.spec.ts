import {
  PANEL_LOW_BELOW_PX,
  PANEL_LOW_WIDE_PX,
  PANEL_NARROW_BELOW_PX,
  panelBodyFit,
  panelNarrowBelow,
} from '@axe/domain/ui/panel-body';

describe('panelBodyFit', () => {
  it.each([
    ['a column docked at a side', { width: 200, height: 700 }, { narrow: true, low: false }],
    ['a band docked at the top', { width: 1000, height: 120 }, { narrow: false, low: true }],
    ['a panel shrunk both ways', { width: 300, height: 180 }, { narrow: true, low: false }],
    ['a wide panel shrunk low', { width: 700, height: 180 }, { narrow: false, low: true }],
    ['a panel as it opens', { width: 400, height: 560 }, { narrow: false, low: false }],
    [
      'a body just as wide and high as the bounds',
      { width: PANEL_NARROW_BELOW_PX, height: PANEL_LOW_BELOW_PX },
      { narrow: false, low: false },
    ],
    ['a body not laid out yet', { width: 0, height: 0 }, { narrow: false, low: false }],
  ])('lays out %s for the room it has', (_case, size, fit) => {
    expect(panelBodyFit(size, false)).toEqual(fit);
  });

  it('lays out neither narrow nor low the body of a panel that fills the screen, however small the screen', () => {
    expect(panelBodyFit({ width: 342, height: 150 }, false, true)).toEqual({ narrow: false, low: false });
    expect(panelBodyFit({ width: 342, height: 150 }, false, false)).toEqual({ narrow: true, low: false });
    expect(panelBodyFit({ width: 700, height: 150 }, false, true)).toEqual({ narrow: false, low: false });
    expect(panelBodyFit({ width: 700, height: 150 }, false, false)).toEqual({ narrow: false, low: true });
  });

  it('never lays out low a body as high as what it holds', () => {
    expect(panelBodyFit({ width: 700, height: 80 }, true)).toEqual({ narrow: false, low: false });
  });

  it('lays out low the body of a panel docked in a band however high the band is drawn', () => {
    expect(panelBodyFit({ width: 1300, height: 260 }, false)).toEqual({ narrow: false, low: false });
    expect(panelBodyFit({ width: 1300, height: 260 }, false, false, true)).toEqual({ narrow: false, low: true });
    expect(panelBodyFit({ width: 1300, height: 260 }, true, false, true)).toEqual({ narrow: false, low: false });
  });

  it('lays out low only a body wide enough to stand the column of its heads beside what it shows', () => {
    expect(panelBodyFit({ width: PANEL_LOW_WIDE_PX - 1, height: 180 }, false)).toEqual({ narrow: false, low: false });
    expect(panelBodyFit({ width: PANEL_LOW_WIDE_PX, height: 180 }, false)).toEqual({ narrow: false, low: true });
    expect(panelBodyFit({ width: 474, height: 300 }, false, false, true)).toEqual({ narrow: false, low: false });
    expect(panelBodyFit({ width: 316, height: 598 }, false, false, true)).toEqual({ narrow: true, low: false });
  });

  it('lays out narrow a body less wide than the widest a part it holds asks for', () => {
    expect(panelBodyFit({ width: 380, height: 700 }, false, false, false, [600])).toEqual({ narrow: true, low: false });
    expect(panelBodyFit({ width: 600, height: 700 }, false, false, false, [600])).toEqual({
      narrow: false,
      low: false,
    });
    expect(panelBodyFit({ width: 700, height: 700 }, false, false, false, [550, 800])).toEqual({
      narrow: true,
      low: false,
    });
  });

  it('lays out narrow a body that fills a screen too narrow for the two parts it stands side by side, and none that has the room', () => {
    expect(panelBodyFit({ width: 380, height: 700 }, false, true, false, [600])).toEqual({ narrow: true, low: false });
    expect(panelBodyFit({ width: 700, height: 700 }, false, true, false, [600])).toEqual({ narrow: false, low: false });
  });
});

describe('panelNarrowBelow', () => {
  it('is the bound every panel is laid out narrow below, where no part asks for more', () => {
    expect(panelNarrowBelow([])).toBe(PANEL_NARROW_BELOW_PX);
    expect(panelNarrowBelow([200])).toBe(PANEL_NARROW_BELOW_PX);
  });

  it('is the widest a part asks for', () => {
    expect(panelNarrowBelow([550, 800, 600])).toBe(800);
  });
});
