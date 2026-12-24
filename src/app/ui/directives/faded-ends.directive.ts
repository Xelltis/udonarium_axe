import {
  afterRenderEffect,
  booleanAttribute,
  DestroyRef,
  Directive,
  ElementRef,
  inject,
  input,
  signal,
} from '@angular/core';

/** How far in from an end the fading reaches, in pixels. */
const FADE_PX = 28;

/**
 * Fades the ends of a row that slides along where there is more of it past them, or the top and the foot of
 * one laid out in lines that scrolls, so that what is out of sight is known to be there. Which way it goes on
 * is told by its `data-goes-on`, `x` or `y`, for whoever lays it out. It is measured anew as it is slid, as it
 * changes size, and as what it is given changes, which is to be whatever says what stands in the row.
 */
@Directive({
  selector: '[appFadedEnds]',
  host: { '[style.mask-image]': 'fade()', '[attr.data-goes-on]': 'way()', '(scroll)': 'measure()' },
})
export class FadedEndsDirective {
  private readonly row = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  readonly appFadedEnds = input<unknown>();
  /** Whether it does slide along or scroll: one laid out whole has nothing past its ends. */
  readonly fadesEnds = input(true, { transform: booleanAttribute });

  protected readonly fade = signal<string | null>(null);
  protected readonly way = signal<'x' | 'y' | null>(null);

  constructor() {
    afterRenderEffect(() => {
      this.appFadedEnds();
      this.fadesEnds();
      this.measure();
    });
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(() => this.measure());
    watch.observe(this.row);
    inject(DestroyRef).onDestroy(() => watch.disconnect());
  }

  protected measure(): void {
    const { scrollLeft, scrollWidth, clientWidth, scrollTop, scrollHeight, clientHeight } = this.row;
    const way = !this.fadesEnds() ? null : scrollWidth - clientWidth > 1 ? 'x' : this.isTooTall() ? 'y' : null;
    this.way.set(way);
    if (!way) {
      this.fade.set(null);
      return;
    }
    const [at, all, seen] =
      way === 'x' ? [scrollLeft, scrollWidth, clientWidth] : [scrollTop, scrollHeight, clientHeight];
    const from = at > 1 ? `transparent, #000 ${FADE_PX}px` : '#000';
    const to = all - seen - at > 1 ? `#000 calc(100% - ${FADE_PX}px), transparent` : '#000';
    this.fade.set(`linear-gradient(to ${way === 'x' ? 'right' : 'bottom'}, ${from}, ${to})`);
  }

  /** Whether there is more of it than it is tall for, where it scrolls up and down. */
  private isTooTall(): boolean {
    const { scrollHeight, clientHeight } = this.row;
    return scrollHeight - clientHeight > 1 && /auto|scroll/.test(getComputedStyle(this.row).overflowY);
  }
}
