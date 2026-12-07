import { clamp } from '@axe/core/util/clamp';

/** The narrowest a column of docked panels is drawn, in px. */
export const DOCK_COLUMN_LEAST_PX = 200;

/** The narrowest the table is left between the docked columns, in px. */
export const DOCK_TABLE_LEAST_PX = 360;

/** The lowest either half of a column shared by two panels is drawn, in px. */
export const DOCK_SLOT_LEAST_PX = 120;

/** The narrowest screen panels are docked on, in px: on a narrower one no column is drawn. */
export const DOCK_SCREEN_LEAST_PX = 768;

/** How near the left or the right edge of the screen a panel has to be let go of to be docked there, in px. */
export const DOCK_EDGE_PX = 16;

/** How far a docked panel's title bar is drawn from where it was taken hold of before the panel comes away, in px. */
export const UNDOCK_PULL_PX = 6;

/** How many panels a column holds at the most, one above the other. */
export const DOCK_COLUMN_MOST = 2;

/** How high a docked panel folded to its bar is drawn, in px: its title bar. */
export const DOCK_FOLDED_PX = 28;

/** A side of the screen a column of docked panels stands at. */
export type DockSide = 'left' | 'right';

/** Both sides of the screen, the left first. */
export const DOCK_SIDES: readonly DockSide[] = ['left', 'right'];

/** Whether a value names a side of the screen. */
export function isDockSide(value: unknown): value is DockSide {
  return value === 'left' || value === 'right';
}

/**
 * Where a panel is docked: the side, and where it stands in the column there. The column draws the
 * panels docked at a side from the top in the order of `order`, so one docked over another is given
 * a lower one than it (see `dockOrderFor`), and one alone in its column fills it whatever its order.
 */
export interface DockSpot {
  readonly side: DockSide;
  readonly order: number;
}

/** A place in a column: the side, and how far down the column, counted from the top. */
export interface DockPlace {
  readonly side: DockSide;
  readonly place: number;
}

/**
 * Where a panel let go of near an edge goes: into a place of the column there, or, where the column
 * holds as many panels as it may, into the panel standing at that place, as a tab.
 */
export interface DockLanding extends DockPlace {
  readonly join: boolean;
}

/** How much of the height of a column shared by two panels the upper is given, at each side, from 0 to 1. */
export interface DockShares {
  readonly left: number;
  readonly right: number;
}

/** Each column shared evenly. */
export const EVEN_DOCK_SHARES: DockShares = Object.freeze({ left: 0.5, right: 0.5 });

