import { inject, Injectable, InjectionToken } from '@angular/core';
import { PictureCopiesService } from '@axe/application/media/picture-copies.service';
import { stillEffectPictureUrl } from '@axe/infrastructure/image/still-effect-picture';
import { stillPictureCode } from '@axe/infrastructure/replay/picture-effect-painter';

/**
 * Makes a copy of the picture at a url with the effects a code names laid into it held still, as an
 * object url; null where none can be made. A spec stands its own in for the one that reads pictures.
 */
export const PICTURE_STILL_MAKER = new InjectionToken<(url: string, code: string) => Promise<string | null>>(
  'PICTURE_STILL_MAKER',
  { providedIn: 'root', factory: () => stillEffectPictureUrl }
);

/**
 * The pictures of pieces with the effects on them held still, for what shows a piece's picture
 * away from the table, which draws the effects itself: the pieces a piece's picture is cut into as it
 * goes down, and the figures on the stage of an exchange. Each is made once for its picture and its
 * effects, and kept among the copies of pictures (`PictureCopiesService`), which let go of those not
 * asked for lately once many are kept.
 */
@Injectable({ providedIn: 'root' })
export class PictureStillsService {
  private readonly make = inject(PICTURE_STILL_MAKER);
  private readonly copies = inject(PictureCopiesService);

  /**
   * The picture at a url as a piece with the effects a code names shows it held still: the url itself
   * where they change nothing a still picture shows, as none do. Otherwise empty until the copy has
   * been made, and for one that cannot be, so that a picture the effects darken, tint or fade is
   * never shown without them. Asking starts the making, and the answer changes as it is done.
   */
  urlOf(url: string, code: string): string {
    const effects = stillPictureCode(code);
    if (url.length < 1 || effects.length < 1) return url;
    return this.copies.copyOf(`still\n${effects}\n${url}`, () => this.make(url, effects));
  }
}
