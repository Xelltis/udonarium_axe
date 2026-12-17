import { DOCUMENT } from '@angular/common';
import { afterEveryRender, DestroyRef, Directive, ElementRef, inject, input } from '@angular/core';
import { ScreenPlacesService } from '@axe/application/ui/screen-places.service';

/** The style property that says how far up from the foot of the screen whatever stands over the band is clear of it. */
export const BAND_TOP_PROPERTY = '--axe-band-top';

/** The style property of a band that says how wide it may be where it stands and still be clear of the windows. */
export const BAND_ROOM_PROPERTY = '--axe-band-room';

/** The attribute of a band that has little of it, for what is in it to be drawn small (`tight-band:`). */
const NARROW_ATTRIBUTE = 'data-band-narrow';
/** How wide that is, in pixels. */
const NARROW_PX = 720;
/**
 * How much of a band, up from its foot, is to be clear. What opens over the rest of it covers what it opens
 * over, as the band is not to slip from under a pointer that opened it, nor to lay itself out narrower for
 * having grown taller, which would never come to rest.
 */
const FOOT_PX = 160;

/** The gap between the band and what stands over it, in pixels. */
const GAP_PX = 8;

/** Where a band that is drawn stands: its middle across the screen, how far up its top is, and how wide it may be, in px. */
interface Standing {
  readonly middle: number;
  readonly top: number;
  readonly room: number;
}

/**
 * Stands a band at the foot of the table clear of the windows floating there, as near the middle of the
 * table as they leave room, so that it covers neither what is being written nor what is being read. It
 * keeps its height, stands clear by its foot whatever opens over it, and goes back to the middle once there is room. How high it goes is written on the
 * page's root, for what else speaks from the foot of the table to stand over it, as `table-over-band-*` does.
 * How wide it may be there is written on the band itself, for one that can lay itself out narrower to do so,
 * and whether that is little, for it to draw what is in it small. What stands over a band keeps clear in the same
 * way, as `over`, and says nothing of how high it goes, as that is the band's to say.
 *
 * It is measured again after every render, as it changes size, as the window is resized, and as a pointer
 * is let go, which is when a window that was dragged stays where it is. The band is to be centred on its own left edge, as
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

  /** Whether it is a band itself, or stands over the one there is. */
  readonly appClearBand = input<'' | 'over'>('');

  constructor() {
    afterEveryRender({ earlyRead: () => this.find(), write: (standing) => this.stand(standing) });
    inject(DestroyRef).onDestroy(() => {
      if (this.appClearBand() !== 'over') this.root.style.removeProperty(BAND_TOP_PROPERTY);
    });
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(() => this.stand(this.find()));
    watch.observe(this.element);
    inject(DestroyRef).onDestroy(() => watch.disconnect());
  }

  /** Where the band goes, or null while it is not drawn. */
  protected find(): Standing | null {
    const { width, height, bottom } = this.element.getBoundingClientRect();
    if (width < 1) return null;
    const fromFoot = Number.parseFloat(getComputedStyle(this.element).bottom) || 0;
    const foot = Math.min(height, FOOT_PX);
    return {
      middle: this.places.clearAcross({ width, height: foot }, bottom - foot) + width / 2,
      top: fromFoot + height + GAP_PX,
      room: this.places.roomAcross(FOOT_PX, bottom - FOOT_PX),
    };
  }

  protected stand(standing: Standing | null): void {
    if (!standing) return;
    write(this.element.style, 'left', standing.middle);
    write(this.element.style, BAND_ROOM_PROPERTY, standing.room);
    this.element.toggleAttribute(NARROW_ATTRIBUTE, standing.room < NARROW_PX);
    if (this.appClearBand() !== 'over') write(this.root.style, BAND_TOP_PROPERTY, standing.top);
  }
}

function write(style: CSSStyleDeclaration, property: string, px: number): void {
  const value = `${Math.round(px)}px`;
  if (style.getPropertyValue(property) !== value) style.setProperty(property, value);
}
