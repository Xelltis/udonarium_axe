import { clamp } from '@axe/core/util/clamp';

/** The narrowest a column of docked panels is drawn, in px. */
export const DOCK_COLUMN_LEAST_PX = 200;

/**
 * How wide a column of tools alone is drawn at the most until its edge is dragged, in px: a tool wider of
 * itself, as a toolbar is, folds its row to the column rather than have the column take the table and the
 * panels at the other side with it.
 */
export const DOCK_TOOL_COLUMN_MOST_PX = 320;

/**
 * The narrowest the table is left between the docked columns, in px: so that two columns at their
 * least, the gaps round their islands and the table at its least fit the narrowest screen docking is
 * offered on (see `DOCK_SCREEN_LEAST_PX`).
 */
export const DOCK_TABLE_LEAST_PX = 328;

/** The lowest a panel unfolded in a column beside others is drawn, in px. */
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

/** The lowest a panel docked at the top or the bottom is drawn, in px, unless it is folded to its head. */
export const DOCK_BAND_LEAST_PX = 120;

/** The lowest the table is left between the panels docked at the top and the bottom, in px. */
export const DOCK_TABLE_LEAST_HEIGHT_PX = 240;

/** How far a docked panel's title bar is drawn from where it was taken hold of before the panel comes away, in px. */
export const UNDOCK_PULL_PX = 6;

/**
 * The most places along an edge a place written down is read at: a place past it is read as none.
 * An edge holds as many panels and tools as it has room for, and this only keeps out a place no
 * screen could hold.
 */
export const DOCK_PLACE_MOST = 32;

/**
 * How far the island each edge's docked panels and tools stand on is drawn in from the edge of the
 * screen, from the island beside it and from the table, in px: each column and band is drawn as a
 * card of its own, with the table and the page's ground seen round it.
 */
export const DOCK_ISLAND_GAP_PX = 8;

/**
 * How high the head a docked tool is drawn with is in a column, in px: one row over the tool, naming
 * it, which folds it away to that row and opens what may be done with it. A tool with no head of its
 * own, as a toolbar, is drawn with one.
 */
export const DOCK_TOOL_HEAD_PX = 30;

/** How wide the head of a docked tool is in a band at the top or the bottom, in px: standing at the tool's left. */
export const DOCK_TOOL_HEAD_BAND_PX = 124;

/**
 * How high a docked panel folded to its head is drawn in a column, in px: its head, drawn as a
 * docked tool's is (see `DOCK_TOOL_HEAD_PX`).
 */
export const DOCK_FOLDED_PX = DOCK_TOOL_HEAD_PX;

/**
 * How wide a docked panel folded to its head is drawn in a band at the top or the bottom, in px: its
 * head as a card in the band's row of tools, after the tools, naming it, with its buttons beside the
 * name. A name of six full-width letters fits it beside the count of unread lines.
 */
export const DOCK_FOLDED_BAND_PX = 216;

/**
 * How much of an edge the unfolded panels there are given at the least beside the tools there: the
 * tools are folded away for them from the last back till they have it (see `dockToolsToFold`).
 */
export const DOCK_PANEL_ROOM_SHARE = 0.5;

/**
 * How high the row of tools of a band at the top or the bottom is drawn at the least where a panel
 * folded to its head stands in it, in px: as high as the head needs (see `DOCK_FOLDED_BAND_PX`). A band
 * whose panels are all folded is drawn as high as that row.
 */
export const DOCK_TOOL_ROW_LEAST_PX = 40;

/**
 * An edge of the screen panels are docked at: a column at the left or the right, running from the top
 * of the screen down to the band at the foot, the band at the foot across the whole screen, or the
 * band at the top between the columns (see `dockEdgeBox`).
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

/** Whether an edge is the top or the bottom, where a band stands, rather than a column. */
export function isDockBand(side: DockSide): side is DockBandSide {
  return side === 'top' || side === 'bottom';
}

/** How wide a column, or how high a band, is drawn at the least at an edge where a panel stands. */
export function dockLeastAt(side: DockSide): number {
  return isDockBand(side) ? DOCK_BAND_LEAST_PX : DOCK_COLUMN_LEAST_PX;
}

/**
 * What stands at a place of an edge, as its column or band draws it: a panel, folded to its head
 * (`true`) or not (`false`), or a tool, such as a toolbar or a clock, given as how far along the
 * edge it is laid out, in px: its height in a column, and its width in a band.
 */
export type DockSlot = boolean | number;

/** Whether what stands at a place of an edge is a tool, drawn at the size it is laid out, rather than a panel. */
export function isDockTool(slot: DockSlot): slot is number {
  return typeof slot === 'number';
}

/**
 * How wide each column and how high each band is drawn at the least, of the columns and the bands
 * asked for: as `dockLeastAt` says at an edge where a panel stands, a band with its row of tools over
 * or under that (see `DockBandRows`), and as asked at one where only tools stand, which keep the size
 * they are laid out at.
 */
