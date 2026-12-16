import { afterEveryRender, Directive, ElementRef, inject, input } from '@angular/core';
import { isElementNode } from '@axe/core/util/dom-node';

/** Marks the text of the line being read, which scrolls in its box where the line is too long for it. */
export const VN_MESSAGE_TEXT_ATTRIBUTE = 'data-vn-message-text';

/**
 * Marks where typing stands in the text of the line being read, where the rest of the line stands unseen
 * after it; the text itself ends there where nothing is marked.
 */
const TYPED_END_SELECTOR = '[data-vn-typed-end]';

/**
 * The text of the line being read, wherever novel mode reads it: in a balloon, in the window at the
 * foot of the screen, over the whole screen, as narration, or under the picture of the room's own
 * notices.
 *
 * A line too long for the box it is read in scrolls in the box, the speaker's name staying over it,
 * and the end of it is kept in sight while it is typed out; once it is, it is left where the reader
 * scrolls it. How tall the text may grow is for its box to say: a box of a set height (the whole
 * screen, a balloon kept to its room) lets it shrink in a column, and a box that grows with its line
 * caps the text itself.
 *
 * The wheel over the text and a click on the line read on only where they do not work the text's
 * scrolling; see `wheelScrollsMessageText` and `pressOnMessageTextScrollbar`.
 */
@Directive({
  selector: '[appVnMessageText]',
  host: {
    'data-vn-message-text': '',
    class: 'block min-h-0 scrollbar-thin overflow-x-hidden overflow-y-auto overscroll-contain',
  },
})
export class VnMessageTextDirective {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** Whether the line is being typed out, the end of it kept in sight as it grows. */
  readonly typing = input(false, { alias: 'appVnMessageText' });

  constructor() {
    afterEveryRender({
      mixedReadWrite: () => {
        if (this.typing()) this.keepTypedInSight();
      },
    });
  }

  private keepTypedInSight(): void {
    const { element } = this;
    const end = element.querySelector(TYPED_END_SELECTOR);
    element.scrollTop = end
      ? end.getBoundingClientRect().bottom -
        element.getBoundingClientRect().top +
        element.scrollTop -
        element.clientHeight
      : element.scrollHeight;
  }
}

/** The text of the line being read that an event fell on, if it fell on one. */
function messageTextOf(event: Event): HTMLElement | null {
  return isElementNode(event.target) ? event.target.closest<HTMLElement>(`[${VN_MESSAGE_TEXT_ATTRIBUTE}]`) : null;
}

/**
 * Whether a turn of the wheel over the line being read scrolls its text rather than moving through
 * the lines: over the text of a line too long for its box, with more of it the way the wheel turns.
 */
export function wheelScrollsMessageText(event: WheelEvent): boolean {
  const text = messageTextOf(event);
  if (!text || event.deltaY === 0) return false;
  const further = event.deltaY < 0 ? text.scrollTop : text.scrollHeight - text.clientHeight - text.scrollTop;
  return further >= 1;
}

/**
 * Whether a press falls on the scrollbar of the text of the line being read, outside the part of
 * the text its content is drawn in: what the press ends in scrolls the text, and reads nothing on.
 */
export function pressOnMessageTextScrollbar(event: MouseEvent): boolean {
  const text = messageTextOf(event);
  if (!text) return false;
  const box = text.getBoundingClientRect();
  const x = event.clientX - box.left - text.clientLeft;
  const y = event.clientY - box.top - text.clientTop;
  return x < 0 || y < 0 || x > text.clientWidth || y > text.clientHeight;
}
