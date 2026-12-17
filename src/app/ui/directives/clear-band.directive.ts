import { DOCUMENT } from '@angular/common';
import { afterEveryRender, DestroyRef, Directive, ElementRef, inject } from '@angular/core';
import { ScreenPlacesService } from '@axe/application/ui/screen-places.service';

/** The style property that says how far up from the foot of the screen whatever stands over the band is clear of it. */
export const BAND_TOP_PROPERTY = '--axe-band-top';

/** The gap between the band and what stands over it, in pixels. */
const GAP_PX = 8;

/** Where a band that is drawn stands: its middle across the screen, and how far up its top is, in px. */
interface Standing {
  readonly middle: number;
  readonly top: number;
}

/**
 * Stands a band at the foot of the table clear of the windows floating there, as near the middle of the
 * table as they leave room, so that it covers neither what is being written nor what is being read. It
 * keeps its height, and goes back to the middle once there is room. How high it goes is written on the
 * page's root, for what else speaks from the foot of the table to stand over it, as `table-over-band-*` does.
 *
 * It is measured again after every render, as the window is resized, and as a pointer is let go, which is
 * when a window that was dragged stays where it is. The band is to be centred on its own left edge, as
 * `table-centre-x` with `-translate-x-1/2` does, which it stands by until it has been measured.
 */
@Directive({
  selector: '[appClearBand]',
  host: { '(window:resize)': 'stand(find())', '(document:pointerup)': 'stand(find())' },
})
export class ClearBandDirective {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly places = inject(ScreenPlacesService);
  private readonly root = inject(DOCUMENT).documentElement;

  constructor() {
    afterEveryRender({ earlyRead: () => this.find(), write: (standing) => this.stand(standing) });
    inject(DestroyRef).onDestroy(() => this.root.style.removeProperty(BAND_TOP_PROPERTY));
  }

  /** Where the band goes, or null while it is not drawn. */
  protected find(): Standing | null {
    const { width, height, top } = this.element.getBoundingClientRect();
    if (width < 1) return null;
    const fromFoot = Number.parseFloat(getComputedStyle(this.element).bottom) || 0;
    return { middle: this.places.clearAcross({ width, height }, top) + width / 2, top: fromFoot + height + GAP_PX };
  }

  protected stand(standing: Standing | null): void {
    if (!standing) return;
    write(this.element.style, 'left', standing.middle);
    write(this.root.style, BAND_TOP_PROPERTY, standing.top);
  }
}

function write(style: CSSStyleDeclaration, property: string, px: number): void {
  const value = `${Math.round(px)}px`;
  if (style.getPropertyValue(property) !== value) style.setProperty(property, value);
}
