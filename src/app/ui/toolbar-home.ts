import type { WidgetSpot } from '@axe/application/ui/widget-layout.service';
import type { TableRange } from '@axe/domain/ui/panel-dock';
import { DRAG_CLICK_SLACK_PX } from '@axe/ui/directives/draggable.directive';
import { isTouchPress } from '@axe/ui/directives/input-handler';
import { fitToolbarRow, showWholeToolbar, wantsMoreRoom } from '@axe/ui/toolbar-fit';

/** How far a toolbar keeps from the side edges of the table's part of the screen, in px. */
const EDGE_GAP_PX = 8;

/** How far down from the top of the table's part of the screen a toolbar stands before it is moved, in px. */
const FIRST_TOP_PX = 8;

/**
 * How much of each top corner of the screen is taken, in px: by the menu button in one and by the mark of the
 * recording in the other.
 */
const CORNER_PX = 88;

/** How far down a toolbar stands before it is moved where it would reach into a corner, in px: under both. */
const UNDER_CORNERS_PX = 68;

/** The widest a toolbar is drawn however wide the table is, in px. */
const MOST_WIDTH_PX = 1280;

/** Where a toolbar stands: over the table, or docked in a band along the top or the bottom or in a column at a side. */
export type ToolbarStand = 'afloat' | 'band' | 'column';

/**
 * How far across a mouse may shift a toolbar between pressing it and letting it go and still have
 * only pressed it, in px: a press is seldom perfectly still.
 */
const PRESS_SLACK_PX = 3;

/** The same for a finger, which drifts further over a tap: as far as a mouse may go and still click. */
const TAP_SLACK_PX = DRAG_CLICK_SLACK_PX;

/** How wide a toolbar may be drawn over a table `tableWidth` wide, keeping `gap` px from either side of it. */
export function toolbarRoom(tableWidth: number, gap = EDGE_GAP_PX): number {
  return Math.min(tableWidth - gap * 2, MOST_WIDTH_PX);
}

/** How wide a toolbar no hand has moved may be drawn over a table `tableWidth` wide: between the top corners of the screen. */
export function toolbarRoomAtTop(tableWidth: number): number {
  return toolbarRoom(tableWidth, CORNER_PX);
}

/**
 * Where across the window a toolbar stands when it is `width` wide and was left at `home`: at home
 * where it fits there with a gap at each side of the table's part of the screen, and otherwise
 * moved in by as little as leaves that gap.
 */
export function toolbarLeft(
  home: number,
  width: number,
  range: Pick<TableRange, 'left' | 'right'>,
  gap = EDGE_GAP_PX
): number {
  const least = range.left + gap;
  const most = Math.max(least, range.right - width - gap);
  return Math.min(Math.max(home, least), most);
}

/**
 * Where down the window a toolbar stands when it is `height` high and was left at `home`: at home
 * where that is within the table's part of the screen, and otherwise moved in. One left above it,
 * as a band docked at the top comes over it, is drawn the gap below the band; one that would reach
 * below it is drawn as low as it goes in it.
 */
export function toolbarTop(home: number, height: number, range: Pick<TableRange, 'top' | 'bottom'>): number {
  const top = home < range.top ? range.top + EDGE_GAP_PX : home;
  return Math.max(range.top, Math.min(top, range.bottom - height));
}

/**
 * How far down a toolbar `width` wide stands before a hand has moved it: along the top of the table's part of
 * the screen, or under the menu button and the mark of the recording where it is too wide to stand between them.
 */
export function toolbarFirstTop(width: number, range: Pick<TableRange, 'left' | 'right' | 'width'>): number {
  return width > range.width - CORNER_PX * 2 ? UNDER_CORNERS_PX : FIRST_TOP_PX;
}

/**
 * Whether the font a toolbar's icons are drawn in has arrived. Until it has, each icon is laid out
 * as wide as its name is long, and the bar measures far wider than it will be.
 */
function iconsDrawn(element: HTMLElement): boolean {
  const fonts = (document as Partial<Document>).fonts;
  const icon = element.querySelector('.material-icons');
  if (!fonts || !icon) return true;
  const style = getComputedStyle(icon);
  return fonts.check(`${style.fontSize} ${style.fontFamily}`);
}

/** Where a toolbar this wide stands in the middle of the table's part of the screen, a gap from its left at the least. */
function middle(width: number, range: TableRange): number {
  return Math.max(range.left + EDGE_GAP_PX, range.left + (range.width - width) / 2);
}

