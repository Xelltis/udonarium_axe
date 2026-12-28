import { Directive, ElementRef, inject, input } from '@angular/core';

/**
 * Fills a slider from its lowest up to a value, for one that shows how much there is of something as well
 * as setting it. The span is the slider's own, so only the value is given: what the thumb stands at, while
 * it is dragged too.
 *
 * Chromium and Safari have no part of a track that ends at the thumb, so the styles of a slider
 * (`styles/input-range.css`) work out how far to fill it from what is written here.
 */
@Directive({
  selector: 'input[type=range][appSliderFill]',
  host: {
    '[style.--min]': 'lowest()',
    '[style.--max]': 'highest()',
    '[style.--val]': 'filledTo()',
  },
})
export class SliderFillDirective {
  /** What the slider is filled up to. Anything a peer may send can be given: what is no number fills none of it. */
  readonly appSliderFill = input.required<number | string | null | undefined>();

  private readonly slider = inject<ElementRef<HTMLInputElement>>(ElementRef).nativeElement;

  protected lowest(): number {
    return numberOr(this.slider.min, 0);
  }

  protected highest(): number {
    return numberOr(this.slider.max, 100);
  }

  protected filledTo(): number {
    return numberOr(this.appSliderFill(), this.lowest());
  }
}

/** A number as written, or another where nothing is or it is no number, as a slider reads its own ends. */
function numberOr(written: number | string | null | undefined, otherwise: number): number {
  const text = String(written ?? '').trim();
  const number = Number(text);
  return text !== '' && Number.isFinite(number) ? number : otherwise;
}
