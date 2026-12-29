import { signal } from '@angular/core';

/** How far a popover keeps from the edge of the window. */
const VIEWPORT_MARGIN = 8;

/** How far a popover sits from what it hangs off. */
const ANCHOR_GAP = 6;

/** Where a popover would like to sit against the thing it hangs off. */
export interface PopoverFit {
  /** The width it would like, narrowed where the window is narrower. */
  width: number;
  /** The least height worth opening at, so that a short window still shows something. */
  minHeight: number;
  /** The height it is to stand at, cut to the room there is; as high as what is in it needs where it is left out. */
  height?: number;
  /** The highest it stands by what is in it, however much room there is. */
  mostHeight?: number;
  /** Whether it lines up with the left or the right edge of the anchor, or sits centred on it. */
  align?: 'start' | 'end' | 'center';
  /**
   * The side it opens to wherever it fits there: upward, as what hangs off something at the foot of the
   * screen does, or downward, as a menu does; otherwise it opens to whichever side has the more room.
   */
  prefer?: 'up' | 'down';
}

/** The window a popover has to fit inside, which the tests hand over rather than read. */
export interface PopoverViewport {
  width: number;
  height: number;
}

/** Where a popover ends up: its size, and its corner in the window. */
export interface PopoverPlacement {
  width: number;
  maxHeight: number;
  left: number;
  top: number;
  /** Whether it opens upward, which happens when there is more room above than below. */
  opensUpward: boolean;
}

/**
 * Works out where a popover goes for the room the window has.
 *
 * It opens downward where there is room and upward where there is more room above, keeps a margin
 * from every edge, and is never given less than the height it says it needs, so a popover in a
 * short window overflows rather than collapsing to nothing.
 */
export function fitPopover(anchor: DOMRect, fit: PopoverFit, view: PopoverViewport, height: number): PopoverPlacement {
  const width = Math.min(fit.width, view.width - VIEWPORT_MARGIN * 2);
  const roomAbove = anchor.top - VIEWPORT_MARGIN - ANCHOR_GAP;
  const roomBelow = view.height - anchor.bottom - VIEWPORT_MARGIN - ANCHOR_GAP;
  const hasMoreAbove = roomBelow < roomAbove;
  const wanted = Math.min(height, fit.mostHeight ?? Infinity);
  const opensUpward =
    fit.prefer === 'up' ? roomAbove >= height || hasMoreAbove : hasMoreAbove && !(fit.prefer && roomBelow >= wanted);
  const maxHeight = Math.min(Math.max(fit.minHeight, opensUpward ? roomAbove : roomBelow), fit.mostHeight ?? Infinity);
  const standing = Math.min(height, maxHeight);
  const left =
    fit.align === 'start'
      ? anchor.left
      : fit.align === 'end'
        ? anchor.left + anchor.width - width
        : anchor.left + anchor.width / 2 - width / 2;
  const top = opensUpward ? anchor.top - ANCHOR_GAP - standing : anchor.bottom + ANCHOR_GAP;
  return {
    width,
    maxHeight,
    left: clamp(left, VIEWPORT_MARGIN, view.width - width - VIEWPORT_MARGIN),
    top: clamp(top, VIEWPORT_MARGIN, view.height - standing - VIEWPORT_MARGIN),
    opensUpward,
  };
}

/**
 * Puts a popover where it fits, against the thing it hangs off.
 *
 * The popover is measured where it stands before it is moved, since how tall it grows depends on
 * the width it is given. Answers where it was put.
 */