/** Where an element has been put across the window, read from what was written on it; null where nothing was. */
function leftOf(element: HTMLElement): number | null {
  const left = Number.parseFloat(element.style.left);
  return Number.isFinite(left) ? left : null;
}

/** Where an element has been put down the window, read from what was written on it; null where nothing was. */
function topOf(element: HTMLElement): number | null {
  const top = Number.parseFloat(element.style.top);
  return Number.isFinite(top) ? top : null;
}

/**
 * Where a toolbar was put, kept apart from where it is drawn, and how much of it is drawn out.
 *
 * A toolbar no hand has moved stands along the very top of the table's part of the screen, between the
 * menu button in one corner and the mark of the recording in the other, and what it holds is fitted to
 * that room (see `fitToolbarRow`): it is one row on every lineup, so it never comes down over what
 * stands under it, the order of turns first of all. It is put in the middle by the width it may come to
 * on its widest lineup, as `toGrow` says, and grows and shrinks to the right from there, so the switch
 * between the lineups is not carried off from under the pointer pressing it. What comes to stand on
 * every lineup, as whose turn it is, may move it left once, where the widest would no longer fit from
 * where it stands. It is put in the middle anew where the table's part of the screen changes, and once
 * the icons' font arrives, should it have been measured before. A table too narrow for even its last
 * tools between the corners has it stand under them.
 *
 * One a hand has moved, now or before in this browser as `kept` says, is where the hand put it and
 * nowhere else. A wider lineup may not fit there: it is then drawn moved in, and goes back once it
 * fits there again, so turning it there and back leaves it where it was. It is fitted to the whole
 * width of the table.
 *
 * It is drawn within the table's part of the screen, read from `range` each time it is settled:
 * panels docked at the sides move it in from them as they would a wider lineup, a band docked at the
 * top or the bottom moves it down or up out of the band, and it goes back to where it was put once
 * they are gone.
 *
 * A toolbar docked at an edge of the screen itself, or let go of to be, as `stand` says, is drawn
 * where docking has it: in a band it is only fitted to the width it is drawn at there, in a column it
 * is drawn whole, and where it was put is kept for it to come back to.
 */
export class ToolbarHome {
  private home: number | null = null;
  /** Where down the window a hand put it, or null for one no hand has moved up or down. */
  private homeTop: number | null = null;
  /** Whether a hand has put it anywhere. */
  private placed = false;
  /** The table's part of the screen across, as it was when a toolbar no hand has moved was put in the middle of it. */
  private middleOf = '';
  private guessed = false;
  private heldAt: number | null = null;
  private heldTop: number | null = null;
  private held = false;
  private slack = PRESS_SLACK_PX;
  private followed: HTMLElement | null = null;

  constructor(
    private readonly range: () => TableRange,
    private readonly stand: () => ToolbarStand = () => 'afloat',
    kept: WidgetSpot | null = null,
    private readonly toGrow: (element: HTMLElement) => number = () => 0
  ) {
    if (!kept) return;
    this.home = kept.left;
    this.homeTop = kept.top;
    this.placed = true;
  }

  /**
   * Leaves the toolbar where the hand that has taken hold of it has it, until it is let go. Whether
   * a finger or a mouse took hold is read from the press and kept for the letting go, which may
   * come with nothing to say.
   */
  hold(element: HTMLElement, press: Event): void {
    this.held = true;
    this.heldAt = leftOf(element);
    this.heldTop = topOf(element);
    this.slack = isTouchPress(press) ? TAP_SLACK_PX : PRESS_SLACK_PX;
  }

  /**
   * Takes the toolbar back from the hand, whether it let go or the drag was given up. Where the
   * hand moved it to across and down the window is where it was put from now on; let go within a
   * few pixels of where it was pressed each way, more for a finger than for a mouse, it was only
   * pressed and was put nowhere new that way. Either way it is settled again, since what it holds may
   * have changed while it was held.
   */
  release(element: HTMLElement): void {
    if (this.stand() !== 'afloat') this.held = false;
    const left = leftOf(element);
    const moved = left !== null && (this.heldAt === null || Math.abs(left - this.heldAt) > this.slack);
    if (this.held && moved) {
      this.home = left;
      this.placed = true;
      this.guessed = false;
    }
    const top = topOf(element);
    if (this.held && top !== null && (this.heldTop === null || Math.abs(top - this.heldTop) > this.slack)) {
      this.homeTop = top;
      this.placed = true;
    }
    this.held = false;
    this.settle(element);
  }

