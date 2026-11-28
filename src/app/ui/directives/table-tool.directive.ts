import { DestroyRef, Directive, ElementRef, inject } from '@angular/core';
import { takesTypedText } from '@axe/core/input/typing-target';

/** What ends a press on the way, with the click that closes it still to come. */
const ENDS_OF_A_PRESS = ['pointerup', 'pointercancel', 'contextmenu'] as const;

/** What says the press is over and done with: its own click, a key, or the next press anywhere. */
const AFTER_A_PRESS = ['keydown', 'pointerdown'] as const;

/**
 * Marks a part of the screen as a tool of the table: something that stands over the table outside
 * any panel, and is pressed on the way to doing something on the table.
 *
 * A tool gives the focus back to the page once the pointer that pressed it has done pressing,
 * wherever it lets go and whichever of its buttons was down. The table reads its letters and the
 * arrows with the focus on nothing, so they answer as soon as the tool has been used, and Enter and
 * Space, which a focused button takes for itself, do not press the tool a second time.
 *
 * The focus is given back as the pointer lets go, and again at the click that closes the press: a
 * mouse has moved the focus by the time it lets go, a finger moves it only after. A press that
 * brings up the browser's own menu never lets go on the page, and is taken as over when the menu
 * is asked for.
 *
 * A field of the tool that text is typed in keeps the focus. A press from the keyboard moves no
 * focus, the reader being on the way along the tool, and neither does a click a pointer never
 * made, as an aid for reading the screen makes one.
 *
 * What stands inside a panel is not a tool of the table: a panel is worked in, and the table's
 * letters are not read while the focus is left on anything of it.
 */
@Directive({ selector: '[appTableTool]' })
export class TableToolDirective {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private forget: (() => void) | null = null;

  constructor() {
    const pressed = () => this.followPress();
    this.element.addEventListener('pointerdown', pressed, { passive: true });
    inject(DestroyRef).onDestroy(() => {
      this.element.removeEventListener('pointerdown', pressed);
      this.forget?.();
    });
  }

  /**
   * Follows the press that has just begun on the tool to its end, anywhere on the page: the focus
   * is given back at each thing that ends it on the way and at its click, and the following stops
   * at the click, at a key, or at the next press, so that nothing later is taken for part of it.
   */
  private followPress(): void {
    this.forget?.();
    const page = this.element.ownerDocument;
    const giveBack = () => this.giveFocusBack();
    const done = () => this.forget?.();
    const closed = () => {
      done();
      giveBack();
    };
    for (const type of ENDS_OF_A_PRESS) page.addEventListener(type, giveBack, true);
    page.addEventListener('click', closed, true);
    this.forget = () => {
      for (const type of ENDS_OF_A_PRESS) page.removeEventListener(type, giveBack, true);
      for (const type of AFTER_A_PRESS) page.removeEventListener(type, done, true);
      page.removeEventListener('click', closed, true);
      this.forget = null;
    };
    for (const type of AFTER_A_PRESS) page.addEventListener(type, done, true);
  }

  private giveFocusBack(): void {
    const held = this.element.ownerDocument.activeElement;
    if (!(held instanceof HTMLElement) || !this.element.contains(held) || takesTypedText(held)) return;
    held.blur();
  }
}