export function placePopover(popover: HTMLElement, anchor: DOMRect, fit: PopoverFit): PopoverPlacement {
  const window = popover.ownerDocument.defaultView ?? globalThis.window;
  const view = { width: window.innerWidth, height: window.innerHeight };
  popover.style.width = `${Math.min(fit.width, view.width - VIEWPORT_MARGIN * 2)}px`;
  popover.style.height = fit.height === undefined ? '' : `${fit.height}px`;
  popover.style.maxHeight = '';
  popover.style.left = '0px';
  popover.style.top = '0px';

  const origin = popover.getBoundingClientRect();
  const placed = fitPopover(anchor, fit, view, origin.height);
  popover.style.width = `${placed.width}px`;
  popover.style.maxHeight = `${placed.maxHeight}px`;
  popover.style.left = `${placed.left - origin.left}px`;
  popover.style.top = `${placed.top - origin.top}px`;
  return placed;
}

function clamp(value: number, lowest: number, highest: number): number {
  return Math.max(lowest, Math.min(value, highest));
}

/**
 * A popover that hangs off something on the page, and knows when to let go.
 *
 * It opens where it fits, what is in it one under another, closes on a press outside it, on Escape
 * and on nothing else, and stops listening once whatever owns it goes away. It listens on the page
 * its anchor stands in, so it works in a panel moved into a window of its own. A browser without the
 * popover API opens nothing and says so, which leaves the caller's own markup shut rather than half
 * drawn.
 */
export class AnchoredPopover {
  private readonly opened = signal(false);
  private readonly upward = signal(false);

  /** Whether it stands open, for the button that opens it to show as lit. */
  readonly isOpen = this.opened.asReadonly();

  /** Whether it stands over what it hangs off rather than under it, as it was last put. */
  readonly opensUpward = this.upward.asReadonly();

  /** The page it listens on while open: the one its anchor stands in, which may be another window's. */
  private watched: Document | null = null;

  constructor(
    private readonly anchor: () => HTMLElement,
    private readonly popover: () => HTMLElement | null,
    private readonly fit: PopoverFit | (() => PopoverFit)
  ) {}

  /** Opens it, or closes it where it already stands open. Whether it now stands open. */
  toggle(): boolean {
    if (this.opened()) {
      this.close();
      return false;
    }
    return this.show();
  }

  /** Opens it where it fits. False in a browser that cannot open one at all. */
  show(): boolean {
    const popover = this.popover();
    if (!popover || typeof popover.showPopover !== 'function') return false;
    popover.showPopover();
    popover.style.display = 'flex';
    popover.style.flexDirection = 'column';
    this.opened.set(true);
    this.place();
    this.watched = this.anchor().ownerDocument;
    this.watched.addEventListener('pointerdown', this.onPointerDown, true);
    this.watched.addEventListener('keydown', this.onKeyDown, true);
    this.watched.defaultView?.addEventListener('resize', this.onResize);
    return true;
  }

  /** Hides it and stops listening; nothing where it is already shut. */
  close(): void {
    if (!this.opened()) return;
    this.opened.set(false);
    this.stopWatching();
    const popover = this.popover();
    if (!popover) return;
    popover.style.display = '';
    popover.hidePopover();
  }

  /** Works out where it goes again, for one whose contents grew while it stood open. */
  place(): void {
    const popover = this.popover();
    if (!popover) return;
    const fit = typeof this.fit === 'function' ? this.fit() : this.fit;
    this.upward.set(placePopover(popover, this.anchor().getBoundingClientRect(), fit).opensUpward);
  }

  /** Stops listening, for whatever owns it to call as it goes away. */
  destroy(): void {
    this.stopWatching();
  }

  private readonly onPointerDown = (event: Event): void => {
    const target = event.target as Node;
    if (this.anchor().contains(target) || this.popover()?.contains(target)) return;
    this.close();
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    this.close();
  };

  private readonly onResize = (): void => this.place();

  private stopWatching(): void {
    const watched = this.watched;
    this.watched = null;
    if (!watched) return;
    watched.removeEventListener('pointerdown', this.onPointerDown, true);
    watched.removeEventListener('keydown', this.onKeyDown, true);
    watched.defaultView?.removeEventListener('resize', this.onResize);
  }
}
