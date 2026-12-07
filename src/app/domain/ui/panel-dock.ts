import { clamp } from '@axe/core/util/clamp';

/** The narrowest a column of docked panels is drawn, in px. */
export const DOCK_COLUMN_LEAST_PX = 200;

/** The narrowest the table is left between the docked columns, in px. */
export const DOCK_TABLE_LEAST_PX = 360;

/** The lowest either half of a column shared by two panels is drawn, in px. */
export const DOCK_SLOT_LEAST_PX = 120;

/** The narrowest screen panels are docked on, in px: on a narrower one no column is drawn. */
export const DOCK_SCREEN_LEAST_PX = 768;

/** How near the left, the right or the bottom edge of the screen a panel has to be let go of to be docked there, in px. */
export const DOCK_EDGE_PX = 16;

/**
 * How near the top edge of the screen a panel has to be let go of to be docked there, in px: nearer
 * than at the other edges, as a panel carried by the middle of its bar to the top of the screen has
 * the pointer half its bar down, and is only moved there rather than docked.
 */
export const DOCK_TOP_EDGE_PX = 4;

/** The lowest a panel docked at the top or the bottom is drawn, in px, unless it is folded to its bar. */
export const DOCK_BAND_LEAST_PX = 120;

/** The lowest the table is left between the panels docked at the top and the bottom, in px. */
export const DOCK_TABLE_LEAST_HEIGHT_PX = 240;

/** How far a docked panel's title bar is drawn from where it was taken hold of before the panel comes away, in px. */
export const UNDOCK_PULL_PX = 6;

/** How many panels a column holds at the most, one above the other. */
export const DOCK_COLUMN_MOST = 2;

/** How many panels the top and the bottom hold, each: one, which a second joins as a tab. */
export const DOCK_BAND_MOST = 1;

/** How high a docked panel folded to its bar is drawn, in px: its title bar. */
export const DOCK_FOLDED_PX = 28;

/**
 * An edge of the screen panels are docked at: a column at the left or the right, running the whole
 * height of the screen, or a band at the top or the bottom, between the columns.
 */
export type DockSide = 'left' | 'right' | 'top' | 'bottom';

/** The edges a column stands at, the left first. */
export type DockColumnSide = 'left' | 'right';

/** The edges a band stands at, the top first. */
export type DockBandSide = 'top' | 'bottom';

/** The edges of the screen, the columns first. */
export const DOCK_SIDES: readonly DockSide[] = ['left', 'right', 'top', 'bottom'];

/** The edges a column stands at. */
export const DOCK_COLUMN_SIDES: readonly DockColumnSide[] = ['left', 'right'];

/** The edges a band stands at. */
export const DOCK_BAND_SIDES: readonly DockBandSide[] = ['top', 'bottom'];

/** Whether a value names an edge of the screen. */
export function isDockSide(value: unknown): value is DockSide {
  return value === 'left' || value === 'right' || value === 'top' || value === 'bottom';
}

/** Whether an edge is the top or the bottom, where a band of one panel stands, rather than a column. */
export function isDockBand(side: DockSide): side is DockBandSide {
  return side === 'top' || side === 'bottom';
}

/** How many panels the edge holds at the most: two in a column, one in a band. */
export function dockMostAt(side: DockSide): number {
  return isDockBand(side) ? DOCK_BAND_MOST : DOCK_COLUMN_MOST;
}

/** How wide a column, or how high a band, is drawn at the least at an edge where a panel stands. */
export function dockLeastAt(side: DockSide): number {
  return isDockBand(side) ? DOCK_BAND_LEAST_PX : DOCK_COLUMN_LEAST_PX;
}

/**
 * What stands at a place of an edge, as its column or band draws it: a panel, folded to its bar
 * (`true`) or not (`false`), or a tool, such as a toolbar or a clock, given as the height it is laid
 * out at across its column or band, in px, which it is drawn as high as.
 */
export type DockSlot = boolean | number;

/** Whether what stands at a place of an edge is a tool, drawn as high as it is laid out, rather than a panel. */
export function isDockTool(slot: DockSlot): slot is number {
  return typeof slot === 'number';
}

/**
 * How wide each column and how high each band is drawn at the least, of the columns and the bands
 * asked for: as `dockLeastAt` says at an edge where a panel stands, and as asked at one where only
 * tools stand, which keep the size they are laid out at.
 */
