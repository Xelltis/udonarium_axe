import { DestroyRef, Directive, ElementRef, inject } from '@angular/core';
import { takesTypedText } from '@axe/core/input/typing-target';
import { isDomNode, isElementNode, isHtmlElement } from '@axe/core/util/dom-node';

/** What a label names, where the target of a press is among the words of one; null anywhere else. */
function labelledBy(target: EventTarget | null): HTMLElement | null {
  const label = isElementNode(target) ? target.closest('label') : null;
  const control = label?.control;
  return control && isDomNode(target) && !control.contains(target) ? control : null;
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
 * A press is followed from the pointer going down on the tool to the last thing it does, and the
 * focus is given back only from where that press puts it: from what was pressed, or from what a
 * label names where the words of the label were pressed. A focus the keyboard has moved elsewhere
 * along the tool meanwhile is not the press's and stays.
 *
 * The focus is given back as the pointer lets go, as the press is taken away, as it asks for the
 * browser's own menu, and at the click it makes: a mouse has moved the focus by the time it lets
 * go, a finger moves it only after, and a press on the words of a label moves it later still,
 * before the click the label may pass on to what it names. A press that makes no click is over as
 * it ends: one taken away, one that brings up the menu, and one with a button other than the main
 * one. While the pointer is down no click and no key ends the press. A mouse whose letting go was
 * never heard is the same pointer the next time it presses, and that press is followed afresh.
 *
 * Once the pointer of a main press has let go, its click is waited for, and the press is taken as
 * over at a key newly pressed or at the next press should the click never come, as after a finger
 * moves past a tap or drags the tool, or where a label does not pass its click on. A key held since
 * before and repeating is not newly pressed, and ends nothing. Until the press is over a click no
 * pointer made, on the very thing that was pressed, is taken for its own.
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

  /**
   * Follows a press that has just begun on the tool, unless one is being followed whose pointer is
   * still down. The same pointer going down again has ended that one on its way here.
   */
  private followPress(press: PointerEvent): void {
    if (this.pointerIsDown) return;
    this.forget?.();
    this.pointerIsDown = true;
    const page = this.element.ownerDocument;
    const pressed = press.target;
    const over = () => this.forget?.();

    const letGo = (event: PointerEvent) => {
      if (event.pointerId !== press.pointerId) return;
      this.pointerIsDown = false;
      this.giveFocusBack(pressed);
      if (event.type === 'pointercancel' || event.button !== 0) over();
    };
    const menuAsked = () => {
      this.giveFocusBack(pressed);
      over();
    };
    const clicked = (event: MouseEvent) => {
      if (this.pointerIsDown) return;
      this.giveFocusBack(pressed);
      if (!labelledBy(event.target)) over();
    };
    const keyed = (event: KeyboardEvent) => {
      if (!this.pointerIsDown && !event.repeat) over();
    };
    const pressedAgain = (event: PointerEvent) => {
      if (!this.pointerIsDown || event.pointerId === press.pointerId) over();
    };

    page.addEventListener('pointerup', letGo, true);
    page.addEventListener('pointercancel', letGo, true);
    page.addEventListener('contextmenu', menuAsked, true);
    page.addEventListener('click', clicked, true);
    page.addEventListener('keydown', keyed, true);
    page.addEventListener('pointerdown', pressedAgain, true);
    this.forget = () => {
      page.removeEventListener('pointerup', letGo, true);
      page.removeEventListener('pointercancel', letGo, true);
      page.removeEventListener('contextmenu', menuAsked, true);
      page.removeEventListener('click', clicked, true);
      page.removeEventListener('keydown', keyed, true);
      page.removeEventListener('pointerdown', pressedAgain, true);
      this.pointerIsDown = false;
      this.forget = null;
    };
  }

  /**
   * Takes the focus off what a press put it on: the thing pressed, or what holds it, or what the
   * label pressed names. A focus that is anywhere else is somebody else's, and one on a field text
   * is typed in is left for the typing.
   */
  private giveFocusBack(pressed: EventTarget | null): void {
    const held = this.element.ownerDocument.activeElement;
    if (!isHtmlElement(held) || !this.element.contains(held) || takesTypedText(held)) return;
    if (!isDomNode(pressed)) return;
    if (held.contains(pressed) || labelledBy(pressed) === held) held.blur();
  }
}