export function dockLeasts(
  asked: DockColumns,
  holdsPanel: (side: DockSide) => boolean,
  rows: DockBandRows = NO_BAND_ROWS
): DockColumns {
  const least = (side: DockSide) => {
    if (!holdsPanel(side)) return Math.max(0, asked[side]);
    return isDockBand(side) ? dockLeastAt(side) + rows[side] : dockLeastAt(side);
  };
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
 * Where a panel is docked: the side, and where it stands along the edge there. The edge draws what
 * is docked at it from the top of a column or the left of a band in the order of `order`, so one
 * docked before another is given a lower one than it (see `dockOrderAt`).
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

/**
 * How the unfolded panels at each edge share what of it the tools and the folded panels leave them:
 * each one's share, from the top of a column or the left of a band, the shares of an edge adding up
 * to 1. An edge whose shares are not one for each unfolded panel there is shared evenly.
 */
export interface DockShares {
  readonly left: readonly number[];
  readonly right: readonly number[];
  readonly top: readonly number[];
  readonly bottom: readonly number[];
}

/** Each edge shared evenly. */
export const EVEN_DOCK_SHARES: DockShares = Object.freeze({ left: [], right: [], top: [], bottom: [] });

/** The shares kept at an edge, of those of every edge. */
export function sharesAt(shares: DockShares, side: DockSide): readonly number[] {
  return shares[side];
}

/** The shares of every edge, with the ones at an edge made these. */
export function withShares(shares: DockShares, side: DockSide, kept: readonly number[]): DockShares {
  return { ...shares, [side]: kept };
}

/**
 * The shares `count` unfolded panels are given of these kept: as kept, made to add up to 1, where
 * they are as many numbers above 0; evenly otherwise, as for a panel come or gone since.
 */
export function dockSharesOf(kept: readonly number[], count: number): number[] {
  if (count < 1) return [];
  const readable = kept.length === count && kept.every((share) => Number.isFinite(share) && share > 0);
  if (!readable) return Array.from({ length: count }, () => 1 / count);
  const whole = kept.reduce((sum, share) => sum + share, 0);
  return kept.map((share) => share / whole);
}

/**
 * The shares written down as they were, of what was kept as a list of shares or, as a version that
 * docked two panels to a column at the most wrote it, as the share of the upper of two: a list read
 * where every one of it is a number above 0, a share of the upper read as itself and the rest, and
 * nothing, read as even, otherwise.
 */
export function readDockShares(shares: unknown, upperShare?: unknown): number[] {
  if (Array.isArray(shares) && shares.length > 0 && shares.length <= DOCK_PLACE_MOST) {
    if (shares.every((share) => typeof share === 'number' && Number.isFinite(share) && share > 0)) {
      return dockSharesOf(shares as number[], shares.length);
    }
  }
  if (typeof upperShare === 'number' && Number.isFinite(upperShare)) {
    const upper = clamp(upperShare, 0.01, 0.99);
    return [upper, 1 - upper];
  }
  return [];
}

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
  /**
   * How high the strip under the table is, between the columns and over the band at the foot: a part of
   * a docked panel that stands there to leave the panel its height, as the palettes of a docked chat do.
   * Absent where none stands. It takes from the table alone.
   */
  readonly under?: number;
}

/** No panel docked at any edge. */
export const NO_DOCK_COLUMNS: DockColumns = Object.freeze({ left: 0, right: 0, top: 0, bottom: 0 });

/** How much of the screen the panels docked at an edge take, of a set of columns and bands. */
export function columnWidthAt(columns: DockColumns, side: DockSide): number {
  return columns[side];
}

/**
 * How much of the screen the edge at each side takes from the table, in px: its column or its band
 * with the gap at either side of it (see `DOCK_ISLAND_GAP_PX`), and none where none is drawn.
 */
export function dockInsetsOf(columns: DockColumns): DockColumns {
  const inset = (thick: number) => (thick > 0 ? thick + 2 * DOCK_ISLAND_GAP_PX : 0);
  return {
    left: inset(columns.left),
    right: inset(columns.right),
    top: inset(columns.top),
    bottom: inset(columns.bottom),
  };
}

/**
 * How much of the screen the table is kept from at each side, in px: what the edges take of it (see
 * `dockInsetsOf`), and at the foot the strip under it as well, with the gap over it.
 */
export function tableInsetsOf(columns: DockColumns): DockColumns {
  const insets = dockInsetsOf(columns);
  const under = columns.under ?? 0;
  if (under <= 0) return insets;
  return { ...insets, bottom: (insets.bottom || DOCK_ISLAND_GAP_PX) + under + DOCK_ISLAND_GAP_PX };
}

/**
 * How high the strip under the table is drawn on a screen this high: as asked, as far as the table keeps
 * its least height over it, and no lower than a band is drawn. 0 for none asked for.
 */
export function tableStripHeightOf(asked: number, screenHeight: number, columns: DockColumns): number {
  if (!(asked > 0)) return 0;
  const { top, bottom } = dockInsetsOf(columns);
  const foot = bottom || DOCK_ISLAND_GAP_PX;
  const most = screenHeight - top - foot - DOCK_ISLAND_GAP_PX - DOCK_TABLE_LEAST_HEIGHT_PX;
  return Math.round(clamp(asked, DOCK_BAND_LEAST_PX, Math.max(DOCK_BAND_LEAST_PX, most)));
}

/** Where the strip under the table stands, a gap in from what is round it: across the table's part of the screen. */
export function tableStripBox(
  screen: { readonly width: number; readonly height: number },
  columns: DockColumns
): DockBox {
  const { left, right } = dockInsetsOf(columns);
  const from = left || DOCK_ISLAND_GAP_PX;
  const height = columns.under ?? 0;
  const foot = tableInsetsOf(columns).bottom - height - DOCK_ISLAND_GAP_PX;
  return {
    left: from,
    top: screen.height - foot - height,
    width: screen.width - from - (right || DOCK_ISLAND_GAP_PX),
    height,
  };
}

/** A set of columns and bands with the one at an edge made to take this much. */
export function withColumnWidth(columns: DockColumns, side: DockSide, width: number): DockColumns {
  return { ...columns, [side]: width };
}

/**
 * How high each band at the top and the bottom is drawn folded, every panel in it folded to its head:
 * as high as a head standing alone needs, or as the highest tool standing beside the heads; 0 for one
 * that is not folded.
 */
export interface FoldedBands {
  readonly top: number;
  readonly bottom: number;
}

/** No band folded. */
export const NO_FOLDED_BANDS: FoldedBands = Object.freeze({ top: 0, bottom: 0 });

