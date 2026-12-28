/** Where the button sits, and how big the window it sits in is. */
export interface FabButtonBox {
  readonly top: number;
  readonly left: number;
  readonly width: number;
  readonly height: number;
}

export interface FabWindowSize {
  readonly width: number;
  readonly height: number;
}

/** Which way the drawer hangs from the button. */
export interface FabDrawerSide {
  readonly up: boolean;
  readonly left: boolean;
}

/**
 * The side of the button the drawer has room to open on.
 *
 * The half of the window the button has been put in settles it: a button in the lower half
 * opens upward, one in the right half opens leftward. Halves rather than measured room, so
 * that the drawer does not turn over while the hand is still moving the button about.
 */
export function fabDrawerSide(button: FabButtonBox, view: FabWindowSize): FabDrawerSide {
  return {
    up: button.top + button.height / 2 > view.height / 2,
    left: button.left + button.width / 2 > view.width / 2,
  };
}

/**
 * How far down the screen the drawer and the sheet may grow: the table's part of it, which a band
 * of panels or tools docked at the top or the bottom takes from the window.
 */
export interface FabRoomRange {
  readonly top: number;
  readonly bottom: number;
}

/** How far the drawer and the sheet hang from the button, in px, as `fabSheetPlaceClasses` hangs them. */
const HANG_GAP_PX = 10;

/**
 * How much of the table's part of the screen is left on the side of the button the drawer and the
 * sheet hang on, in px: from under it down to the bottom, or from over it up to the top.
 */
function roomToHang(button: FabButtonBox, range: FabRoomRange, side: FabDrawerSide): number {
  return side.up ? button.top - HANG_GAP_PX - range.top : range.bottom - (button.top + button.height + HANG_GAP_PX);
}

/** How far the sheet keeps from the edge of the table's part of the screen it grows toward, in px. */
const SHEET_EDGE_GAP_PX = 12;

/**
 * How tall the sheet that names everything may be, in px. A button put in the middle of the window
 * leaves it about half the window and it scrolls within that; a band docked at the edge it grows
 * toward is left uncovered.
 */
export function fabSheetRoom(button: FabButtonBox, range: FabRoomRange, side: FabDrawerSide): number {
  return Math.max(0, roomToHang(button, range, side) - SHEET_EDGE_GAP_PX);
}

/** How the drawer's items stand in one column, as measured where it is drawn, in px. */
export interface FabDrawerColumn {
  readonly items: number;
  /** How tall each item stands in the column. */
  readonly pitch: number;
  /** What the drawer adds to the height of its items: its border and the space inside it. */
  readonly frame: number;
}

/** How far the drawer keeps from the edge of the table's part of the screen it grows toward, in px. */
const DRAWER_EDGE_GAP_PX = 8;

/**
 * Whether the drawer's items are too many to stand in one column where it hangs: down from under
 * the button to the bottom of the table's part of the screen, or up from over it to the top, which
 * a band docked at that edge brings in. A drawer that is cramped so lays its items out in two
 * columns (see `FAB_TWO_COLUMN_LIST_CLASSES`), and with every name written out draws them lower
 * (see `FAB_GUIDE_ROW_CLASSES`), so that it never comes over a band docked beside the table.
 */
export function fabDrawerCramped(
  button: FabButtonBox,
  range: FabRoomRange,
  side: FabDrawerSide,
  column: FabDrawerColumn
): boolean {
  return column.items * column.pitch + column.frame > roomToHang(button, range, side) - DRAWER_EDGE_GAP_PX;
}

/**
 * Where the sheet that names everything is hung, written as the classes that hang it: right under
 * the button or right over it, as the drawer is, so what stands along the top of the table beside
 * the button, the toolbar first of all, is left in sight.
 */
export function fabSheetPlaceClasses(side: FabDrawerSide): string {
  const across = side.left ? 'right-0' : 'left-0';
  return `${side.up ? 'bottom-[calc(100%+10px)]' : 'top-[calc(100%+10px)]'} ${across}`;
}

/**
 * Where the drawer is hung, written as the classes that hang it.
 *
 * Only the corner it grows from changes. What is inside it keeps the order it was written
 * in, so the first thing on the list is at the top of the drawer whichever way it opened.
 */
export function fabDrawerPlaceClasses(side: FabDrawerSide): string {
  const grows = side.up
    ? `${side.left ? 'origin-bottom-right' : 'origin-bottom-left'} translate-y-4`
    : `${side.left ? 'origin-top-right' : 'origin-top-left'} -translate-y-4`;
  return `${fabSheetPlaceClasses(side)} ${grows}`;
}

