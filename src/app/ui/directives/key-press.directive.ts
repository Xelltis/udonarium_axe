import { booleanAttribute, Directive, ElementRef, inject, input } from '@angular/core';

/**
 * Lets the keyboard press what a pointer can and that is no button of its own, as a row of a list, a
 * swatch or a picture: Tab stops at it, and Enter or Space press it as a click does.
 *
 * A key pressed in a field or on a button inside it is left to that, and so is one with a modifier,
 * which is a shortcut of the page. Set to false it is passed over, as something that cannot be pressed now.
 */
@Directive({
  selector: '[appKeyPress]',
  host: {
    '[attr.tabindex]': 'appKeyPress() ? 0 : null',
    '(keydown.enter)': 'press($event)',
    '(keydown.space)': 'press($event)',
  },
})
export class KeyPressDirective {
  /** Whether it can be pressed now; so with the attribute alone. */
  readonly appKeyPress = input(true, { transform: (set: unknown) => (set === '' ? true : booleanAttribute(set)) });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected press(event: Event): void {
    if (event.target !== this.host || !this.appKeyPress()) return;
    event.preventDefault();
    event.stopPropagation();
    this.host.click();
  }
}