/**
 * How high the row of tools of each band at the top and the bottom is drawn beside the row of its
 * unfolded panels, in px: the tools and the panels folded to their heads stand in that row, at the
 * band's outer edge, and the unfolded panels in the other, by the table, so that a panel docked there
 * takes nothing from the tools and the tools nothing from it. 0 for a band with no such row: one with
 * no unfolded panel, which is all one row, or one with nothing beside its unfolded panels.
 */
export interface DockBandRows {
  readonly top: number;
  readonly bottom: number;
}

/** No band with a row of tools beside its panels. */
export const NO_BAND_ROWS: DockBandRows = Object.freeze({ top: 0, bottom: 0 });

/**
 * How wide a column, or how high a band, put away is drawn, in px: a strip at its edge naming the
 * panels docked there, which brings it out again as it is pressed. Its panels stand as they stood,
 * out of sight, and the table is given the rest.
 */
export const DOCK_STOWED_PX = 24;

/** The edges whose column or band is put away (see `DOCK_STOWED_PX`). */
export type StowedSides = readonly DockSide[];

/** No edge put away. */
export const NO_STOWED_SIDES: StowedSides = Object.freeze([]);

/** The columns and bands with those put away at their strip: each that takes any of the screen takes `DOCK_STOWED_PX`. */
function stowColumns(columns: DockColumns, stowed: StowedSides): DockColumns {
  const at = (side: DockSide) => (stowed.includes(side) && columns[side] > 0 ? DOCK_STOWED_PX : columns[side]);
  return { left: at('left'), right: at('right'), top: at('top'), bottom: at('bottom') };
}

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

/** How long the mark showing an edge something carried may be docked at is, along the edge, in px. */
export const DOCK_MARK_LENGTH_PX = 112;

/** How thick the mark at an edge is, across the edge, in px. */
export const DOCK_MARK_THICK_PX = 32;

/** How far in from its edge of the screen the mark stands, in px. */
export const DOCK_MARK_INSET_PX = 8;

/**
 * How long something is held before the marks at the edges are drawn, in ms: a click on a panel's bar
 * or on a tool's ground, which takes hold of it for a moment, draws none.
 */
export const DOCK_MARK_DELAY_MS = 150;

/**
 * The box of the mark shown at an edge of a screen of this size while something that may be docked
 * there is carried: in the middle along the edge, a little in from it, lying along it.
 */
export function dockMarkBox(side: DockSide, screen: { readonly width: number; readonly height: number }): DockBox {
  const across = isDockBand(side);
  const width = across ? DOCK_MARK_LENGTH_PX : DOCK_MARK_THICK_PX;
  const height = across ? DOCK_MARK_THICK_PX : DOCK_MARK_LENGTH_PX;
  const middle = { left: (screen.width - width) / 2, top: (screen.height - height) / 2 };
  switch (side) {
    case 'left':
      return { left: DOCK_MARK_INSET_PX, top: middle.top, width, height };
    case 'right':
      return { left: screen.width - DOCK_MARK_INSET_PX - width, top: middle.top, width, height };
    case 'top':
      return { left: middle.left, top: DOCK_MARK_INSET_PX, width, height };
    case 'bottom':
      return { left: middle.left, top: screen.height - DOCK_MARK_INSET_PX - height, width, height };
  }
}

/**
 * Which of these edges' marks (see `dockMarkBox`) a point on a screen of this size is over, which
 * counts as being at that edge; none where it is over none of them.
 */
export function dockMarkAt(
  x: number,
  y: number,
  sides: readonly DockSide[],
  screen: { readonly width: number; readonly height: number }
): DockSide | null {
  return (
    sides.find((side) => {
      const box = dockMarkBox(side, screen);
      return x >= box.left && x <= box.left + box.width && y >= box.top && y <= box.top + box.height;
    }) ?? null
  );
}

/** How far along its edge a panel unfolded is drawn at the least: down a column, or across a band. */
export function dockSlotLeastAt(side: DockSide): number {
  return isDockBand(side) ? DOCK_COLUMN_LEAST_PX : DOCK_SLOT_LEAST_PX;
}

/** How far along its edge a panel folded to its head is drawn: its head's height in a column, and its head's width in a band. */
function foldedLengthAt(side: DockSide): number {
  return isDockBand(side) ? DOCK_FOLDED_BAND_PX : DOCK_FOLDED_PX;
}

/** How far along its edge what stands at a place takes before the unfolded panels share the rest: none for one of those. */
function heldLengthOf(side: DockSide, slot: DockSlot): number {
  if (slot === false) return 0;
  if (isDockTool(slot)) return Number.isFinite(slot) ? Math.max(0, Math.round(slot)) : 0;
  return foldedLengthAt(side);
}

/**
 * How far along an edge what stands beside its unfolded panels takes from them: the tools and the
 * folded panels in a column, and nothing in a band, where those stand in a row of their own.
 */
function heldBeside(side: DockSide, slots: readonly DockSlot[]): number {
  if (isDockBand(side)) return 0;
  return slots.reduce<number>((sum, slot) => sum + heldLengthOf(side, slot), 0);
}

/**
 * How far along an edge this long each thing standing at it is drawn, from the top of a column or
 * the left of a band (see `DockSlot`). A tool takes the length it is laid out at and a folded panel
 * its head, in their order, whether the edge has room for them or not; the unfolded panels share the
 * rest by their shares (see `dockSharesOf`), none shorter than its least where the rest has room for
 * that (see `sharedLengths`). Where the tools and the folded panels leave the unfolded panels less
 * than their least, each is given its least all the same: the edge then runs on past its end, and
 * is scrolled along (see `dockScrollMost`). Panels alone share an edge too short for them evenly. An
 * edge with no unfolded panel leaves the rest of it empty. In a band the unfolded panels stand in a
 * row of their own (see `DockBandRows`), so they share the whole of it, whatever stands in the other.
 */
