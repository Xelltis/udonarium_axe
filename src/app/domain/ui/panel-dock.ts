import { clamp } from '@axe/core/util/clamp';

/** The narrowest a column of docked panels is drawn, in px. */
export const DOCK_COLUMN_LEAST_PX = 200;

/** The narrowest the table is left between the docked columns, in px. */
export const DOCK_TABLE_LEAST_PX = 360;

/** The lowest either half of a column shared by two panels is drawn, in px. */
export const DOCK_SLOT_LEAST_PX = 120;

/** The narrowest screen panels are docked on, in px: on a narrower one no column is drawn. */
export const DOCK_SCREEN_LEAST_PX = 768;

/** How wide the columns of docked panels are at the left and the right of the screen, in px; 0 for none. */
export interface DockColumns {
  readonly left: number;
  readonly right: number;
}

/** No panel docked at either side. */
export const NO_DOCK_COLUMNS: DockColumns = Object.freeze({ left: 0, right: 0 });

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
