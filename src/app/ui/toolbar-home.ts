import type { WidgetSpot } from '@axe/application/ui/widget-layout.service';
import type { TableRange } from '@axe/domain/ui/panel-dock';
import { DRAG_CLICK_SLACK_PX } from '@axe/ui/directives/draggable.directive';
import { isTouchPress } from '@axe/ui/directives/input-handler';
import { fitToolbarNames } from '@axe/ui/toolbar-names';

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

/** The widest a toolbar that names its tools is drawn on a window with room to spare, in px. */
const MOST_WIDTH_PX = 1100;

/**
 * The widest a toolbar that names its tools is drawn. It leaves that gap at both sides of a narrow
 * table, and on a wide one stops short of the menu button in one top corner and the widgets in
 * the other. The names are written only as far as they fit within it on one row; a bar too wide
 * for it with no name written at all wraps, as the bar that names nothing does on a narrow window.
 */
export const TOOLBAR_MOST_WIDTH = `min(var(--axe-table-width) - ${EDGE_GAP_PX * 2}px, ${MOST_WIDTH_PX}px)`;

/**
 * How far across a mouse may shift a toolbar between pressing it and letting it go and still have
 * only pressed it, in px: a press is seldom perfectly still.
 */
const PRESS_SLACK_PX = 3;

/** The same for a finger, which drifts further over a tap: as far as a mouse may go and still click. */
const TAP_SLACK_PX = DRAG_CLICK_SLACK_PX;

/** The same width in px, on a table `tableWidth` wide. */
export function toolbarRoom(tableWidth: number): number {
  return Math.min(tableWidth - EDGE_GAP_PX * 2, MOST_WIDTH_PX);
}

/**
 * Where across the window a toolbar stands when it is `width` wide and was left at `home`: at home
 * where it fits there with a gap at each side of the table's part of the screen, and otherwise
 * moved in by as little as leaves that gap.
 */
export function toolbarLeft(home: number, width: number, range: Pick<TableRange, 'left' | 'right'>): number {
  const least = range.left + EDGE_GAP_PX;
  const most = Math.max(least, range.right - width - EDGE_GAP_PX);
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
 * Where a toolbar was put, kept apart from where it is drawn, and how much of it is written out.
 *
 * A toolbar grows and shrinks as it is turned from one lineup to another, and a wider one may not
 * fit where a narrower one stood. It is then drawn moved in, and goes back to where it was put once
 * it fits there again, so turning it there and back leaves it where it was. One that names its
 * tools writes as many of the names as fit on one row, and is placed by the width that leaves it.
 *
 * A toolbar is first put where a hand last put it in this browser, as `kept` says, and otherwise in
 * the middle of the table by the width it has then, and grows and shrinks from there. After that only
 * a hand moving it changes where it was put, but for the once the middle is taken again because it
 * was first taken before the icons' font had arrived.
 *
 * It is drawn within the table's part of the screen, read from `range` each time it is settled:
 * panels docked at the sides move it in from them as they would a wider lineup, a band docked at the
 * top or the bottom moves it down or up out of the band, and it goes back to where it was put once
 * they are gone. Where it was put down the window is kept the same way; until a hand puts it anywhere
 * it stands a little under the top of the table's part of the screen (see `toolbarFirstTop`).
 *
 * A toolbar docked at an edge of the screen itself, or let go of to be, as `docked` says, is drawn
 * where docking has it: it only has its names fitted to the width it is drawn at there, and where it
 * was put is kept for it to come back to.
 */
export class ToolbarHome {
  private home: number | null = null;
  /** Where down the window a hand put it, or null for one no hand has moved up or down. */
  private homeTop: number | null = null;
  private guessed = false;
  private heldAt: number | null = null;
  private heldTop: number | null = null;
  private held = false;
  private slack = PRESS_SLACK_PX;
  private followed: HTMLElement | null = null;

  constructor(
    private readonly range: () => TableRange,
    private readonly docked: () => boolean = () => false,
    kept: WidgetSpot | null = null
  ) {
    if (!kept) return;
    this.home = kept.left;
    this.homeTop = kept.top;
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
   * pressed and was put nowhere new that way. Either way it is settled again, since what it holds may have changed while it was
   * held.
   */
  release(element: HTMLElement): void {
    if (this.docked()) this.held = false;
    const left = leftOf(element);
    const moved = left !== null && (this.heldAt === null || Math.abs(left - this.heldAt) > this.slack);
    if (this.held && moved) {
      this.home = left;
      this.guessed = false;
    }
    const top = topOf(element);
    if (this.held && top !== null && (this.heldTop === null || Math.abs(top - this.heldTop) > this.slack)) {
      this.homeTop = top;
    }
    this.held = false;
    this.settle(element);
  }

  /**
   * Writes the names that fit on one row, then draws the toolbar at home, or moved in from there by
   * what its width now needs and out of the bands docked at the top and the bottom. A toolbar in the
   * hand keeps its place and only has its names fitted, and so does a docked one, to the width it is
   * drawn at.
   *
   * One put nowhere yet is put in the middle of the table, by the width its fitted names leave it.
   *
   * Its width is read with it stood at the left of the window: where it stands narrows the room it
   * is laid out in, and read from further in it would wrap before it had to and measure narrow.
   */
  settle(element: HTMLElement): void {
    if (this.docked()) {
      fitToolbarNames(element, Number.parseFloat(element.style.width) || element.offsetWidth);
      return;
    }
    const range = this.range();
    fitToolbarNames(element, toolbarRoom(range.width));
    if (this.held) return;
    element.style.left = `${EDGE_GAP_PX}px`;
    const width = element.offsetWidth;
    if (this.home === null) {
      this.home = Math.max(range.left + EDGE_GAP_PX, range.left + (range.width - width) / 2);
      this.guessed = !iconsDrawn(element);
    }
    const left = toolbarLeft(this.home, width, range);
    const top = toolbarTop(this.homeTop ?? toolbarFirstTop(width, range), element.offsetHeight, range);
    element.style.left = `${left}px`;
    element.style.top = `${top}px`;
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
