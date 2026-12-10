import type { TableRange } from '@axe/domain/ui/panel-dock';

/** A tool floating over the table, as it stands before it is moved down out of the way of another. */
export interface SpreadBox {
  readonly id: number;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  /**
   * Whether the tool stands where a hand put it, or is the menu: it is never moved, and the others
   * keep out of its way.
   */
  readonly fixed: boolean;
  /**
   * Whether the tool is the menu, its button or its sheet pinned out beside it, which is fixed as
   * well: a toolbar that comes over it is drawn across past it rather than down.
   */
  readonly menu?: boolean;
  /** Whether the tool is a toolbar, drawn across past the menu it comes over (see `menu`). */
  readonly bar?: boolean;
  /**
   * Whether the box is a panel floating over the table, fixed for the tools to keep out of its way
   * but for a toolbar, which is not moved for it: the panel is drawn down below the toolbar instead.
   */
  readonly panel?: boolean;
  /**
   * The least the tool may be drawn high, for one whose content scrolls within it: drawn down to
   * where it reaches below the table's part of the screen, it is drawn as high as the room left
   * there, but never less than this. A tool without it is never drawn shorter.
   */
  readonly least?: number;
}

/** A panel floating over the table, which the tools are drawn out of the way of (see `clearOfPanels`). */
export interface PanelObstacle {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** How far a tool is drawn from where it stands, across and down, in px. */
export interface SpreadShift {
  readonly x: number;
  readonly y: number;
}

/** Where a tool is drawn out of the way of the others: how far from where it stands, and how high where it is drawn shorter. */
export interface SpreadPlace extends SpreadShift {
  readonly height?: number;
}

/** How far down a tool is moved past the one it came over, in px. */
export const SPREAD_GAP_PX = 8;

/** How near one another down the screen the tops of two tools are for them to stand in one row, in px. */
export const SPREAD_ROW_PX = 16;

/**
 * Where each tool that is not fixed is drawn, so that it comes over no fixed tool and no tool placed
 * before it, keyed by its id; a tool left where it stands has none.
 *
 * The tools are placed in the order they stand down the screen, each moved to the gap below the
 * lowest of those it would come over, again until it comes over none. Of tools standing in one row
 * the wider goes first, as a toolbar does before a widget beside it, and then the one further left.
 * A toolbar that comes over the menu is first drawn across, the gap to the right of it, where that
 * leaves it within the table's part of the screen, and only then down past what it still comes over
 * but the panels, which make way for it instead (see `SpreadBox.panel`).
 * A tool that would then reach below the table's part of the screen is drawn as high as the room
 * left there, but for the gap, where it may be drawn shorter and that room is no less than its least (see
 * `SpreadBox.least`). Where no place clear of the panels is left for it, it is placed the same way past
 * the panels' bars alone, over the body of a panel rather than over another tool, so that the bars
 * and buttons of the panels can still be pressed (see `clearOfPanels`); and where no such place is
 * left either, it is left where it stands, over the other.
 */
export function spreadTools(
  boxes: readonly SpreadBox[],
  range: Pick<TableRange, 'right' | 'bottom'>
): Map<number, SpreadPlace> {
  const placed: SpreadBox[] = boxes.filter((box) => box.fixed);
  const moving = inPlacingOrder(boxes.filter((box) => !box.fixed));
  const places = new Map<number, SpreadPlace>();
  for (const box of moving) {
    const left = box.bar ? pastTheMenu(box, placed, range) : box.left;
    const others = placed.filter((other) => !(box.bar && other.panel));
    const { top, height } = placeBelow({ ...box, left }, others, range) ??
      placeBelow({ ...box, left }, others.map(barOfPanel), range) ?? { top: box.top, height: box.height };
    placed.push({ ...box, left, top, height });
    if (left === box.left && top === box.top && height === box.height) continue;
    places.set(box.id, { x: left - box.left, y: top - box.top, ...(height === box.height ? {} : { height }) });
  }
  return places;
}

/**
 * Where down a tool stands clear of `others`, and how high it is drawn there: at the gap below the
 * lowest of those it comes over, again until it comes over none, and drawn shorter where it may be
 * (see `spreadTools`); or none, where that takes it below the table's part of the screen.
 */
function placeBelow(
  box: SpreadBox,
  others: readonly SpreadBox[],
  range: Pick<TableRange, 'bottom'>
): { top: number; height: number } | null {
  let top = box.top;
  for (let guard = 0; guard <= others.length; guard++) {
    const over = others.filter((other) => overlaps({ ...box, top }, other));
    if (over.length === 0) break;
    top = Math.max(...over.map((other) => other.top + other.height)) + SPREAD_GAP_PX;
  }
  let height = box.height;
  const shortened = Math.min(height, range.bottom - SPREAD_GAP_PX - top);
  if (top + height > range.bottom && box.least !== undefined && shortened >= box.least) height = shortened;
  if (top + height > range.bottom || others.some((other) => overlaps({ ...box, top, height }, other))) return null;
  return { top, height };
}

/** The box as a tool keeps out of its way where no room is left past a panel: only the bar of a panel. */
function barOfPanel(box: SpreadBox): SpreadBox {
  return box.panel ? { ...box, height: Math.min(box.height, PANEL_BAR_PX) } : box;
}

/**
 * Where across a toolbar stands clear of the menu it comes over: the gap to the right of it, where
 * that leaves the toolbar the gap from the right of the table's part of the screen, and otherwise
 * where it stands.
 */
function pastTheMenu(bar: SpreadBox, placed: readonly SpreadBox[], range: Pick<TableRange, 'right'>): number {
  const menus = placed.filter((other) => other.menu && overlaps(bar, other));
  if (menus.length === 0) return bar.left;
  const left = Math.max(...menus.map((menu) => menu.left + menu.width)) + SPREAD_GAP_PX;
  return left + bar.width <= range.right - SPREAD_GAP_PX ? left : bar.left;
}

/** How high a panel's bar is, which a tool is never left over where it can be drawn off it, in px. */
export const PANEL_BAR_PX = 28;

/**
 * How far each tool that comes over a panel is drawn from where it stands, so that it hides none of
 * the panels, keyed by its id; a tool clear of the panels has none, and so has a toolbar (`bars`),
 * which the panels make way for instead. The tool is drawn just past the panels it comes over, below
 * them, above them, to their left or to their right, whichever moves it least and leaves it within
 * the table's part of the screen clear of every panel: a gap from them where there is room for one,
 * and touching them where there is not. Where no way clears it, it is drawn down below the bars of
 * the panels it comes over, so that their bars and buttons can be pressed; and where that takes it
 * out of the table's part of the screen or over another bar, it is left where it stands, over the
 * panel, so that it can still be pressed. A tool fixed where a hand put it is drawn out of the way as
 * well: only its drawing moves, and it goes back as the panel goes.
 */
export function clearOfPanels(
  boxes: readonly SpreadBox[],
  panels: readonly PanelObstacle[],
  range: Pick<TableRange, 'left' | 'top' | 'right' | 'bottom'>,
  bars: ReadonlySet<number> = new Set()
): Map<number, SpreadShift> {
  const bands = panels.map((panel) => ({ ...panel, height: Math.min(panel.height, PANEL_BAR_PX) }));
  const shifts = new Map<number, SpreadShift>();
  for (const box of boxes) {
    if (bars.has(box.id)) continue;
    const over = panels.filter((panel) => overlaps(box, panel));
    if (over.length === 0) continue;
    const fits = (shift: SpreadShift, clearOf: readonly PanelObstacle[]) => {
      const moved = { ...box, left: box.left + shift.x, top: box.top + shift.y };
      const inside =
        moved.left >= range.left &&
        moved.top >= range.top &&
        moved.left + moved.width <= range.right &&
        moved.top + moved.height <= range.bottom;
      return inside && !clearOf.some((panel) => overlaps(moved, panel));
    };
    const pastThem = (gap: number): SpreadShift[] => [
      { x: 0, y: Math.max(...over.map((panel) => panel.top + panel.height)) + gap - box.top },
      { x: 0, y: Math.min(...over.map((panel) => panel.top)) - gap - box.height - box.top },
      { x: Math.min(...over.map((panel) => panel.left)) - gap - box.width - box.left, y: 0 },
      { x: Math.max(...over.map((panel) => panel.left + panel.width)) + gap - box.left, y: 0 },
    ];
    const moved = (shift: SpreadShift) => Math.abs(shift.x) + Math.abs(shift.y);
    const clear = [SPREAD_GAP_PX, 0]
      .map((gap) => pastThem(gap).filter((shift) => fits(shift, panels)))
      .find((ways) => ways.length > 0)
      ?.sort((a, b) => moved(a) - moved(b))[0];
    const underBars = {
      x: 0,
      y: Math.max(0, ...over.map((panel) => panel.top + PANEL_BAR_PX + SPREAD_GAP_PX - box.top)),
    };
    const shift = clear ?? (fits(underBars, bands) ? underBars : null);
    if (shift && moved(shift) > 0) shifts.set(box.id, shift);
  }
  return shifts;
}

/**
 * The tools in the order they are moved: row by row down the screen, a row starting at the highest
 * tool not yet in one and taking in those whose tops are within `SPREAD_ROW_PX` below it, and in a
 * row the wider first, then the one further left.
 */
function inPlacingOrder(boxes: readonly SpreadBox[]): SpreadBox[] {
  const down = [...boxes].sort((a, b) => a.top - b.top || a.id - b.id);
  const order: SpreadBox[] = [];
  let at = 0;
  while (at < down.length) {
    const start = down[at].top;
    let end = at;
    while (end < down.length && down[end].top - start <= SPREAD_ROW_PX) end++;
    order.push(...down.slice(at, end).sort((a, b) => b.width - a.width || a.left - b.left || a.id - b.id));
    at = end;
  }
  return order;
}

interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

function overlaps(a: Box, b: Box): boolean {
  return a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;
}