export function dockSlotLengths(
  side: DockSide,
  slots: readonly DockSlot[],
  length: number,
  shares: readonly number[] = []
): number[] {
  const room = Math.max(0, Number.isFinite(length) ? length : 0);
  const lengths = slots.map((slot) => heldLengthOf(side, slot));
  const held = isDockBand(side) ? 0 : lengths.reduce((sum, taken) => sum + taken, 0);
  const open = slots.flatMap((slot, index) => (slot === false ? [index] : []));
  const rest = held > 0 ? Math.max(room - held, open.length * dockSlotLeastAt(side)) : room;
  const shared = sharedLengths(rest, dockSharesOf(shares, open.length), dockSlotLeastAt(side));
  let reached = 0;
  let along = 0;
  open.forEach((index, order) => {
    along += shared[order];
    const end = order === open.length - 1 ? rest : Math.round(along);
    lengths[index] = end - reached;
    reached = end;
  });
  return lengths;
}

/**
 * How much of this length each of the unfolded panels sharing it so is given: by its share, with
 * each one its share would leave shorter than its least given its least and the others sharing what
 * is left by their shares; evenly where the length has no room for each to have its least.
 */
function sharedLengths(length: number, weights: readonly number[], least: number): number[] {
  if (length < least * weights.length) return weights.map(() => length / weights.length);
  const atLeast = new Set<number>();
  for (;;) {
    const free = weights.reduce((sum, weight, index) => (atLeast.has(index) ? sum : sum + weight), 0);
    const room = length - atLeast.size * least;
    const short = weights.flatMap((weight, index) =>
      !atLeast.has(index) && (room * weight) / free < least ? [index] : []
    );
    if (short.length < 1) return weights.map((weight, index) => (atLeast.has(index) ? least : (room * weight) / free));
    for (const index of short) atLeast.add(index);
  }
}

/**
 * What stands in a band this long, with the width nothing there takes given to the tools that are drawn
 * wider for it: each up to the most it makes use of (`mosts`, by place; null for one drawn as wide as it
 * is of itself), the first before the next. A column gives no such length, nor a band already full.
 */
export function spreadDockTools(
  side: DockSide,
  slots: readonly DockSlot[],
  mosts: readonly (number | null)[],
  length: number
): DockSlot[] {
  if (!isDockBand(side)) return [...slots];
  let spare = Math.floor(length - slots.reduce<number>((sum, slot) => sum + heldLengthOf(side, slot), 0));
  return slots.map((slot, place) => {
    const most = mosts[place] ?? null;
    if (!isDockTool(slot) || most === null || spare <= 0) return slot;
    const more = Math.min(spare, Math.max(0, most - slot));
    spare -= more;
    return slot + more;
  });
}

/**
 * The boxes the things standing at the edge at a side are drawn in, from the top of a column or the
 * left of a band, beside a table these columns and bands are drawn at (see `dockSlotLengths`): along
 * the island the edge is drawn as (see `dockEdgeBox`), each as wide as its column. A band is drawn in
 * two rows where an unfolded panel stands there beside anything else (see `bandSlotBoxes`), and as one
 * row of its height otherwise. None where the edge is not drawn.
 */
export function dockSlotBoxes(
  side: DockSide,
  slots: readonly DockSlot[],
  columns: DockColumns,
  screen: { readonly width: number; readonly height: number },
  shares: readonly number[] = [],
  toolRow = 0
): DockBox[] {
  const thick = columnWidthAt(columns, side);
  if (!(thick > 0)) return [];
  const edge = dockEdgeBox(side, columns, screen);
  if (isDockBand(side)) return bandSlotBoxes(side, slots, edge, shares, toolRow);
  let from = 0;
  return dockSlotLengths(side, slots, edge.height, shares).map((height) => {
    const box = { left: edge.left, top: edge.top + from, width: thick, height };
    from += height;
    return box;
  });
}

/**
 * The boxes what stands in a band is drawn in, on its island (see `dockSlotBoxes`). The tools stand in
 * its row of tools from its left, each at its own width, and the panels folded to their heads at its
 * right end as cards (see `DOCK_FOLDED_BAND_PX`), which the tools are scrolled short of, so that the
 * cards stay in sight however far the row is scrolled (see `dockToolLane`). The unfolded panels stand in
 * the row of panels and share the whole width of it (see `dockSlotLengths`). The row of tools is at
 * the band's outer edge, the top of the band at the top and the foot of the one at the foot, this
 * high (see `DockBandRows`), and the row of panels takes the rest of the band by the table; a band
 * with no unfolded panel, or with nothing beside them, is all one row.
 */
function bandSlotBoxes(
  side: DockBandSide,
  slots: readonly DockSlot[],
  edge: DockBox,
  shares: readonly number[],
  toolRow: number
): DockBox[] {
  const lengths = dockSlotLengths(side, slots, edge.width, shares);
  const opens = slots.some((slot) => slot === false);
  const beside = slots.some((slot) => slot !== false);
  const row = !opens ? edge.height : beside ? clamp(Math.round(toolRow), 0, edge.height) : 0;
  const panelHigh = opens ? edge.height - row : 0;
  const rowTop = side === 'top' ? edge.top : edge.top + panelHigh;
  const panelTop = side === 'top' ? edge.top + row : edge.top;
  const cards = slots.reduce<number>((sum, slot, index) => (slot === true ? sum + lengths[index] : sum), 0);
  let tool = edge.left;
  let card = Math.max(edge.left, edge.left + edge.width - cards);
  let panel = edge.left;
  return slots.map((slot, index) => {
    const width = lengths[index];
    if (slot === false) {
      const box = { left: panel, top: panelTop, width, height: panelHigh };
      panel += width;
      return box;
    }
    const left = slot === true ? card : tool;
    if (slot === true) card += width;
    else tool += width;
    return { left, top: rowTop, width, height: row };
  });
}

