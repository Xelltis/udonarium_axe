import { afterNextRender, DestroyRef, Directive, ElementRef, inject, input } from '@angular/core';
import { placePopover, type PopoverFit } from '@axe/ui/anchored-popover';

/** The least height worth opening at: a few rows, the rest of them to be scrolled to. */
const LEAST_HEIGHT = 96;

/** What is written on it as it is lifted, which is taken off again as it is put back. */
const LIFTED = ['position', 'inset', 'margin', 'width', 'height', 'maxHeight', 'left', 'top'] as const;

/**
 * Keeps a small menu or box that opens from a button where it can be seen whole, wherever the button stands: it is lifted
 * over the page, so that no panel cuts off what runs past its edge, opens under what it hangs off or over it where there
 * is no room below, and is no higher than fits. It hangs off the nearest thing about it that is positioned, and lines up
 * with its right edge, or its left for `start`, as its own classes would have it.
 *
 * It is out for as long as it is drawn; one within a `details`, for as long as that is open. In a panel turned to another
 * side of the table, and in a browser that cannot lift anything over the page, it stands where its classes put it.
 */
@Directive({ selector: '[appStaysInView]' })
export class StaysInViewDirective {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  readonly align = input<'start' | 'end' | ''>('', { alias: 'appStaysInView' });

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const { element } = this;
      const anchor = positionedAbout(element);
      if (!anchor || typeof element.showPopover !== 'function') return;
      const page = element.ownerDocument;
      const view = page.defaultView ?? window;
      const details = element.closest('details');

      const place = () => {
        if (element.matches(':popover-open')) this.place(anchor);
      };
      const show = () => {
        if (isTurned(anchor)) return;
        element.popover = 'manual';
        Object.assign(element.style, { position: 'fixed', inset: 'auto', margin: '0' });
        element.showPopover();
        this.place(anchor);
      };
      const hide = () => {
        if (element.popover === null) return;
        if (element.matches(':popover-open')) element.hidePopover();
        element.popover = null;
        for (const one of LIFTED) element.style[one] = '';
      };
      const turn = () => (details?.open ? show() : hide());
      // Where it hangs is moved by the scrolling of anything about it, and as a panel is carried by its bar.
      const carried = ({ buttons }: PointerEvent) => {
        if (buttons !== 0) place();
      };

      if (!details || details.open) show();
      details?.addEventListener('toggle', turn);
      page.addEventListener('scroll', place, { capture: true, passive: true });
      page.addEventListener('pointermove', carried, { passive: true });
      view.addEventListener('resize', place);
      destroyRef.onDestroy(() => {
        details?.removeEventListener('toggle', turn);
        page.removeEventListener('scroll', place, { capture: true });
        page.removeEventListener('pointermove', carried);
        view.removeEventListener('resize', place);
      });
    });
  }

  /** Puts it against what it hangs off, as wide and at most as high as its own classes have it. */
  private place(anchor: HTMLElement): void {
    const { style } = this.element;
    Object.assign(style, { width: '', maxHeight: '' });
    const mostHeight = parseFloat(getComputedStyle(this.element).maxHeight);
    const fit: PopoverFit = {
      width: this.element.getBoundingClientRect().width,
      minHeight: LEAST_HEIGHT,
      mostHeight: Number.isFinite(mostHeight) ? mostHeight : undefined,
      align: this.align() || 'end',
      prefer: 'down',
    };
    const top = this.element.scrollTop;
    placePopover(this.element, anchor.getBoundingClientRect(), fit);
    this.element.scrollTop = top;
  }
}

/** The nearest thing about an element that is positioned, which its own place is laid out from. */
function positionedAbout(element: HTMLElement): HTMLElement | null {
  let about = element.parentElement;
  while (about && getComputedStyle(about).position === 'static') about = about.parentElement;
  return about;
}

/** Whether something stands in a panel turned to face another side of the table, which nothing lifted out of it would. */
function isTurned(element: HTMLElement): boolean {
  const panel = element.closest<HTMLElement>('[data-testid="ui-panel"]');
  return panel !== null && parseFloat(panel.style.rotate || '0') % 360 !== 0;
}