/**
 * The side an item's name is written on.
 *
 * A name is written outward from the drawer, so a drawer against the right edge writes them
 * to its left; written the other way they would be off the screen.
 */
export function fabLabelSideClasses(side: FabDrawerSide): string {
  return side.left ? '[&_[data-label]]:after:right-[calc(100%+10px)] [&_[data-label]]:after:left-auto' : '';
}

/**
 * How the list of a drawer too cramped for one column is read (see `fabDrawerCramped`).
 *
 * Down a column and then the column to its left, the way a Japanese page is read, whichever
 * corner the drawer opened from. The order of what is in it is written once and never turned
 * round to suit the direction it grew in.
 */
export const FAB_TWO_COLUMN_LIST_CLASSES =
  '[column-count:2] [direction:rtl] [&>*]:break-inside-avoid [&>*]:[direction:ltr]';

/** The drawer itself while its list stands in two columns: wide enough for both. */
export const FAB_TWO_COLUMN_DRAWER_CLASSES = 'w-28! dense:w-24!';

/**
 * One item of a drawer too cramped for one column while every name in it is written out.
 *
 * Such a drawer keeps to one column: a name is written level with its item, and in two columns the
 * names of the inner one would be written over the outer. Its items are drawn lower instead, which
 * is what the second column would have made room for.
 */
export const FAB_GUIDE_ROW_CLASSES = 'h-7!';

/**
 * One item of the drawer docked in a column at the left or the right: a row of its mark and its
 * name, as wide as the column, the name written out in full and wrapped where it is long.
 */
export const FAB_DOCKED_COLUMN_ROW_CLASSES =
  'size-auto! min-h-9 w-full! justify-start! gap-2 px-2 py-1 text-left text-[12px]/4 [&_i]:shrink-0';

/**
 * One item of the drawer docked in a band at the top or the bottom: its mark with its name under it,
 * the name wrapped where it is long.
 */
export const FAB_DOCKED_BAND_ITEM_CLASSES =
  'h-auto! min-h-11 w-auto! max-w-28 min-w-16 flex-col gap-0.5 px-1 py-1 text-center text-[10px]/3';

/**
 * The list of the menu docked at an edge: drawn on the island of its edge with the button at its
 * head, without the frame it floats in of itself (see `PanelDockLayerComponent`).
 *
 * Nothing round it cuts off what it holds. A small menu opened from an item hangs outside it, beside
 * a column or under or over a band, and is placed against the menu itself, so a frame that cut off
 * what overflows it would leave the small menu nowhere to be seen or pressed.
 */
export const FAB_DOCKED_LIST_CLASSES =
  'border-0! rounded-none! shadow-none! bg-transparent! [backdrop-filter:none]! [-webkit-backdrop-filter:none]!';

/**
 * The button of the menu docked in a column: the head of the list, drawn as the head of any tool or
 * panel docked in a column is (`DockedToolHeadComponent`), a row 30px high with its mark and the
 * word for the menu faint on the island's ground. The frosted glass and the round it floats with
 * are taken off, so the island's own corners show round it.
 */
export const FAB_DOCKED_COLUMN_HEAD_CLASSES =
  'm-0! size-auto! h-[30px]! w-full! shrink-0 justify-start! gap-1.75 rounded-none! border-0! bg-transparent! pr-1.5 pl-3.5 text-left text-[11.5px]/none font-semibold tracking-[0.06em] text-ui-muted! shadow-none! [backdrop-filter:none]! [-webkit-backdrop-filter:none]! hover:text-ui-accent! [&_i]:text-[15px]! [&_i]:opacity-80';

/**
 * The button of the menu docked in a band: a handle at the left of the list, its mark over the word
 * for the menu, ruled off from the list beside it.
 */
export const FAB_DOCKED_BAND_HEAD_CLASSES =
  'm-0! size-auto! min-w-16 flex-col! gap-0.5 self-stretch rounded-none! border-y-0! border-l-0! border-r! bg-transparent! px-2 text-[10px]/3 text-ui-dim! shadow-none! [backdrop-filter:none]! [-webkit-backdrop-filter:none]! hover:text-ui-accent! [&_i]:text-[20px]!';

/**
 * Where something opened from an item in the drawer is hung: beside the drawer, on the same side
 * the names of its items are written on, so it opens onto the screen rather than off it.
 */