/**
 * The part of the island of an edge what is scrolled along it is drawn on: the whole island of a
 * column, and of a band its row of tools short of the panels folded to their heads held at its right
 * end (see `bandSlotBoxes`), the tools alone being scrolled there.
 */
export function dockToolLane(
  side: DockSide,
  slots: readonly DockSlot[],
  boxes: readonly DockBox[],
  island: DockBox
): DockBox {
  if (!isDockBand(side)) return island;
  const cards = slots.reduce<number>((sum, slot, index) => (slot === true ? sum + (boxes[index]?.width ?? 0) : sum), 0);
  const row = boxes.find((box, index) => slots[index] !== false && box !== undefined);
  return {
    left: island.left,
    top: row ? row.top : island.top,
    width: Math.max(0, island.width - cards),
    height: row ? row.height : island.height,
  };
}

/**
 * How much of what stands at a place along an edge, drawn in this box, lies off the part of the island
 * it is scrolled on (see `dockCutOf`, `dockToolLane`): what is drawn there is cut to it. Nothing for
 * what is never scrolled, the panels and the cards of a band.
 */
export function dockCutAt(
  side: DockSide,
  slots: readonly DockSlot[],
  boxes: readonly DockBox[],
  place: number,
  island: DockBox
): { readonly before: number; readonly after: number } {
  const box = boxes[place];
  if (!box || !scrollsAlong(side, slots[place])) return { before: 0, after: 0 };
  return dockCutOf(side, box, dockToolLane(side, slots, boxes, island));
}

/** Whether what stands at a place along an edge is scrolled with it: anything in a column, and a tool in a band. */
function scrollsAlong(side: DockSide, slot: DockSlot | undefined): boolean {
  return !isDockBand(side) || (slot !== undefined && isDockTool(slot));
}

/** How far along its edge a box starts, and how far it runs: down a column, across a band. */
function spanOf(side: DockSide, box: DockBox): { readonly from: number; readonly length: number } {
  return isDockBand(side) ? { from: box.left, length: box.width } : { from: box.top, length: box.height };
}

/**
 * How far the things drawn in these boxes at an edge, standing as these slots say, run on past the end
 * of the part of its island they are scrolled on (see `dockToolLane`): how far the edge may be scrolled
 * along, so that the last of them is seen at its end. None where they fit.
 */
export function dockScrollMost(
  side: DockSide,
  boxes: readonly DockBox[],
  island: DockBox,
  slots: readonly DockSlot[] = []
): number {
  const ends = boxes.flatMap((box, index) => {
    if (isDockBand(side) && !scrollsAlong(side, slots[index])) return [];
    const span = spanOf(side, box);
    return [span.from + span.length];
  });
  if (ends.length < 1) return 0;
  const edge = spanOf(side, dockToolLane(side, slots, boxes, island));
  return Math.max(0, Math.round(Math.max(...ends) - (edge.from + edge.length)));
}

/**
 * The boxes drawn at an edge scrolled this far along it: up a column, or the tools to the left across
 * a band, the rest of the band standing where it stands (see `bandSlotBoxes`).
 */
export function dockScrolledBoxes(
  side: DockSide,
  boxes: readonly DockBox[],
  by: number,
  slots: readonly DockSlot[] = []
): DockBox[] {
  if (!(by > 0)) return [...boxes];
  if (!isDockBand(side)) return boxes.map((box) => ({ ...box, top: box.top - by }));
  return boxes.map((box, index) => (scrollsAlong(side, slots[index]) ? { ...box, left: box.left - by } : box));
}

/**
 * How much of a box drawn at an edge lies off its island, scrolled out of it (see `dockScrollMost`):
 * before it, above a column or left of a band, and after it. What is drawn there is cut to the island.
 */
export function dockCutOf(
  side: DockSide,
  box: DockBox,
  island: DockBox
): { readonly before: number; readonly after: number } {
  const span = spanOf(side, box);
  const edge = spanOf(side, island);
  return {
    before: Math.max(0, Math.min(span.length, edge.from - span.from)),
    after: Math.max(0, Math.min(span.length, span.from + span.length - (edge.from + edge.length))),
  };
}

/** How far along the edge at a side a point lies: how far down a column, or across a band. */
export function alongEdge(side: DockSide, at: { readonly x: number; readonly y: number }): number {
  return isDockBand(side) ? at.x : at.y;
}

/**
 * Whether one thing more fits at an edge this long, beside what stands there. A tool always does,
 * however many stand there: the edge runs on past its end where it has no room, and is scrolled
 * along (see `dockSlotLengths`). A panel does where what the tools and the folded panels leave, with
 * it among them, still lets every unfolded panel be drawn at least as far along the edge as one is
 * (see `dockSlotLeastAt`).
 */
export function dockFits(side: DockSide, slots: readonly DockSlot[], length: number, adding: DockSlot): boolean {
  if (isDockTool(adding)) return true;
  return dockSlotsFit(side, [...slots, adding], length);
}

/**
 * Whether what stands at an edge this long leaves every unfolded panel there at least as far along
 * the edge as one is drawn (see `dockSlotLeastAt`), past what the tools and the folded panels take
 * (see `heldBeside`). Where no panel stands unfolded it does, however long the tools are: the edge then
 * runs on past its end and is scrolled along.
 */
export function dockSlotsFit(side: DockSide, slots: readonly DockSlot[], length: number): boolean {
  const open = slots.filter((slot) => slot === false).length;
  if (open < 1) return true;
  return length - heldBeside(side, slots) >= open * dockSlotLeastAt(side);
}

