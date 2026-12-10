import { afterNextRender, Directive, ElementRef, inject } from '@angular/core';
import { isHtmlElement, viewSizeOf } from '@axe/core/util/dom-node';

/** How far a list hangs from what it opens from, as the lists of the toolbars are laid out to. */
const HANG_GAP_PX = 6;

/**
 * Marks a list a tool over the table opens out of its own box, as long as it is out: a tool docked at
 * an edge of the screen stands in front of the panels that float while it has one out, so that the
 * list is seen over them (the page's style sheet draws it so).
 */
export const TOOL_LIST_ATTRIBUTE = 'data-tool-list';

/** The side of what it opens from that a list hangs on, and the edge it lines up with. */
export interface HangPlace {
  /** It hangs over what it opens from rather than under it. */
  readonly up: boolean;
  /** It lines up with the right edge of what it opens from rather than the left. */
  readonly end: boolean;
}

/**
 * Where a list hangs from what it opens from, in the window it stands in: under it and lined up with
 * its left edge, as it is laid out, wherever it fits there. It hangs over it where it does not fit
 * under it and there is more room above, as from a toolbar docked at the foot of the screen, and
 * lines up with its right edge where it would run off the right of the window and there is more room
 * to the left, as from a toolbar docked down the right.
 */
export function hangPlace(
  from: { readonly top: number; readonly bottom: number; readonly left: number; readonly right: number },
  size: { readonly width: number; readonly height: number },
  view: { readonly width: number; readonly height: number }
): HangPlace {
  const roomBelow = view.height - from.bottom - HANG_GAP_PX;
  const roomAbove = from.top - HANG_GAP_PX;
  const roomRight = view.width - from.left;
  return {
    up: size.height > roomBelow && roomAbove > roomBelow,
    end: size.width > roomRight && from.right > roomRight,
  };
}

/**
 * Hangs a list a toolbar opens from one of its buttons toward the room the window has
 * ({@link hangPlace}), so that it is never drawn off the screen wherever the toolbar is put or docked,
 * and marks it as a list the tool has out (see `TOOL_LIST_ATTRIBUTE`).
 *
 * The list is laid out under what it opens from, absolutely against it; it is read once as it is
 * drawn, and turned over or across from there where it does not fit.
 */
@Directive({ selector: '[appHangToRoom]', host: { [TOOL_LIST_ATTRIBUTE]: '' } })
export class HangToRoomDirective {
  private readonly elementRef = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    afterNextRender({
      earlyRead: () => {
        const list = this.elementRef.nativeElement;
        const from = isHtmlElement(list.offsetParent) ? list.offsetParent : list.parentElement;
        if (!from) return null;
        return hangPlace(
          from.getBoundingClientRect(),
          { width: list.offsetWidth, height: list.offsetHeight },
          viewSizeOf(list)
        );
      },
      write: (place) => {
        if (!place) return;
        const style = this.elementRef.nativeElement.style;
        if (place.up) {
          style.top = 'auto';
          style.bottom = `calc(100% + ${HANG_GAP_PX}px)`;
        }
        if (place.end) {
          style.left = 'auto';
          style.right = '0px';
        }
      },
    });
  }
}
