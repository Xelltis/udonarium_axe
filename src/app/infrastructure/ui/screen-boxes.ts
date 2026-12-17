import type { ScreenBox } from '@axe/domain/ui/screen-box';

/**
 * Marks what stands over the table at the edges of the screen: the menu, the toolbars, the widgets,
 * the music player, and the bars novel mode lays over the screen. What is read in the middle of the
 * screen, as a balloon of novel mode is, keeps clear of everything marked, so none of it is drawn
 * over or under what is read. A part that comes and goes is marked only while it is out.
 */
export const SCREEN_EDGE_ATTRIBUTE = 'data-screen-edge';

/**
 * The value of `SCREEN_EDGE_ATTRIBUTE` that marks a part out only while it is used, as the menu's
 * sheet opened from its button is, which goes once a choice is made in it. What is read keeps clear
 * of it as of the rest; what opens to stay, as a panel, is not put out of its way. A part that stays
 * out through the choices made in it, as the menu's column of marks left out, is not marked so.
 */
export const SCREEN_EDGE_PASSING = 'passing';

/**
 * The boxes of what is marked as standing at the edges of the screen, as they are drawn now; one
 * drawn at no size is left out, and with `lasting` one out only while it is used (see
 * `SCREEN_EDGE_PASSING`). One of them looking for room of its own leaves itself out as `besides`.
 */
export function screenEdgeBoxes(document: Document, lasting = false, besides?: Element): ScreenBox[] {
  const marked = lasting
    ? `[${SCREEN_EDGE_ATTRIBUTE}]:not([${SCREEN_EDGE_ATTRIBUTE}='${SCREEN_EDGE_PASSING}'])`
    : `[${SCREEN_EDGE_ATTRIBUTE}]`;
  return boxesOf(document, marked, besides);
}

/**
 * Marks the frame of a panel that takes room on the screen, which a panel opening keeps clear of:
 * one framed and shown, as a cut-in or a panel drawn with no frame is not.
 */
export const PANEL_FRAME_ATTRIBUTE = 'data-panel-frame';

/** The boxes of the panels' frames marked as taking room (see `PANEL_FRAME_ATTRIBUTE`), as they are drawn now. */
export function panelFrameBoxes(document: Document): ScreenBox[] {
  return boxesOf(document, `[${PANEL_FRAME_ATTRIBUTE}]`);
}

/** The boxes of what a selector picks out, but for one, as drawn now; one drawn at no size is left out. */
function boxesOf(document: Document, selector: string, besides?: Element): ScreenBox[] {
  return Array.from(document.querySelectorAll(selector))
    .filter((element) => element !== besides)
    .map((element) => element.getBoundingClientRect())
    .filter((rect) => rect.width >= 1 && rect.height >= 1)
    .map(({ left, top, right, bottom }) => ({ left, top, right, bottom }));
}