/**
 * Whether what stands in a column this long leaves its unfolded panels the room the tools there give
 * way to them for: each its least (see `dockSlotsFit`), and together `DOCK_PANEL_ROOM_SHARE` of the
 * column, or what they want of it where that is more. Where no panel stands unfolded it does.
 */
function dockSlotsRoomy(side: DockSide, slots: readonly DockSlot[], length: number, wanted = 0): boolean {
  const open = slots.filter((slot) => slot === false).length;
  if (open < 1) return true;
  const least = Math.max(open * dockSlotLeastAt(side), length * DOCK_PANEL_ROOM_SHARE, wanted);
  return length - heldBeside(side, slots) >= least;
}

/**
 * What the unfolded panels of a column ask of the tools there that say what they show on their heads,
 * folded or not (`brief`, by place): room up to `wanted` px in all. Such a tool gives up little by being
 * folded, and is folded for more than the half every tool gives way for (see `dockSlotsRoomy`).
 */
export interface DockBriefRoom {
  readonly wanted: number;
  readonly brief: readonly boolean[];
}

/** No panel asking for more than the tools give way to it for. */
const NO_BRIEF_ROOM: DockBriefRoom = Object.freeze({ wanted: 0, brief: [] });

/** How far along its edge a tool folded away to its head is drawn: its head's height in a column, and its head's width in a band. */
export function dockToolFoldedLengthAt(side: DockSide): number {
  return isDockBand(side) ? DOCK_TOOL_HEAD_BAND_PX : DOCK_TOOL_HEAD_PX;
}

/** A tool's place as long as its head once folded away, or as long as it is where that is shorter. */
function foldedTool(side: DockSide, slot: number): number {
  return Math.min(slot, dockToolFoldedLengthAt(side));
}

/**
 * What stands at an edge as it would once every tool there that may be folded away to make room for
 * a panel (`foldable`, by place) were: each such tool as long as its head, the rest as they stand. A
 * panel is let in where it fits beside these (see `dockFits`), as the tools are folded for it once it
 * is docked there (see `dockToolsToFold`). Nothing is folded in a band, whose panels take nothing from
 * its tools.
 */
export function dockSlotsFolded(side: DockSide, slots: readonly DockSlot[], foldable: readonly boolean[]): DockSlot[] {
  if (isDockBand(side)) return [...slots];
  return slots.map((slot, place) => (foldable[place] && isDockTool(slot) ? foldedTool(side, slot) : slot));
}

/**
 * The places along a column of the tools to fold away to make room for the unfolded panels there, from
 * the last back: none where the panels have their room already (see `dockSlotsRoomy`), and no more
 * than it takes, each tool that may be folded (`foldable`, by place) taken to be as long as its head
 * once it is. Where folding them all still leaves the panels too little, it is every one. Those that say
 * what they show on their heads go first, for what the panels want of them (see `DockBriefRoom`). None in
 * a band, whose panels stand in a row of their own beside its tools (see `DockBandRows`).
 */
export function dockToolsToFold(
  side: DockSide,
  slots: readonly DockSlot[],
  foldable: readonly boolean[],
  length: number,
  { wanted, brief }: DockBriefRoom = NO_BRIEF_ROOM
): number[] {
  if (isDockBand(side)) return [];
  const now = [...slots];
  const places: number[] = [];
  const foldBack = (may: (place: number) => boolean, room: number) => {
    for (let place = now.length - 1; place >= 0 && !dockSlotsRoomy(side, now, length, room); place--) {
      const slot = now[place];
      if (!foldable[place] || !may(place) || places.includes(place) || !isDockTool(slot)) continue;
      now[place] = foldedTool(side, slot);
      places.push(place);
    }
  };
  foldBack((place) => brief[place], wanted);
  foldBack(() => true, 0);
  return places;
}

/**
 * The places along an edge of the tools folded away for room to unfold again, from the first on: each
 * that, as long as it was laid out before it was folded (`unfolded`, by place; null for anything not
 * folded for room), still leaves the unfolded panels there their room beside the others unfolded (see
 * `dockSlotsRoomy`), with what they want of it for one that says what it shows on its head (see
 * `DockBriefRoom`). Every one in a band, where none needs folding for room.
 */
export function dockToolsToUnfold(
  side: DockSide,
  slots: readonly DockSlot[],
  unfolded: readonly (number | null)[],
  length: number,
  { wanted, brief }: DockBriefRoom = NO_BRIEF_ROOM
): number[] {
  if (isDockBand(side)) return unfolded.flatMap((was, place) => (was === null || was === undefined ? [] : [place]));
  const now = [...slots];
  const places: number[] = [];
  for (let place = 0; place < now.length; place++) {
    const was = unfolded[place];
    if (was === null || was === undefined) continue;
    const slot = now[place];
    now[place] = was;
    if (dockSlotsRoomy(side, now, length, brief[place] ? wanted : 0)) places.push(place);
    else now[place] = slot;
  }
  return places;
}

/**
 * Where something let go of at an edge this far along it would land, beside what stands there,
 * drawn in these boxes (see `alongEdge`). At an empty edge, at its first place; where it fits (see
 * `dockFits`), as a tool always does, at the place between the two things whose middles the pointer
 * lies between, after them all past the last; and where it does not, a panel goes into the panel
 * drawn under the pointer as a tab, and nothing lands where that is a tool.
 */