export function dockLeasts(asked: DockColumns, holdsPanel: (side: DockSide) => boolean): DockColumns {
  const least = (side: DockSide) => (holdsPanel(side) ? dockLeastAt(side) : Math.max(0, asked[side]));
  return { left: least('left'), right: least('right'), top: least('top'), bottom: least('bottom') };
}

/** The least of each column and band where panels stand at every edge. */
export const PANEL_DOCK_LEASTS: DockColumns = Object.freeze({
  left: DOCK_COLUMN_LEAST_PX,
  right: DOCK_COLUMN_LEAST_PX,
  top: DOCK_BAND_LEAST_PX,
  bottom: DOCK_BAND_LEAST_PX,
});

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

/** How much of the height of a column shared by two panels the upper is given, at each column, from 0 to 1. */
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

/**
 * How much of the screen the panels docked at each edge take, in px; 0 for none: how wide the columns
 * at the left and the right are, and how high the bands at the top and the bottom.
 */
export interface DockColumns {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** No panel docked at any edge. */
export const NO_DOCK_COLUMNS: DockColumns = Object.freeze({ left: 0, right: 0, top: 0, bottom: 0 });

/** How much of the screen the panels docked at an edge take, of a set of columns and bands. */
export function columnWidthAt(columns: DockColumns, side: DockSide): number {
  return columns[side];
}

/** A set of columns and bands with the one at an edge made to take this much. */
export function withColumnWidth(columns: DockColumns, side: DockSide, width: number): DockColumns {
  return { ...columns, [side]: width };
}

/** Which bands are folded to their bars, which they are drawn as high as. */
export interface FoldedBands {
  readonly top: boolean;
  readonly bottom: boolean;
}

/** No band folded. */
export const NO_FOLDED_BANDS: FoldedBands = Object.freeze({ top: false, bottom: false });

/**
 * Which edge a panel let go of with the pointer here, on a screen of this size, would be docked at:
 * the left or the right where the pointer is within `DOCK_EDGE_PX` of it, which wins in a corner;
 * the top within `DOCK_TOP_EDGE_PX` of it, and the bottom within `DOCK_EDGE_PX`; none elsewhere. The
 * top and the bottom are looked at only where the height and the point down it are given.
 */
export function dockSideAt(x: number, screenWidth: number, y = Number.NaN, screenHeight = 0): DockSide | null {
  if (!(screenWidth > 0) || !Number.isFinite(x)) return null;
  if (x <= DOCK_EDGE_PX) return 'left';
  if (x >= screenWidth - DOCK_EDGE_PX) return 'right';
  if (!(screenHeight > 0) || !Number.isFinite(y)) return null;
  if (y <= DOCK_TOP_EDGE_PX) return 'top';
  if (y >= screenHeight - DOCK_EDGE_PX) return 'bottom';
  return null;
}

/**
 * The box what stands at a place of the column at a side is drawn in, beside a table these columns
 * are drawn at. `slots` says what the column holds, from the top (see `DockSlot`). A panel alone in
 * its column is drawn down the whole height of it; two share it by the upper one's share (see
 * `dockSlotHeights`); a tool is drawn as high as it is laid out, at the top of the column where it
 * stands alone. None where the column is not drawn.
 */
export function dockSlotBox(
  at: DockPlace,
  slots: readonly DockSlot[],
  columns: DockColumns,
  screen: { readonly width: number; readonly height: number },
  upperShare = 0.5
): DockBox | null {
  const width = columnWidthAt(columns, at.side);
  if (!(width > 0)) return null;
  if (isDockBand(at.side)) {
    const across = Math.max(0, screen.width - columns.left - columns.right);
    return { left: columns.left, top: at.side === 'top' ? 0 : screen.height - width, width: across, height: width };
  }
  const left = at.side === 'left' ? 0 : screen.width - width;
  if (slots.length < 2) {
    const alone = slots[0] ?? false;
    return { left, top: 0, width, height: isDockTool(alone) ? toolHeightIn(alone, screen.height) : screen.height };
  }
  const [upper, lower] = dockSlotHeights(slots, upperShare, screen.height);
  return at.place === 0 ? { left, top: 0, width, height: upper } : { left, top: upper, width, height: lower };
}

/**
 * How high the upper and the lower of two things standing in a column this high are drawn: two
 * panels as `dockColumnHeights` shares them, a tool as high as it is laid out and a panel beside it
 * the rest of the column, or as high as its bar where it is folded, and two tools each as high as
 * it is laid out, one under the other.
 */
export function dockSlotHeights(
  slots: readonly DockSlot[],
  upperShare: number,
  height: number
): readonly [number, number] {
  const [upper = false, lower = false] = slots;
  if (!isDockTool(upper) && !isDockTool(lower)) return dockColumnHeights(upperShare, height, upper, lower);
  const room = Math.max(0, height);
  const rest = (slot: boolean, of: number) => (slot ? Math.min(DOCK_FOLDED_PX, of) : of);
  if (isDockTool(upper)) {
    const top = toolHeightIn(upper, room);
    return [top, isDockTool(lower) ? toolHeightIn(lower, room - top) : rest(lower, room - top)];
  }
  const bottom = toolHeightIn(lower as number, room);
  return [rest(upper, room - bottom), bottom];
}

/** How high a tool laid out this high is drawn in this much room: as high as it is, within the room. */
function toolHeightIn(height: number, room: number): number {
  return clamp(Number.isFinite(height) ? Math.round(height) : 0, 0, Math.max(0, room));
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
  const side = dockSideAt(at.x, screen.width, at.y, screen.height);
  if (!side) return null;
  if (docked < 1) return { side, place: 0, join: false };
  if (isDockBand(side)) return { side, place: 0, join: true };
  if (docked < DOCK_COLUMN_MOST) return { side, place: at.y < screen.height / 2 ? 0 : 1, join: false };
  return { side, place: at.y < upperHeight ? 0 : 1, join: true };
}

/**
 * The order a panel docked at a place of a column is given, beside the panels standing there in
 * these orders: the first of a column whatever the place, above the one standing there for the
 * upper place and under it otherwise. None where the column holds as many panels as it may.
 */
export function dockOrderFor(place: number, orders: readonly number[], most = DOCK_COLUMN_MOST): number | null {
  if (orders.length >= most) return null;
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

/** The share of a column kept at a side, of the shares of both; even for a band, which one panel fills. */
export function shareAt(shares: DockShares, side: DockSide): number {
  if (isDockBand(side)) return 0.5;
  return side === 'left' ? shares.left : shares.right;
}

/** The shares of both columns, with the one at a side made this; a band has none to change. */
export function withShare(shares: DockShares, side: DockSide, share: number): DockShares {
  if (isDockBand(side)) return shares;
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

/**
 * How high the band at the top or the bottom is made by its edge, the one beside the table, dragged
 * this far down a screen this high: no lower than a band is drawn, and leaving the table its least
 * height beside the band at the other edge.
 */
export function draggedBandHeight(side: DockBandSide, y: number, screenHeight: number, otherHeight: number): number {
  const wanted = side === 'top' ? y : screenHeight - y;
  const most = Math.max(DOCK_BAND_LEAST_PX, screenHeight - DOCK_TABLE_LEAST_HEIGHT_PX - Math.max(0, otherHeight));
  return Number.isFinite(wanted) ? clamp(Math.round(wanted), DOCK_BAND_LEAST_PX, most) : DOCK_BAND_LEAST_PX;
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
 * The part of the screen the table is drawn in, on the page, in px: between the columns of docked
 * panels at the sides, and between the bands docked at the top and the bottom.
 */
export interface TableRange {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
}

/** Whether two sets of columns and bands are drawn the same. */
export function sameDockColumns(a: DockColumns, b: DockColumns): boolean {
  return a.left === b.left && a.right === b.right && a.top === b.top && a.bottom === b.bottom;
}

/** Whether any column or band is drawn. */
export function hasDockColumns(columns: DockColumns): boolean {
  return columns.left > 0 || columns.right > 0 || columns.top > 0 || columns.bottom > 0;
}

/**
 * How wide a column is made for a panel docked at the width it had, on a screen this wide: no
 * narrower than a column is drawn, and no wider than half the screen.
 */
export function dockColumnWidthOf(width: number, screenWidth: number): number {
  const most = Math.max(DOCK_COLUMN_LEAST_PX, Math.floor(screenWidth / 2));
  return Number.isFinite(width) ? clamp(Math.round(width), DOCK_COLUMN_LEAST_PX, most) : DOCK_COLUMN_LEAST_PX;
}

/**
 * How high a band is made for a panel docked at the top or the bottom at the height it had, on a
 * screen this high: no lower than a band is drawn, and no higher than half the screen.
 */
export function dockBandHeightOf(height: number, screenHeight: number): number {
  const most = Math.max(DOCK_BAND_LEAST_PX, Math.floor(screenHeight / 2));
  return Number.isFinite(height) ? clamp(Math.round(height), DOCK_BAND_LEAST_PX, most) : DOCK_BAND_LEAST_PX;
}

/**
 * Whether a band may be opened at an edge of a screen this high, beside a band at the other edge this
 * high: where both, the new one at least `least` high, still leave the table its least height. A
 * band for a panel is at least as high as a band is drawn; one for a tool as high as the tool.
 */
export function bandRoomFor(screenHeight: number, otherHeight: number, least = DOCK_BAND_LEAST_PX): boolean {
  return screenHeight - DOCK_TABLE_LEAST_HEIGHT_PX - Math.max(0, otherHeight) >= least;
}

/** A column or band asked for, at least `least`, or 0 for none. */
function askedAtLeast(width: number, least: number): number {
  return Number.isFinite(width) && width > 0 ? Math.max(least, width) : 0;
}

/**
 * How wide the columns asked for are drawn on a screen this wide.
 *
 * Each keeps its width while the table keeps its least width between them. On a screen too narrow
 * for that they shrink together, keeping the share each has of what they take, until one is as
 * narrow as `least` lets it be; the other then gives up the rest. A screen narrower than docking is
 * offered on draws no column. `least` is where panels stand at every edge unless told otherwise
 * (see `dockLeasts`).
 */
export function fitDockColumns(
  asked: DockColumns,
  screenWidth: number,
  screenHeight = Number.POSITIVE_INFINITY,
  folded: FoldedBands = NO_FOLDED_BANDS,
  least: DockColumns = PANEL_DOCK_LEASTS
): DockColumns {
  if (!(screenWidth >= DOCK_SCREEN_LEAST_PX)) return NO_DOCK_COLUMNS;
  return { ...fitColumns(asked, screenWidth, least), ...fitBands(asked, screenHeight, folded, least) };
}

function fitColumns(asked: DockColumns, screenWidth: number, least: DockColumns): { left: number; right: number } {
  const left = askedAtLeast(asked.left, least.left);
  const right = askedAtLeast(asked.right, least.right);
  const room = screenWidth - DOCK_TABLE_LEAST_PX;
  if (left + right <= room) return { left, right };
  if (left === 0) return { left: 0, right: Math.max(least.right, room) };
  if (right === 0) return { left: Math.max(least.left, room), right: 0 };
  const shared = clamp(
    Math.round((left / (left + right)) * room),
    least.left,
    Math.max(least.left, room - least.right)
  );
  return { left: shared, right: Math.max(least.right, room - shared) };
}

/**
 * How high the bands asked for are drawn on a screen this high: a band folded to its bar as high as
 * the bar, and each other one at its height while the table keeps its least height between them. On
 * a screen too low for that they shrink together, keeping the share each has of what they take, but
 * none lower than a band is drawn, the table then given what is left.
 */
function fitBands(
  asked: DockColumns,
  screenHeight: number,
  folded: FoldedBands,
  least: DockColumns
): { top: number; bottom: number } {
  const bar = (side: DockBandSide) => (asked[side] > 0 && folded[side] ? DOCK_FOLDED_PX : 0);
  const open = (side: DockBandSide) => (bar(side) > 0 ? 0 : askedAtLeast(asked[side], least[side]));
  const top = open('top');
  const bottom = open('bottom');
  const room = screenHeight - DOCK_TABLE_LEAST_HEIGHT_PX - bar('top') - bar('bottom');
  if (!Number.isFinite(screenHeight) || top + bottom <= room) {
    return { top: top || bar('top'), bottom: bottom || bar('bottom') };
  }
  const shrunk = (side: DockBandSide, height: number) =>
    height > 0 ? Math.max(least[side], Math.floor((height / (top + bottom)) * Math.max(0, room))) : 0;
  return { top: shrunk('top', top) || bar('top'), bottom: shrunk('bottom', bottom) || bar('bottom') };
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
 * The columns run the whole height of the screen; the bands at the top and the bottom are kept off
 * by `keptDown`.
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
  const bottom = screen.height - columns.bottom;
  return {
    left: columns.left,
    top: columns.top,
    right,
    bottom,
    width: right - columns.left,
    height: bottom - columns.top,
  };
}

/**
 * Where down the page a box this high stands, from where it was put, kept off the bands docked at the
 * top and the bottom: `gap` in from their edge where it reached over one, and where it was otherwise.
 */
export function keptDown(top: number, height: number, range: TableRange, gap: number): number {
  if (top < range.top) return range.top + gap;
  if (top + height > range.bottom) return Math.max(range.top + gap, range.bottom - height - gap);
  return top;
}
