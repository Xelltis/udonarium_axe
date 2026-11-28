import { fitToolbarNames } from '@axe/ui/toolbar-names';

/** How far a toolbar keeps from the side edges of the window, in px. */
const EDGE_GAP_PX = 8;

/** The widest a toolbar that names its tools is drawn on a window with room to spare, in px. */
const MOST_WIDTH_PX = 1100;

/**
 * The widest a toolbar that names its tools is drawn. It leaves that gap at both sides of a narrow
 * window, and on a wide one stops short of the menu button in one top corner and the widgets in
 * the other. The names are written only as far as they fit within it on one row; a bar too wide
 * for it with no name written at all wraps, as the bar that names nothing does on a narrow window.
 */
export const TOOLBAR_MOST_WIDTH = `min(100vw - ${EDGE_GAP_PX * 2}px, ${MOST_WIDTH_PX}px)`;

/** The same width in px, on a window `windowWidth` wide. */
export function toolbarRoom(windowWidth: number): number {
  return Math.min(windowWidth - EDGE_GAP_PX * 2, MOST_WIDTH_PX);
}

/**
 * Where across the window a toolbar stands when it is `width` wide and was left at `home`: at home
 * where it fits there with a gap at each side, and otherwise moved in by as little as leaves that
 * gap. A toolbar let go nearer the edge than the gap is drawn in from it at once, the same as one
 * that grew there, so it does not shift later when something else has it settled.
 */
export function toolbarLeft(home: number, width: number, windowWidth: number): number {
  const most = Math.max(EDGE_GAP_PX, windowWidth - width - EDGE_GAP_PX);
  return Math.min(Math.max(home, EDGE_GAP_PX), most);
}

/** Where an element has been put across the window, read from what was written on it; null where nothing was. */
function leftOf(element: HTMLElement): number | null {
  const left = Number.parseFloat(element.style.left);
  return Number.isFinite(left) ? left : null;
}

/**
 * Where a toolbar was put, kept apart from where it is drawn, and how much of it is written out.
 *
 * A toolbar grows and shrinks as it is turned from one lineup to another, and a wider one may not
 * fit where a narrower one stood. It is then drawn moved in, and goes back to where it was put once
 * it fits there again, so turning it there and back leaves it where it was. One that names its
 * tools writes as many of the names as fit on one row, and is placed by the width that leaves it.
 *
 * Where it was put changes only when a hand moves it: not when it is pressed and let go where it
 * stands, and not when it is taken off the screen and brought back, however it was drawn then.
 */
export class ToolbarHome {
  private home: number | null = null;
  private heldAt: number | null = null;
  private held = false;

  /** Leaves the toolbar where the hand that has taken hold of it has it, until it is let go. */
  hold(element: HTMLElement): void {
    this.held = true;
    this.heldAt = leftOf(element);
  }

  /**
   * Takes the toolbar back from the hand. Where the hand moved it to is where it was put from now
   * on; pressed and let go where it stood, it was put nowhere new. Either way it is settled again,
   * since what it holds may have changed while it was held.
   */
  release(element: HTMLElement): void {
    const left = leftOf(element);
    if (this.held && left !== null && left !== this.heldAt) this.home = left;
    this.held = false;
    this.settle(element);
  }

  /**
   * Writes the names that fit on one row, then draws the toolbar at home, or moved in from there by
   * what its width now needs. A toolbar in the hand keeps its place and only has its names fitted.
   *
   * One put nowhere yet is put where it already stands, or in the middle of the window where it
   * stands nowhere, by the width its fitted names leave it.
   *
   * Its width is read with it stood at the left of the window: where it stands narrows the room it
   * is laid out in, and read from further in it would wrap before it had to and measure narrow.
   */
  settle(element: HTMLElement): void {
    fitToolbarNames(element, toolbarRoom(window.innerWidth));
    if (this.held) return;
    const stood = this.home ?? leftOf(element);
    element.style.left = `${EDGE_GAP_PX}px`;
    const width = element.offsetWidth;
    this.home = stood ?? Math.max(EDGE_GAP_PX, (window.innerWidth - width) / 2);
    element.style.left = `${toolbarLeft(this.home, width, window.innerWidth)}px`;
  }

  /**
   * Settles the toolbar now and again whenever what it holds or the room it has changes: a tool
   * added or taken away, a name written in another language, the window made wider or narrower,
   * and the icons' font arriving after the first drawing. Returns what stops the watching.
   *
   * What the bar holds is watched on the page itself rather than through what draws it, so a part
   * of the bar that draws itself, such as whose turn it is, is fitted like the rest; and the change
   * is answered before the page is painted, so the bar is never seen a row taller on the way.
   *
   * It is called for each element the toolbar is drawn as: one brought back after being taken off
   * the screen is settled where the toolbar was put, in no hand.
   */
  follow(element: HTMLElement): () => void {
    let following = true;
    const settle = () => {
      if (following) this.settle(element);
    };
    this.held = false;
    const watcher = new MutationObserver(settle);
    watcher.observe(element, { childList: true, characterData: true, subtree: true });
    window.addEventListener('resize', settle);
    void (document as Partial<Document>).fonts?.ready.then(settle);
    settle();
    return () => {
      following = false;
      watcher.disconnect();
      window.removeEventListener('resize', settle);
    };
  }
}
