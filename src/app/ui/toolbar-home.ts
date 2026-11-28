/** How far a toolbar keeps from the side edges of the window, in px. */
const EDGE_GAP_PX = 8;

/**
 * The widest a toolbar that names its tools is drawn; its buttons wrap past it. It leaves that gap
 * at both sides of a narrow window, and on a wide one stops short of the menu button in one top
 * corner and the widgets in the other, taking a second row instead.
 */
export const TOOLBAR_MOST_WIDTH = `min(100vw - ${EDGE_GAP_PX * 2}px, 1100px)`;

/**
 * Where across the window a toolbar stands when it is `width` wide and was left at `home`: at home
 * where it fits there, and otherwise moved in by as little as brings it wholly into the window.
 */
export function toolbarLeft(home: number, width: number, windowWidth: number): number {
  const most = Math.max(EDGE_GAP_PX, windowWidth - width - EDGE_GAP_PX);
  return Math.min(Math.max(home, EDGE_GAP_PX), most);
}

/**
 * Where a toolbar was put, kept apart from where it is drawn.
 *
 * A toolbar grows and shrinks as it is turned from one lineup to another, and a wider one may not
 * fit where a narrower one stood. It is then drawn moved in, and goes back to where it was put once
 * it fits there again, so turning it there and back leaves it where it was.
 */
export class ToolbarHome {
  private home: number | null = null;

  /** Takes where the toolbar stands now as where it was put: as it is first placed, and after a drag. */
  note(element: HTMLElement): void {
    const left = Number.parseFloat(element.style.left);
    this.home = Number.isFinite(left) ? left : null;
  }

  /**
   * Draws the toolbar at home, or moved in from there by what its width now needs.
   *
   * Its width is read with it stood at the left of the window: where it stands narrows the room it
   * is laid out in, and read from further in it would wrap before it had to and measure narrow.
   */
  settle(element: HTMLElement): void {
    if (this.home === null) this.note(element);
    if (this.home === null) return;
    element.style.left = `${EDGE_GAP_PX}px`;
    element.style.left = `${toolbarLeft(this.home, element.offsetWidth, window.innerWidth)}px`;
  }
}
