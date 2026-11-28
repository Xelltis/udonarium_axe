import { DestroyRef, Directive, ElementRef, inject } from '@angular/core';
import { takesTypedText } from '@axe/core/input/typing-target';

/**
 * Whether a click on a label is still to be passed on to what the label names: a press on the words
 * of a label is followed by a second click, on its control, made once the control has the focus.
 */
function passesClickOn(target: EventTarget | null): boolean {
  const label = target instanceof Element ? target.closest('label') : null;
  const control = label?.control;
  return !!control && target instanceof Node && !control.contains(target);
}

/**
 * Marks a part of the screen as a tool of the table: something that stands over the table outside
 * any panel, and is pressed on the way to doing something on the table.
 *
 * A tool gives the focus back to the page once the pointer that pressed it has done pressing,
 * wherever it lets go and whichever of its buttons was down. The table reads its letters and the
 * arrows with the focus on nothing, so they answer as soon as the tool has been used, and Enter and
 * Space, which a focused button takes for itself, do not press the tool a second time.
 *
 * A press is followed from the pointer going down on the tool to the last thing it does. While the
 * pointer is down nothing else ends it, neither a key held with it nor another finger. The focus is
 * given back as the pointer lets go, and again at the click the press makes: a mouse has moved the
 * focus by the time it lets go, a finger moves it only after, and a press on the words of a label
 * moves it later still, before the click the label passes on. A press that makes no click is over
 * as it ends: one taken away, one that brings up the browser's own menu, and one with a button
 * other than the main one. Should the click of a main press never come, as after a finger drags
 * the tool, the press is taken as over at the next key or press.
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
  private pointerIsDown = false;

  constructor() {
    const pressed = (event: PointerEvent) => this.followPress(event);
    this.element.addEventListener('pointerdown', pressed, { passive: true });
    inject(DestroyRef).onDestroy(() => {
      this.element.removeEventListener('pointerdown', pressed);
      this.forget?.();
    });
  }

  /** Follows a press that has just begun on the tool, unless one is being followed whose pointer is still down. */
  private followPress(press: PointerEvent): void {
    if (this.pointerIsDown) return;
    this.forget?.();
    this.pointerIsDown = true;
    const page = this.element.ownerDocument;
    const over = () => this.forget?.();

    const letGo = (event: PointerEvent) => {
      if (event.pointerId !== press.pointerId) return;
      this.pointerIsDown = false;
      this.giveFocusBack();
      if (event.type === 'pointercancel' || event.button !== 0) over();
    };
    const menuAsked = () => {
      this.giveFocusBack();
      over();
    };
    const clicked = (event: MouseEvent) => {
      this.giveFocusBack();
      if (!passesClickOn(event.target)) over();
    };
    const somethingElse = () => {
      if (!this.pointerIsDown) over();
    };

    page.addEventListener('pointerup', letGo, true);
    page.addEventListener('pointercancel', letGo, true);
    page.addEventListener('contextmenu', menuAsked, true);
    page.addEventListener('click', clicked, true);
    page.addEventListener('keydown', somethingElse, true);
    page.addEventListener('pointerdown', somethingElse, true);
    this.forget = () => {
      page.removeEventListener('pointerup', letGo, true);
      page.removeEventListener('pointercancel', letGo, true);
      page.removeEventListener('contextmenu', menuAsked, true);
      page.removeEventListener('click', clicked, true);
      page.removeEventListener('keydown', somethingElse, true);
      page.removeEventListener('pointerdown', somethingElse, true);
      this.pointerIsDown = false;
      this.forget = null;
    };
  }

  private giveFocusBack(): void {
    const held = this.element.ownerDocument.activeElement;
    if (!(held instanceof HTMLElement) || !this.element.contains(held) || takesTypedText(held)) return;
    held.blur();
  }
}
