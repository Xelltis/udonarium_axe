import { clearOfPanels, PANEL_BAR_PX, SPREAD_GAP_PX, type SpreadBox, spreadTools } from '@axe/domain/ui/tool-spread';
import { describe, expect, it } from 'vitest';

const range = { bottom: 900 };

function box(id: number, left: number, top: number, width: number, height: number, fixed = false): SpreadBox {
  return { id, left, top, width, height, fixed };
}

describe('spreadTools', () => {
  it('leaves tools that come over nothing where they stand', () => {
    const offsets = spreadTools([box(0, 0, 0, 100, 40), box(1, 200, 0, 100, 40)], range);

    expect(offsets.size).toBe(0);
  });

  it('moves a tool down past a fixed one it comes over, and never the fixed one', () => {
    const offsets = spreadTools([box(0, 20, 15, 56, 48, true), box(1, 8, 8, 544, 82)], range);

    expect(offsets.get(1)).toBe(63 + SPREAD_GAP_PX - 8);
    expect(offsets.has(0)).toBe(false);
  });

  it('moves each tool past those moved before it, down the screen in turn', () => {
    const offsets = spreadTools([box(0, 0, 0, 300, 100), box(1, 0, 50, 300, 100), box(2, 0, 120, 300, 100)], range);

    expect(offsets.get(1)).toBe(100 + SPREAD_GAP_PX - 50);
    expect(offsets.get(2)).toBe(100 + SPREAD_GAP_PX + 100 + SPREAD_GAP_PX - 120);
  });

  it('places the wider of two tools standing in one row first, so that a toolbar keeps its row', () => {
    const offsets = spreadTools([box(0, 250, 3, 300, 122), box(1, 8, 8, 544, 82)], range);

    expect(offsets.has(1)).toBe(false);
    expect(offsets.get(0)).toBe(90 + SPREAD_GAP_PX - 3);
  });

  it('leaves a tool where it stands where no room is left for it below', () => {
    const offsets = spreadTools([box(0, 0, 0, 300, 800, true), box(1, 0, 100, 300, 200)], range);

    expect(offsets.has(1)).toBe(false);
  });

  it('moves a tool past every fixed one it would come over on the way down', () => {
    const offsets = spreadTools(
      [box(0, 0, 0, 300, 50, true), box(1, 0, 58, 300, 50, true), box(2, 0, 10, 300, 40)],
      range
    );

    expect(offsets.get(2)).toBe(108 + SPREAD_GAP_PX - 10);
  });
});

describe('clearOfPanels', () => {
  const table = { left: 176, top: 62, right: 1124, bottom: 892 };
  const panel = { left: 176, top: 62, width: 420, height: 300 };

  it('leaves a tool clear of the panels where it stands', () => {
    expect(clearOfPanels([box(1, 700, 80, 200, 60)], [panel], table)).toEqual(new Map());
  });

  it('draws a tool over a panel just past it, whichever way moves it least', () => {
    const banner = box(1, 390, 75, 520, 56);

    expect(clearOfPanels([banner], [panel], table)).toEqual(
      new Map([[1, { x: panel.left + panel.width + SPREAD_GAP_PX - banner.left, y: 0 }]])
    );
  });

  it('draws it below the panel where that moves it least, and out of the way of a tool fixed by a hand as well', () => {
    const fixed = box(1, 200, 340, 100, 40, true);

    expect(clearOfPanels([fixed], [panel], table)).toEqual(
      new Map([[1, { x: 0, y: panel.top + panel.height + SPREAD_GAP_PX - fixed.top }]])
    );
  });

  it('passes over a way that would take the tool out of the table’s part of the screen or over another panel', () => {
    const beside = { left: 604, top: 62, width: 300, height: 300 };
    const tool = box(1, 560, 300, 100, 40);

    expect(clearOfPanels([tool], [panel, beside], table)).toEqual(
      new Map([[1, { x: 0, y: 362 + SPREAD_GAP_PX - 300 }]])
    );
  });

  it('draws a tool touching the panels where no room is left for a gap from them', () => {
    const below = { left: 176, top: 420, width: 660, height: 460 };
    const banner = box(1, 389, 74, 522, 59);

    expect(clearOfPanels([banner], [panel, below], table)).toEqual(
      new Map([[1, { x: panel.left + panel.width - banner.left, y: 0 }]])
    );
  });

  it('draws a tool over a panel no way clears down below the bars of the panels, so that they can be pressed', () => {
    const whole = { left: 176, top: 62, width: 948, height: 830 };
    const tool = box(1, 400, 70, 100, 40);

    expect(clearOfPanels([tool], [whole], table)).toEqual(
      new Map([[1, { x: 0, y: 62 + PANEL_BAR_PX + SPREAD_GAP_PX - 70 }]])
    );
  });

  it('leaves a tool over the body of a panel no way clears where it stands, and a toolbar, which the panels make way for', () => {
    const whole = { left: 176, top: 62, width: 948, height: 830 };
    const tool = box(1, 400, 400, 100, 40);
    const bar = box(2, 300, 70, 600, 46);

    expect(clearOfPanels([tool], [whole], table)).toEqual(new Map());
    expect(clearOfPanels([bar], [panel], table, new Set([2]))).toEqual(new Map());
  });
});
