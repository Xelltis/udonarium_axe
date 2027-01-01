import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';

/** The style property that says how far up from the foot of the screen the top of the band stands, a gap over it. */
export const BAND_TOP_PROPERTY = '--axe-band-top';

/**
 * The bands standing at the foot of the table, and the one place the page's root is told how high they go, for what speaks
 * from the foot of the table to stand over them, as `table-over-band-*` does: as high as the highest of them, and nothing
 * with none. One band gives way to another with both there for a moment, and neither is to take off what the other says.
 */
@Injectable({ providedIn: 'root' })
export class FootBandsService {
  private readonly style = inject(DOCUMENT).documentElement.style;
  private readonly tops = new Map<object, number>();

  /** Takes in how far up from the foot of the screen what stands over a band is to start, in pixels. */
  stand(band: object, top: number): void {
    this.tops.set(band, Math.round(top));
    this.write();
  }

  /** Takes a band away. */
  leave(band: object): void {
    if (this.tops.delete(band)) this.write();
  }

  private write(): void {
    const value = this.tops.size > 0 ? `${Math.max(...this.tops.values())}px` : '';
    if (this.style.getPropertyValue(BAND_TOP_PROPERTY) === value) return;
    if (value) this.style.setProperty(BAND_TOP_PROPERTY, value);
    else this.style.removeProperty(BAND_TOP_PROPERTY);
  }
}
