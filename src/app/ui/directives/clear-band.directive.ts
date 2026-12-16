import { afterEveryRender, Directive, ElementRef, inject } from '@angular/core';
import { ScreenPlacesService } from '@axe/application/ui/screen-places.service';

/**
 * Stands a band at the foot of the table clear of the windows floating there, as near the middle of the
 * table as they leave room, so that it covers neither what is being written nor what is being read. It
 * keeps its height, and goes back to the middle once there is room.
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

  constructor() {
    afterEveryRender({ earlyRead: () => this.find(), write: (middle) => this.stand(middle) });
  }

  /** Where the middle of the band goes across the screen, in px, or null while it is not drawn. */
  protected find(): number | null {
    const { width, height, top } = this.element.getBoundingClientRect();
    if (width < 1) return null;
    return this.places.clearAcross({ width, height }, top) + width / 2;
  }

  protected stand(middle: number | null): void {
    if (middle === null) return;
    const left = `${Math.round(middle)}px`;
    if (this.element.style.left !== left) this.element.style.left = left;
  }
}
