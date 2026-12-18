import { computed, Directive, ElementRef, inject, signal } from '@angular/core';

/** How much taller than wide a picture is from which it is taken for a whole figure, whose head is to be shown. */
const FIGURE_RATIO = 1.3;

/**
 * Draws a picture as a face is drawn in a small frame, which is what tells one from another at that size:
 * one of a whole figure near to its head, and any other filling the frame from its middle. Which it is
 * shows once it has been loaded.
 */
@Directive({
  selector: 'img[appFacePicture]',
  host: {
    '[style.object-position]': 'stands()',
    '[style.transform]': 'isFigure() ? "scale(1.7)" : "none"',
    '[style.transform-origin]': 'stands()',
    '(load)': 'measure()',
  },
})
export class FacePictureDirective {
  private readonly picture = inject<ElementRef<HTMLImageElement>>(ElementRef).nativeElement;

  protected readonly isFigure = signal(false);
  protected readonly stands = computed(() => (this.isFigure() ? '50% 4%' : '50% 50%'));

  protected measure(): void {
    const { naturalWidth, naturalHeight } = this.picture;
    this.isFigure.set(naturalHeight / naturalWidth >= FIGURE_RATIO);
  }
}
