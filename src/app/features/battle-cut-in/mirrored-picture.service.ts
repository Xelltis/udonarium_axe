import { inject, Injectable } from '@angular/core';
import { PictureCopiesService } from '@axe/application/media/picture-copies.service';
import { mirroredPictureUrl } from '@axe/infrastructure/image/mirrored-picture';

/**
 * The pictures of fighters turned left for right, for the effects that cut a fighter's picture apart
 * and move the pieces, which a mirrored figure would otherwise come apart unmirrored in. Each is made
 * once and kept among the copies of pictures (`PictureCopiesService`), which let go of those not
 * asked for lately once many are kept.
 */
@Injectable({ providedIn: 'root' })
export class MirroredPictureService {
  private readonly copies = inject(PictureCopiesService);

  /**
   * The picture at a url turned left for right; empty until it has been made, and for one that
   * cannot be. Asking starts the making, and the answer changes as it is done.
   */
  of(url: string): string {
    return url.length > 0 ? this.copies.copyOf(`mirror\n${url}`, () => mirroredPictureUrl(url)) : '';
  }
}