export function dockLandingAt(
  side: DockSide,
  along: number,
  slots: readonly DockSlot[],
  boxes: readonly DockBox[],
  length: number,
  adding: DockSlot
): DockLanding | null {
  if (slots.length < 1) return { side, place: 0, join: false };
  if (isDockBand(side)) return bandLandingAt(side, along, slots, boxes, length, adding);
  if (dockFits(side, slots, length, adding)) {
    const past = boxes.findIndex((box) => {
      const span = spanOf(side, box);
      return along < span.from + span.length / 2;
    });
    return { side, place: past < 0 ? slots.length : past, join: false };
  }
  const under = boxes.reduce((found, box, index) => (along >= spanOf(side, box).from ? index : found), 0);
  return isDockTool(slots[under] ?? false) ? null : { side, place: under, join: true };
}

/**
 * Where something let go of at a band this far across it would land (see `dockLandingAt`): a tool
 * among the tools, in the row of tools, and a panel among the unfolded panels, in the row of panels,
 * before the first of them whose middle the pointer lies before and after the last of them past it.
 * A panel the row of panels has no room for goes into the unfolded panel drawn under the pointer as a
 * tab, and lands nowhere where none is.
 */
function bandLandingAt(
  side: DockBandSide,
  along: number,
  slots: readonly DockSlot[],
  boxes: readonly DockBox[],
  length: number,
  adding: DockSlot
): DockLanding | null {
  const tool = isDockTool(adding);
  const peers = slots.flatMap((slot, index) => ((tool ? isDockTool(slot) : slot === false) ? [index] : []));
  if (!tool && !dockFits(side, slots, length, adding)) {
    const under = peers.find((index) => {
      const span = spanOf(side, boxes[index]);
      return along >= span.from && along < span.from + span.length;
    });
    return under === undefined ? null : { side, place: under, join: true };
  }
  const past = peers.find((index) => {
    const box = boxes[index];
    if (!box) return false;
    const span = spanOf(side, box);
    return along < span.from + span.length / 2;
  });
  const after = peers.at(-1);
  const place = past ?? (after === undefined ? slots.length : after + 1);
  return { side, place, join: false };
}

/**
 * The order something docked at a place along an edge is given, before what stands there in these
 * orders, from the first: one before the first, one after the last past them all, and one halfway
 * between the two it comes between otherwise, so nothing standing there is given another.
 */
export function dockOrderAt(place: number, orders: readonly number[]): number {
  if (orders.length < 1) return 0;
  if (place <= 0) return orders[0] - 1;
  if (place >= orders.length) return orders[orders.length - 1] + 1;
  return (orders[place - 1] + orders[place]) / 2;
}

/**
 * A line drawn between two unfolded panels standing next to one another at an edge, which shares
 * the two of them out as it is dragged: after which place it stands, and how far along the edge.
 */
export interface DockSplitLine {
  readonly after: number;
  readonly at: number;
}

/**
 * The place of the unfolded panel standing next after the one at a place along an edge: the next
 * place in a column, where anything between keeps them apart, and the next unfolded panel in a band,
 * whose row of panels holds nothing else (see `bandSlotBoxes`). None where there is none.
 */
function nextOpenPanel(side: DockSide, slots: readonly DockSlot[], place: number): number | null {
  if (!isDockBand(side)) return slots[place + 1] === false ? place + 1 : null;
  const next = slots.findIndex((slot, index) => index > place && slot === false);
  return next < 0 ? null : next;
}

/** The lines between each two unfolded panels standing next to one another at an edge, as drawn in these boxes. */
export function dockSplitLines(side: DockSide, slots: readonly DockSlot[], boxes: readonly DockBox[]): DockSplitLine[] {
  return slots.flatMap((slot, index) => {
    const box = boxes[index];
    if (slot !== false || nextOpenPanel(side, slots, index) === null || !box) return [];
    const span = spanOf(side, box);
    return [{ after: index, at: span.from + span.length }];
  });
}

/**
 * The shares the unfolded panels at an edge are given once the line after a place is dragged this
 * far along it, the things there drawn in these boxes: the two panels beside the line share what the
 * two of them take, neither less than its least (see `dockSlotLeastAt`), and every other keeps
 * what it takes. Two too small for both leasts are shared evenly. The shares as drawn for a line at
 * no two such panels.
 */
export function draggedShares(
  side: DockSide,
  slots: readonly DockSlot[],
  boxes: readonly DockBox[],
  after: number,
  along: number
): number[] {
  const lengths = boxes.map((box) => spanOf(side, box).length);
  const open = slots.flatMap((slot, index) => (slot === false ? [index] : []));
  const whole = open.reduce((sum, index) => sum + (lengths[index] ?? 0), 0);
  if (!(whole > 0)) return [];
  const upper = boxes[after];
  const next = nextOpenPanel(side, slots, after);
  if (slots[after] === false && next !== null && upper && Number.isFinite(along)) {
    const both = lengths[after] + lengths[next];
    const least = dockSlotLeastAt(side);
    const first =
      both < least * 2
        ? Math.round(both / 2)
        : clamp(Math.round(along - spanOf(side, upper).from), least, both - least);
    lengths[after] = first;
    lengths[next] = both - first;
  }
  return open.map((index) => lengths[index] / whole);
}

/**
 * How wide the column at a side is made by its edge, the edge of its island beside the table, dragged
 * this far across a screen this wide: no narrower than a column is drawn, and leaving the table its
 * least width beside the column at the other side.
 */
export function draggedColumnWidth(side: DockSide, x: number, screenWidth: number, otherWidth: number): number {
  const wanted = (side === 'left' ? x : screenWidth - x) - DOCK_ISLAND_GAP_PX;
  const other = otherWidth > 0 ? otherWidth + 2 * DOCK_ISLAND_GAP_PX : 0;
  const most = Math.max(DOCK_COLUMN_LEAST_PX, screenWidth - DOCK_TABLE_LEAST_PX - other - 2 * DOCK_ISLAND_GAP_PX);
  return Number.isFinite(wanted) ? clamp(Math.round(wanted), DOCK_COLUMN_LEAST_PX, most) : DOCK_COLUMN_LEAST_PX;
}

