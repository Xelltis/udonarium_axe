import { DOCUMENT } from '@angular/common';
import { afterNextRender, computed, DestroyRef, Directive, ElementRef, inject } from '@angular/core';
import { FootBandsService } from '@axe/application/ui/foot-bands.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';

/** How narrow the table's part of the screen is, in pixels, for what is in a band to be drawn small (`tight-band:`). */
const NARROW_PX = 720;

/** The gap between the band and what stands over it, in pixels. */
const GAP_PX = 8;

/**
 * A band at the foot of the table, standing in the middle of it as `table-centre-x` with `-translate-x-1/2`
 * stands it, over whatever else is there. How high it goes is told to the page for the other bands that speak
 * from the foot of the table to stand over it (see {@link FootBandsService}). Where the table's part of the
 * screen is narrow, the band is marked for what is in it to be drawn small.
 *
 * To measure it has the page laid out anew, so it is measured only once something it hangs on has changed: its
 * size, the size of the window, or what is written on the page's root, by which it is stood with `table-bottom-*`
 * over what is docked at the foot of the screen and over the chat of a phone.
 */
@Directive({
  selector: '[appFootBand]',
  host: { '(window:resize)': 'measure()', '[attr.data-band-narrow]': "narrow() ? '' : null" },
})
export class FootBandDirective {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly dock = inject(PanelDockService);
  private readonly bands = inject(FootBandsService);

  protected readonly narrow = computed(() => this.dock.tableRange().width < NARROW_PX);

  constructor() {
    const root = inject(DOCUMENT).documentElement;
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => this.measure());
    const written = new MutationObserver(() => this.measure());
    written.observe(root, { attributes: true, attributeFilter: ['style'] });
    const sizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => this.measure());
    sizes?.observe(this.element, { box: 'border-box' });
    destroyRef.onDestroy(() => {
      written.disconnect();
      sizes?.disconnect();
      this.bands.leave(this);
    });
  }

  /** Tells how far up from the foot of the screen the band's top stands, a gap over it; nothing while it is not drawn. */
  protected measure(): void {
    const { width, height } = this.element.getBoundingClientRect();
    if (width < 1) return;
    const fromFoot = Number.parseFloat(getComputedStyle(this.element).bottom) || 0;
    this.bands.stand(this, fromFoot + height + GAP_PX);
  }
}
