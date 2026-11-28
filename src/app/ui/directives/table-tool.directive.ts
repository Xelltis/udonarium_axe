import { DestroyRef, Directive, ElementRef, inject } from '@angular/core';

/** The kinds of `<input>` that are pressed or dragged and never typed in. */
const POINTED_INPUT_TYPES = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
]);

/** Whether text is typed where the focus is, so that taking the focus away would cut the typing short. */
function takesText(element: HTMLElement): boolean {
  if (element.isContentEditable) return true;
  const tag = element.tagName.toLowerCase();
  if (tag === 'textarea' || tag === 'select') return true;
  return tag === 'input' && !POINTED_INPUT_TYPES.has((element as HTMLInputElement).type);
}

/**
 * Marks a part of the screen as a tool of the table: something that stands over the table outside
 * any panel, and is pressed on the way to doing something on the table.
 *
 * A tool gives the focus back to the page once the pointer that pressed it lets go, wherever it
 * lets go and whichever of its buttons was down. The keys the table reads with the focus on
 * nothing, its letters, the arrows, Enter and Space, so answer as soon as the tool has been used,
 * and none of them presses the tool a second time. A field of the tool that text is typed in keeps
 * the focus. A press from the keyboard moves no focus, the reader being on the way along the tool,
 * and neither does a click a pointer never made, as an aid for reading the screen makes one.
 *
 * What stands inside a panel is not a tool of the table: a panel is worked in, and the table's
 * letters are not read while the focus is left on anything of it.
 */
@Directive({ selector: '[appTableTool]' })
export class TableToolDirective {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private forget: (() => void) | null = null;

  constructor() {
    const pressed = () => this.waitForRelease();
    this.element.addEventListener('pointerdown', pressed, { passive: true });
    inject(DestroyRef).onDestroy(() => {
      this.element.removeEventListener('pointerdown', pressed);
      this.forget?.();
    });
  }

  /** Listens, once, for the pointer that pressed the tool letting go or being taken away, anywhere on the page. */
  private waitForRelease(): void {
    this.forget?.();
    const page = this.element.ownerDocument;
    const released = () => {
      this.forget?.();
      this.giveFocusBack();
    };
    page.addEventListener('pointerup', released, true);
    page.addEventListener('pointercancel', released, true);
    this.forget = () => {
      page.removeEventListener('pointerup', released, true);
      page.removeEventListener('pointercancel', released, true);
      this.forget = null;
    };
  }

  private giveFocusBack(): void {
    const held = this.element.ownerDocument.activeElement;
    if (!(held instanceof HTMLElement) || !this.element.contains(held) || takesText(held)) return;
    held.blur();
  }
}