export function fabPopoverSideClasses(side: FabDrawerSide): string {
  return side.left ? 'right-[calc(100%+10px)]' : 'left-[calc(100%+10px)]';
}

/** Where a menu opened beside the drawer is pinned, in px from the drawer's top or bottom edge. */
export interface FabSubmenuAnchor {
  readonly top: number | null;
  readonly bottom: number | null;
}

/** Where the item that opened a menu sits: within the drawer, and on the screen. */
export interface FabSubmenuOpenerBox {
  /** From the top of the drawer to the top of the item. */
  readonly offsetTop: number;
  readonly height: number;
  /** The height of the drawer the item is in. */
  readonly drawerHeight: number;
  /** From the top of the window to the middle of the item. */
  readonly centerInWindow: number;
  readonly windowHeight: number;
}

/**
 * Where a menu is pinned so that it opens level with the item it was opened from.
 *
 * An item in the upper half of the window has its menu hang down from the item's top edge; one in
 * the lower half has it rise from the item's bottom edge, so the menu grows into the half with room
 * and its first or last button sits beside the item.
 */
export function fabSubmenuAnchor(opener: FabSubmenuOpenerBox): FabSubmenuAnchor {
  if (opener.centerInWindow > opener.windowHeight / 2) {
    return { top: null, bottom: opener.drawerHeight - (opener.offsetTop + opener.height) };
  }
  return { top: opener.offsetTop, bottom: null };
}

/** How far a menu opened beside the drawer is kept from the top and the bottom of the window, in px. */
export const FAB_SUBMENU_MARGIN = 8;

/** A menu opened beside the drawer as it was drawn, measured on the window. */
export interface FabSubmenuDrawn {
  readonly top: number;
  readonly height: number;
  /** How many buttons it holds. */
  readonly items: number;
  /** From the top of one button to the top of the next. */
  readonly pitch: number;
  /** The rows it was drawn in, where it was laid out in columns; null for one column. */
  readonly rows: number | null;
}

/** Where a menu opened beside the drawer stands on the window, and the rows it is laid out in. */
export interface FabSubmenuFit {
  readonly top: number;
  readonly rows: number | null;
}

/**
 * Keeps a menu opened beside the drawer within the window.
 *
 * It stays level with the item it was opened from where it fits (see `fabSubmenuAnchor`), and is
 * moved in only as far as it would run off the window. One taller than the window is laid out in
 * as few columns, of as even a length, as let it stand within it: the name of each button is
 * written beside it, and a menu scrolled within itself would cut the names off.
 */
export function fabSubmenuFit(menu: FabSubmenuDrawn, windowHeight: number): FabSubmenuFit {
  const room = windowHeight - 2 * FAB_SUBMENU_MARGIN;
  let rows = menu.rows;
  let height = menu.height;
  if (rows === null && height > room && menu.items > 1 && menu.pitch > 0) {
    const frame = height - menu.items * menu.pitch;
    const columns = Math.ceil(menu.items / Math.max(1, Math.floor((room - frame) / menu.pitch)));
    rows = Math.ceil(menu.items / columns);
    height = frame + rows * menu.pitch;
  }
  const lowest = windowHeight - FAB_SUBMENU_MARGIN - height;
  return { top: Math.max(FAB_SUBMENU_MARGIN, Math.min(menu.top, lowest)), rows };
}

/**
 * Where something opened from an item of a drawer docked in a band at the top or the bottom of the
 * screen is hung: under the band at the top and over the one at the bottom, onto the table, as far
 * across as the item it is opened from (see `FabBandAnchor`).
 */
export function fabBandPopoverClasses(side: 'top' | 'bottom'): string {
  return side === 'top' ? 'top-[calc(100%+10px)]' : 'bottom-[calc(100%+10px)]';
}

/**
 * The side the names of the items of a drawer docked in a band are written on: under the items in
 * the band at the top and over them in the one at the bottom, in the middle across each, as written
 * beside them they would be written over the next.
 */
export function fabBandLabelClasses(side: 'top' | 'bottom'): string {
  const across =
    '[&_[data-label]]:after:left-1/2! [&_[data-label]]:after:-translate-x-1/2! [&_[data-label]]:after:translate-y-0!';
  return side === 'top'
    ? `${across} [&_[data-label]]:after:top-[calc(100%+10px)]!`
    : `${across} [&_[data-label]]:after:top-auto! [&_[data-label]]:after:bottom-[calc(100%+10px)]!`;
}