/** A box on the page, in px. */
export interface DockBox {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** A panel docked, as the frame it stands in keeps it: where, and the box it stood at before, floating. */
export interface PanelDocking {
  readonly spot: DockSpot;
  readonly before: DockBox;
}

/** How wide the columns of docked panels are at the left and the right of the screen, in px; 0 for none. */
export interface DockColumns {
  readonly left: number;
  readonly right: number;
}

/** No panel docked at either side. */
export const NO_DOCK_COLUMNS: DockColumns = Object.freeze({ left: 0, right: 0 });

/** How wide the column at a side is, of a set of columns. */
export function columnWidthAt(columns: DockColumns, side: DockSide): number {
  return side === 'left' ? columns.left : columns.right;
}

/** A set of columns with the one at a side made this wide. */
export function withColumnWidth(columns: DockColumns, side: DockSide, width: number): DockColumns {
  return side === 'left' ? { left: width, right: columns.right } : { left: columns.left, right: width };
}

/**
 * Which side a panel let go of with the pointer this far across a screen this wide would be docked
 * at: one whose edge the pointer is within `DOCK_EDGE_PX` of, and none elsewhere.
 */
export function dockSideAt(x: number, screenWidth: number): DockSide | null {
  if (!(screenWidth > 0) || !Number.isFinite(x)) return null;
  if (x <= DOCK_EDGE_PX) return 'left';
  if (x >= screenWidth - DOCK_EDGE_PX) return 'right';
  return null;
}

/**
 * The box the panel at a place of the column at a side is drawn in, beside a table these columns
 * are drawn at. `folded` says of each panel the column holds, from the top, whether it is folded to
 * its bar. A panel alone in its column is drawn down the whole height of it; two share it by the
 * upper one's share (see `dockColumnHeights`). None where the column is not drawn.
 */
export function dockSlotBox(
  at: DockPlace,
  folded: readonly boolean[],
  columns: DockColumns,
  screen: { readonly width: number; readonly height: number },
  upperShare = 0.5
): DockBox | null {
  const width = columnWidthAt(columns, at.side);
  if (!(width > 0)) return null;
  const left = at.side === 'left' ? 0 : screen.width - width;
  if (folded.length < 2) return { left, top: 0, width, height: screen.height };
  const [upper, lower] = dockColumnHeights(upperShare, screen.height, folded[0] === true, folded[1] === true);
  return at.place === 0 ? { left, top: 0, width, height: upper } : { left, top: upper, width, height: lower };
}

/**
 * How high the upper and the lower panel of a column shared by two are drawn, in a column this high:
 * by the upper one's share where neither is folded (see `splitDockColumn`), and otherwise the one
 * folded as high as its bar and the other the rest of the column. Two folded are drawn as their two
 * bars, one under the other.
 */
export function dockColumnHeights(
  upperShare: number,
  height: number,
  upperFolded: boolean,
  lowerFolded: boolean
): readonly [number, number] {
  if (!upperFolded && !lowerFolded) return splitDockColumn(upperShare, height);
  const bar = Math.min(DOCK_FOLDED_PX, Math.max(0, height));
  const rest = Math.max(0, height - bar);
  if (upperFolded && lowerFolded) return [bar, Math.min(bar, rest)];
  return upperFolded ? [bar, rest] : [rest, bar];
}

/**
 * Where a panel let go of at a point of a screen of this size would land, beside a column at the
 * side whose edge the point is near (see `dockSideAt`) that holds `docked` panels, the upper of
 * them drawn `upperHeight` high. Into an empty column, it takes the whole of it; beside one panel,
 * the half of the screen the point is in, the upper or the lower; and where the column holds as
 * many as it may, it goes into the panel drawn under the point, as a tab. None away from an edge.
 */
export function dockLandingAt(
  at: { readonly x: number; readonly y: number },
  screen: { readonly width: number; readonly height: number },
  docked: number,
  upperHeight: number
): DockLanding | null {
  const side = dockSideAt(at.x, screen.width);
  if (!side) return null;
  if (docked < 1) return { side, place: 0, join: false };
  if (docked < DOCK_COLUMN_MOST) return { side, place: at.y < screen.height / 2 ? 0 : 1, join: false };
  return { side, place: at.y < upperHeight ? 0 : 1, join: true };
}

/**
 * The order a panel docked at a place of a column is given, beside the panels standing there in
 * these orders: the first of a column whatever the place, above the one standing there for the
 * upper place and under it otherwise. None where the column holds as many panels as it may.
 */
export function dockOrderFor(place: number, orders: readonly number[]): number | null {
  if (orders.length >= DOCK_COLUMN_MOST) return null;
  if (orders.length < 1) return 0;
  return place <= 0 ? Math.min(...orders) - 1 : Math.max(...orders) + 1;
}

/**
 * The share of a column the upper of two panels is given by the line between them dragged this far
 * down a screen this high: neither half lower than a half is drawn. Even on a screen too low for
 * two such halves, or for a point at no place.
 */
export function draggedUpperShare(y: number, height: number): number {
  if (!(height >= DOCK_SLOT_LEAST_PX * 2) || !Number.isFinite(y)) return 0.5;
  return clamp(Math.round(y), DOCK_SLOT_LEAST_PX, height - DOCK_SLOT_LEAST_PX) / height;
}

/** The share of a column kept at a side, of the shares of both. */
export function shareAt(shares: DockShares, side: DockSide): number {
  return side === 'left' ? shares.left : shares.right;
}

/** The shares of both columns, with the one at a side made this. */
export function withShare(shares: DockShares, side: DockSide, share: number): DockShares {
  return side === 'left' ? { left: share, right: shares.right } : { left: shares.left, right: share };
}

/**
 * How wide the column at a side is made by its edge, the one beside the table, dragged this far
 * across a screen this wide: no narrower than a column is drawn, and leaving the table its least
 * width beside the column at the other side.
 */
export function draggedColumnWidth(side: DockSide, x: number, screenWidth: number, otherWidth: number): number {
  const wanted = side === 'left' ? x : screenWidth - x;
  const most = Math.max(DOCK_COLUMN_LEAST_PX, screenWidth - DOCK_TABLE_LEAST_PX - Math.max(0, otherWidth));
  return Number.isFinite(wanted) ? clamp(Math.round(wanted), DOCK_COLUMN_LEAST_PX, most) : DOCK_COLUMN_LEAST_PX;
}

/** Whether a docked panel's bar, taken hold of at one point, has been drawn far enough to another to come away. */
export function pulledOff(from: { x: number; y: number }, to: { x: number; y: number }): boolean {
  return Math.hypot(to.x - from.x, to.y - from.y) >= UNDOCK_PULL_PX;
}

/**
 * Where the corner of a panel pulled off its column stands, drawn at this size once it floats, under
 * the pointer that pulls it: the pointer as far across its bar, in proportion, and as far down it as
 * where the docked bar was taken hold of. The size is the one the panel is laid out at, which is not
 * the size it floats at where it is drawn shrunk to its content or folded to its bar. A panel turned
 * by `degrees` clockwise comes away turned, about its middle, so the pointer is on that point of its
 * bar where the turn carries it.
 */
export function pulledOffCorner(
  grip: { x: number; y: number },
  pointer: { x: number; y: number },
  docked: DockBox,
  drawn: { readonly width: number; readonly height: number },
  degrees = 0
): { left: number; top: number } {
  const across = docked.width > 0 ? clamp((grip.x - docked.left) / docked.width, 0, 1) : 0.5;
  const corner = cornerHolding(pointer, { x: across * drawn.width, y: grip.y - docked.top }, drawn, degrees);
  return { left: Math.round(corner.left), top: Math.round(corner.top) };
}

/**
 * Where the corner of a panel of this size stands, as it stands upright, for the point of it `held`
 * from that corner to be under the pointer once the panel is turned by `degrees` clockwise about its
 * middle: where the turn carries that point. Upright, the corner stands as far from the pointer as
 * the point is from the corner.
 */
export function cornerHolding(
  pointer: { x: number; y: number },
  held: { x: number; y: number },
  size: { readonly width: number; readonly height: number },
  degrees = 0
): { left: number; top: number } {
  const half = { x: size.width / 2, y: size.height / 2 };
  const fromMiddle = { x: held.x - half.x, y: held.y - half.y };
  const turn = (degrees * Math.PI) / 180;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  return {
    left: pointer.x - (fromMiddle.x * cos - fromMiddle.y * sin) - half.x,
    top: pointer.y - (fromMiddle.x * sin + fromMiddle.y * cos) - half.y,
  };
}

/**
 * The part of the screen the table is drawn in, on the page, in px: the whole height of the screen,
 * between the columns of docked panels.
 */
export interface TableRange {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
}

/** Whether two sets of columns are drawn the same. */
export function sameDockColumns(a: DockColumns, b: DockColumns): boolean {
  return a.left === b.left && a.right === b.right;
}

/** Whether any column is drawn. */
export function hasDockColumns(columns: DockColumns): boolean {
  return columns.left > 0 || columns.right > 0;
}

/**
 * How wide a column is made for a panel docked at the width it had, on a screen this wide: no
 * narrower than a column is drawn, and no wider than half the screen.
 */
export function dockColumnWidthOf(width: number, screenWidth: number): number {
  const most = Math.max(DOCK_COLUMN_LEAST_PX, Math.floor(screenWidth / 2));
  return Number.isFinite(width) ? clamp(Math.round(width), DOCK_COLUMN_LEAST_PX, most) : DOCK_COLUMN_LEAST_PX;
}

/** A column asked for, as wide as it is drawn at the least, or 0 for none. */
function askedWidth(width: number): number {
  return Number.isFinite(width) && width > 0 ? Math.max(DOCK_COLUMN_LEAST_PX, width) : 0;
}

/**
 * How wide the columns asked for are drawn on a screen this wide.
 *
 * Each keeps its width while the table keeps its least width between them. On a screen too narrow
 * for that they shrink together, keeping the share each has of what they take, until one is as
 * narrow as a column is drawn; the other then gives up the rest. A screen narrower than docking is
 * offered on draws no column.
 */
export function fitDockColumns(asked: DockColumns, screenWidth: number): DockColumns {
  if (!(screenWidth >= DOCK_SCREEN_LEAST_PX)) return NO_DOCK_COLUMNS;
  const left = askedWidth(asked.left);
  const right = askedWidth(asked.right);
  const room = screenWidth - DOCK_TABLE_LEAST_PX;
  if (left + right <= room) return { left, right };
  if (left === 0) return { left: 0, right: room };
  if (right === 0) return { left: room, right: 0 };
  const shared = clamp(Math.round((left / (left + right)) * room), DOCK_COLUMN_LEAST_PX, room - DOCK_COLUMN_LEAST_PX);
  return { left: shared, right: room - shared };
}

/**
 * How high the upper and the lower panel of a column shared by two are drawn, in a column this high:
 * the upper taking the share of it given, from 0 to 1, and neither lower than a half is drawn. A
 * column too low for two such halves is split evenly.
 */
export function splitDockColumn(upperShare: number, height: number): readonly [number, number] {
  if (!(height > 0)) return [0, 0];
  const share = Number.isFinite(upperShare) ? clamp(upperShare, 0, 1) : 0.5;
  const upper =
    height < DOCK_SLOT_LEAST_PX * 2
      ? Math.round(height / 2)
      : clamp(Math.round(share * height), DOCK_SLOT_LEAST_PX, height - DOCK_SLOT_LEAST_PX);
  return [upper, height - upper];
}

/** The middle of the table's part of the screen, on the page. */
export function tableRangeCentre(range: TableRange): { x: number; y: number } {
  return { x: range.left + range.width / 2, y: range.top + range.height / 2 };
}

/**
 * Where across the page a box this wide stands, from where it was put, kept off the panels docked
 * beside the table: `gap` in from their edge where it reached over one, and where it was otherwise.
 * The columns run the whole height of the screen, so nothing is moved up or down for them.
 */
export function keptAcross(left: number, width: number, range: TableRange, gap: number): number {
  if (left < range.left) return range.left + gap;
  if (left + width > range.right) return Math.max(range.left + gap, range.right - width - gap);
  return left;
}

/** The part of a screen of this size the table is drawn in, with these columns docked at its sides. */
export function tableRangeOf(
  screen: { readonly width: number; readonly height: number },
  columns: DockColumns
): TableRange {
  const right = screen.width - columns.right;
  return {
    left: columns.left,
    top: 0,
    right,
    bottom: screen.height,
    width: right - columns.left,
    height: screen.height,
  };
}
