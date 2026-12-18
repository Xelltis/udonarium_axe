import { DOCUMENT } from '@angular/common';
import { afterEveryRender, computed, DestroyRef, Directive, ElementRef, inject } from '@angular/core';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';

/** The style property that says how far up from the foot of the screen the top of the band stands, a gap over it. */
export const BAND_TOP_PROPERTY = '--axe-band-top';

/** How narrow the table's part of the screen is, in pixels, for what is in a band to be drawn small (`tight-band:`). */
const NARROW_PX = 720;

/** The gap between the band and what stands over it, in pixels. */
const GAP_PX = 8;

/**
 * A band at the foot of the table, standing in the middle of it as `table-centre-x` with `-translate-x-1/2`
 * stands it, over whatever else is there. How high it goes is written on the page's root, for the other
 * bands that speak from the foot of the table to stand over it, as `table-over-band-*` does, and is taken
 * off once it goes. Where the table's part of the screen is narrow, the band is marked for what is in it to
 * be drawn small.
 *
 * It is measured again after every render, as it changes size, and as the window is resized.
 */
@Directive({
  selector: '[appFootBand]',
  host: { '(window:resize)': 'stand(find())', '[attr.data-band-narrow]': "narrow() ? '' : null" },
})
export class FootBandDirective {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly dock = inject(PanelDockService);
  private readonly root = inject(DOCUMENT).documentElement;

  protected readonly narrow = computed(() => this.dock.tableRange().width < NARROW_PX);

  constructor() {
    afterEveryRender({ earlyRead: () => this.find(), write: (top) => this.stand(top) });
    inject(DestroyRef).onDestroy(() => this.root.style.removeProperty(BAND_TOP_PROPERTY));
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(() => this.stand(this.find()));
    watch.observe(this.element);
    inject(DestroyRef).onDestroy(() => watch.disconnect());
  }

  /** How far up from the foot of the screen the band's top stands, a gap over it; null while it is not drawn. */
  protected find(): number | null {
    const { width, height } = this.element.getBoundingClientRect();
    if (width < 1) return null;
    const fromFoot = Number.parseFloat(getComputedStyle(this.element).bottom) || 0;
    return fromFoot + height + GAP_PX;
  }

  protected stand(top: number | null): void {
    if (top === null) return;
    const value = `${Math.round(top)}px`;
    if (this.root.style.getPropertyValue(BAND_TOP_PROPERTY) !== value)
      this.root.style.setProperty(BAND_TOP_PROPERTY, value);
  }
}
