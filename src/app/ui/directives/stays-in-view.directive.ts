import { afterNextRender, DestroyRef, Directive, ElementRef, inject } from '@angular/core';

/** How far it keeps from the side of the window. */
const MARGIN = 8;

/**
 * Keeps something that opens beside what it hangs off from running past the side of the window: it is moved over by as
 * much as it would, which on a phone may be most of its width. Placed again whenever the window is resized.
 */
@Directive({ selector: '[appStaysInView]' })
export class StaysInViewDirective {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const view = this.element.ownerDocument.defaultView ?? window;
      const place = () => this.place(view);
      place();
      view.addEventListener('resize', place);
      destroyRef.onDestroy(() => view.removeEventListener('resize', place));
    });
  }

  private place(view: Window): void {
    this.element.style.translate = '';
    const { left, right } = this.element.getBoundingClientRect();
    const over = Math.max(0, right - (view.innerWidth - MARGIN));
    const short = Math.max(0, MARGIN - (left - over));
    if (short !== over) this.element.style.translate = `${short - over}px 0`;
  }
}
