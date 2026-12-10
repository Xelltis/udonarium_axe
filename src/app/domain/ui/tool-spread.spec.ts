import { clearOfPanels, PANEL_BAR_PX, SPREAD_GAP_PX, type SpreadBox, spreadTools } from '@axe/domain/ui/tool-spread';
import { describe, expect, it } from 'vitest';

const range = { right: 1200, bottom: 900 };

function box(
  id: number,
  left: number,
  top: number,
  width: number,
  height: number,
  fixed = false,
  more: Partial<SpreadBox> = {}
): SpreadBox {
  return { id, left, top, width, height, fixed, ...more };
}

describe('spreadTools', () => {
  it('leaves tools that come over nothing where they stand', () => {
    const offsets = spreadTools([box(0, 0, 0, 100, 40), box(1, 200, 0, 100, 40)], range);

    expect(offsets.size).toBe(0);
  });

  it('moves a tool down past a fixed one it comes over, and never the fixed one', () => {
    const offsets = spreadTools([box(0, 20, 15, 56, 48, true), box(1, 8, 8, 544, 82)], range);

    expect(offsets.get(1)).toEqual({ x: 0, y: 63 + SPREAD_GAP_PX - 8 });
    expect(offsets.has(0)).toBe(false);
  });

  it('moves each tool past those moved before it, down the screen in turn', () => {
    const offsets = spreadTools([box(0, 0, 0, 300, 100), box(1, 0, 50, 300, 100), box(2, 0, 120, 300, 100)], range);

    expect(offsets.get(1)?.y).toBe(100 + SPREAD_GAP_PX - 50);
    expect(offsets.get(2)?.y).toBe(100 + SPREAD_GAP_PX + 100 + SPREAD_GAP_PX - 120);
  });

  it('places the wider of two tools standing in one row first, so that a toolbar keeps its row', () => {
    const offsets = spreadTools([box(0, 250, 3, 300, 122), box(1, 8, 8, 544, 82)], range);

    expect(offsets.has(1)).toBe(false);
    expect(offsets.get(0)?.y).toBe(90 + SPREAD_GAP_PX - 3);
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

    expect(offsets.get(2)?.y).toBe(108 + SPREAD_GAP_PX - 10);
  });

  it('draws a toolbar that comes over the menu across past it, and a widget it then comes over down past it', () => {
    const sheet = box(0, 78, 12, 288, 616, true, { menu: true });
    const toolbar = box(1, 308, 8, 824, 46, false, { bar: true });
    const player = box(2, 1103, 40, 300, 99);

    const offsets = spreadTools([sheet, toolbar, player], { right: 1440, bottom: 892 });

    expect(offsets.get(1)).toEqual({ x: 366 + SPREAD_GAP_PX - 308, y: 0 });
    expect(offsets.get(2)).toEqual({ x: 0, y: 54 + SPREAD_GAP_PX - 40 });
    expect(offsets.has(0)).toBe(false);
  });

  it('draws a toolbar over the menu down as any tool where across would take it out of the table, and any other tool down past the menu', () => {
    const sheet = box(0, 78, 12, 288, 616, true, { menu: true });

    const narrow = spreadTools([sheet, box(1, 100, 8, 824, 46, false, { bar: true })], { right: 900, bottom: 892 });
    const widget = spreadTools([sheet, box(1, 300, 100, 200, 60)], { right: 1440, bottom: 892 });

    expect(narrow.get(1)).toEqual({ x: 0, y: 628 + SPREAD_GAP_PX - 8 });
    expect(widget.get(1)).toEqual({ x: 0, y: 628 + SPREAD_GAP_PX - 100 });
  });

  it('moves no toolbar for a panel it comes over, which makes way for it instead, and any other tool past the panel', () => {
    const panel = box(-1, 300, 30, 420, 300, true, { panel: true });

    const offsets = spreadTools(
      [panel, box(1, 100, 8, 824, 46, false, { bar: true }), box(2, 400, 20, 100, 40)],
      range
    );

    expect(offsets.has(1)).toBe(false);
    expect(offsets.get(2)).toEqual({ x: 0, y: 330 + SPREAD_GAP_PX - 20 });
  });

  it('draws a tool no place clear of the panels is left for past the bars of the panels, over their bodies rather than over another tool', () => {
    const toolbar = box(0, 374, 8, 824, 46, true, { bar: true });
    const connection = box(-1, 384, 64, 420, 168, true, { panel: true });
    const chat = box(-2, 384, 240, 640, 460, true, { panel: true });
    const banner = box(1, 379, 12, 522, 59);

    const offsets = spreadTools([toolbar, connection, chat, banner], { right: 1280, bottom: 712 });

    expect(offsets.get(1)).toEqual({ x: 0, y: 64 + PANEL_BAR_PX + SPREAD_GAP_PX - 12 });
  });

  it('leaves a tool where it stands where no place is left for it past the bars of the panels either', () => {
    const toolbar = box(0, 374, 8, 824, 46, true, { bar: true });
    const tall = box(2, 300, 62, 700, 640, true);
    const panel = box(-1, 384, 64, 420, 168, true, { panel: true });

    const offsets = spreadTools([toolbar, tall, panel, box(1, 379, 12, 522, 59)], { right: 1280, bottom: 712 });

    expect(offsets.has(1)).toBe(false);
  });

  it('draws a tool that may be drawn shorter as high as the room left below, and leaves it where that is less than its least', () => {
    const clock = box(0, 1000, 160, 240, 100, true);
    const dock = (least: number) => box(1, 1100, 232, 136, 480, false, { least });

    const roomy = spreadTools([clock, dock(160)], { right: 1280, bottom: 712 });
    const cramped = spreadTools([clock, dock(500)], { right: 1280, bottom: 712 });

    expect(roomy.get(1)).toEqual({ x: 0, y: 260 + SPREAD_GAP_PX - 232, height: 712 - SPREAD_GAP_PX - 268 });
    expect(cramped.has(1)).toBe(false);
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