/**
 * How high the band at the top or the bottom is made by its edge, the edge of its island beside the
 * table, dragged this far down a screen this high: no lower than a band is drawn, and leaving the
 * table its least height beside the band at the other edge.
 */
export function draggedBandHeight(side: DockBandSide, y: number, screenHeight: number, otherHeight: number): number {
  const wanted = (side === 'top' ? y : screenHeight - y) - DOCK_ISLAND_GAP_PX;
  const other = otherHeight > 0 ? otherHeight + 2 * DOCK_ISLAND_GAP_PX : 0;
  const most = Math.max(DOCK_BAND_LEAST_PX, screenHeight - DOCK_TABLE_LEAST_HEIGHT_PX - other - 2 * DOCK_ISLAND_GAP_PX);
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
 * panels at the sides, and between the bands docked at the top and the bottom, each with the gap
 * round its island, and over the strip under it (see `tableInsetsOf`).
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
  return (
    a.left === b.left &&
    a.right === b.right &&
    a.top === b.top &&
    a.bottom === b.bottom &&
    (a.under ?? 0) === (b.under ?? 0)
  );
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
  const other = otherHeight > 0 ? otherHeight + 2 * DOCK_ISLAND_GAP_PX : 0;
  return screenHeight - DOCK_TABLE_LEAST_HEIGHT_PX - other - 2 * DOCK_ISLAND_GAP_PX >= least;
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
 * (see `dockLeasts`). A column or a band put away, as `stowed` names, is drawn as its strip,
 * `DOCK_STOWED_PX` across, whatever it asks for, and leaves the rest to the table.
 */
export function fitDockColumns(
  asked: DockColumns,
  screenWidth: number,
  screenHeight = Number.POSITIVE_INFINITY,
  folded: FoldedBands = NO_FOLDED_BANDS,
  least: DockColumns = PANEL_DOCK_LEASTS,
  stowed: StowedSides = NO_STOWED_SIDES
): DockColumns {
  if (!(screenWidth >= DOCK_SCREEN_LEAST_PX)) return NO_DOCK_COLUMNS;
  const bar = (side: DockBandSide) => (stowed.includes(side) ? 0 : folded[side]);
  const drawn = stowColumns(asked, stowed);
  const leastDrawn = stowColumns(least, stowed);
  const bars = { top: bar('top'), bottom: bar('bottom') };
  return { ...fitColumns(drawn, screenWidth, leastDrawn), ...fitBands(drawn, screenHeight, bars, leastDrawn) };
}

/**
 * The whole of the edge at a side as the columns draw it: the island its panels and tools stand on,
 * `DOCK_ISLAND_GAP_PX` in from the edge of the screen and from the islands beside it. The band at the
 * foot runs across the whole screen, a column from the top of the screen down to it, and the band at
 * the top between the columns. A column or a band put away is drawn as its strip there.
 */
export function dockEdgeBox(
  side: DockSide,
  columns: DockColumns,
  screen: { readonly width: number; readonly height: number }
): DockBox {
  const gap = DOCK_ISLAND_GAP_PX;
  const thick = columns[side];
  const insets = dockInsetsOf(columns);
  if (side === 'bottom') {
    return { left: gap, top: screen.height - gap - thick, width: Math.max(0, screen.width - 2 * gap), height: thick };
  }
  if (side === 'top') {
    const left = Math.max(gap, insets.left);
    const right = screen.width - Math.max(gap, insets.right);
    return { left, top: gap, width: Math.max(0, right - left), height: thick };
  }
  const bottom = screen.height - Math.max(gap, insets.bottom);
  return {
    left: side === 'left' ? gap : screen.width - gap - thick,
    top: gap,
    width: thick,
    height: Math.max(0, bottom - gap),
  };
}

function fitColumns(asked: DockColumns, screenWidth: number, least: DockColumns): { left: number; right: number } {
  const left = askedAtLeast(asked.left, least.left);
  const right = askedAtLeast(asked.right, least.right);
  const gaps = (left > 0 ? 2 * DOCK_ISLAND_GAP_PX : 0) + (right > 0 ? 2 * DOCK_ISLAND_GAP_PX : 0);
  const room = screenWidth - DOCK_TABLE_LEAST_PX - gaps;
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
 * How high the bands asked for are drawn on a screen this high: a band folded to its heads as high
 * as they need, and each other one at its height while the table keeps its least height between them. On
 * a screen too low for that they shrink together, keeping the share each has of what they take, but
 * none lower than a band is drawn, the table then given what is left.
 */
function fitBands(
  asked: DockColumns,
  screenHeight: number,
  folded: FoldedBands,
  least: DockColumns
): { top: number; bottom: number } {
  const bar = (side: DockBandSide) => (asked[side] > 0 && folded[side] > 0 ? folded[side] : 0);
  const open = (side: DockBandSide) => (bar(side) > 0 ? 0 : askedAtLeast(asked[side], least[side]));
  const top = open('top');
  const bottom = open('bottom');
  const gaps = (asked.top > 0 ? 2 * DOCK_ISLAND_GAP_PX : 0) + (asked.bottom > 0 ? 2 * DOCK_ISLAND_GAP_PX : 0);
  const room = screenHeight - DOCK_TABLE_LEAST_HEIGHT_PX - bar('top') - bar('bottom') - gaps;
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
 * The columns run down the sides of the screen; the bands at the top and the bottom are kept off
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
  const insets = tableInsetsOf(columns);
  const right = screen.width - insets.right;
  const bottom = screen.height - insets.bottom;
  return {
    left: insets.left,
    top: insets.top,
    right,
    bottom,
    width: right - insets.left,
    height: bottom - insets.top,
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