  /**
   * Fits the toolbar's row to the room it has, then draws it where it was put, or moved in from there
   * by what its width now needs and out of the bands docked at the top and the bottom. A toolbar in the
   * hand keeps its place and only has its row fitted, and so does a docked one.
   *
   * Its width is read with it stood at the left of the window: where it stands narrows the room it
   * is laid out in, and read from further in it would measure narrow.
   */
  settle(element: HTMLElement): void {
    const stand = this.stand();
    if (stand === 'column') {
      showWholeToolbar(element);
      return;
    }
    if (stand === 'band') {
      fitToolbarRow(element, element.offsetWidth);
      return;
    }
    const range = this.range();
    fitToolbarRow(element, this.placed ? toolbarRoom(range.width) : toolbarRoomAtTop(range.width));
    if (this.held) return;
    element.style.left = `${EDGE_GAP_PX}px`;
    const { left, top } = this.placed ? this.placeOfPut(element, range) : this.placeAtTop(element, range);
    element.style.left = `${left}px`;
    element.style.top = `${top}px`;
  }

  /** Where a toolbar a hand has put somewhere is drawn. */
  private placeOfPut(element: HTMLElement, range: TableRange): { left: number; top: number } {
    const width = element.offsetWidth;
    return {
      left: toolbarLeft(this.home ?? middle(width, range), width, range),
      top: toolbarTop(this.homeTop ?? toolbarFirstTop(width, range), element.offsetHeight, range),
    };
  }

  /** Where a toolbar no hand has moved is drawn, which is where it is put from then on. */
  private placeAtTop(element: HTMLElement, range: TableRange): { left: number; top: number } {
    let width = element.offsetWidth;
    const fits = width <= Math.ceil(toolbarRoomAtTop(range.width));
    if (!fits) {
      fitToolbarRow(element, toolbarRoom(range.width));
      width = element.offsetWidth;
    }
    const room = Math.max(width, fits ? toolbarRoomAtTop(range.width) : toolbarRoom(range.width));
    const widest = wantsMoreRoom(element) ? room : Math.min(width + this.toGrow(element), room);
    const across = `${range.left}|${range.right}`;
    if (this.home === null || this.middleOf !== across) {
      this.home = middle(widest, range);
      this.middleOf = across;
      this.guessed = !iconsDrawn(element);
    }
    this.home = toolbarLeft(this.home, widest, range, fits ? CORNER_PX : EDGE_GAP_PX);
    return {
      left: this.home,
      top: toolbarTop(fits ? FIRST_TOP_PX : UNDER_CORNERS_PX, element.offsetHeight, range),
    };
  }

  /**
   * Settles the toolbar now and again whenever what it holds or the room it has changes: a tool
   * added or taken away, a name written in another language, the window made wider or narrower,
   * and a font arriving after the first drawing. Returns what stops the watching.
   *
   * What the bar holds is watched on the page itself rather than through what draws it, so a part
   * of the bar that draws itself, such as whose turn it is, is fitted like the rest; and the change
   * is answered before the page is painted, so the bar is never seen a row taller on the way.
   *
   * A bar first put in the middle before its icons' font had arrived was measured too wide, and is
   * put in the middle again once the font is there, unless a hand has moved it since.
   *
   * It is called for each element the toolbar is drawn as: one brought back after being taken off
   * the screen is settled where the toolbar was put, in no hand. Called again for the same element,
   * as the room it has changes, a hand holding it keeps it, as one pulling it off a band at the top,
   * which goes as it is pulled off, still does.
   */
  follow(element: HTMLElement): () => void {
    const settle = () => this.settle(element);
    const fontsArrived = () => {
      if (this.guessed && iconsDrawn(element)) this.home = null;
      this.settle(element);
    };
    const fonts = (document as Partial<Document>).fonts;
    if (element !== this.followed) this.held = false;
    this.followed = element;
    const watcher = new MutationObserver(settle);
    watcher.observe(element, { childList: true, characterData: true, subtree: true });
    window.addEventListener('resize', settle);
    fonts?.addEventListener('loadingdone', fontsArrived);
    settle();
    return () => {
      watcher.disconnect();
      window.removeEventListener('resize', settle);
      fonts?.removeEventListener('loadingdone', fontsArrived);
    };
  }
}
