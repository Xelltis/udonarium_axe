import { Injectable, signal, WritableSignal } from '@angular/core';
import { BoundedMap } from '@axe/core/util/bounded-map';
import { AlphaMask } from '@axe/domain/ui/see-through';
import { readAlphaMask } from '@axe/infrastructure/image/alpha-mask-reader';

/** How many pictures' sizes are kept, well above the pictures one table shows. */
const KEPT = 512;

/** How big a picture is, in its own pixels. */
export interface PictureSize {
  readonly width: number;
  readonly height: number;
}

/**
 * How big each picture is, learnt by loading it once, so a piece drawn from its picture's
 * proportions is laid out the same way by everything that lays it out.
 *
 * A picture asked about for the first time is answered as unknown and loaded; its size is known
 * from the time it has come, and {@link version} goes up then. A picture that cannot be loaded
 * stays unknown. How opaque it is at each point is read once it has come too, for a press on a
 * clear part of a piece's picture to pass through it.
 */
@Injectable({ providedIn: 'root' })
export class PictureSizeService {
  private readonly masks = new Map<string, AlphaMask | null>();
  private readonly sizes = new BoundedMap<string, WritableSignal<PictureSize | null>>(KEPT, (url) =>
    this.masks.delete(url)
  );
  private readonly changes = signal(0);

  /** Goes up each time a picture's size comes to be known. */
  readonly version = this.changes.asReadonly();

  /**
   * How big the picture at a URL is, or null while that is not known. Read in a signal's reckoning,
   * it follows that picture alone: what is worked out from it is worked out again as its size comes
   * to be known, and not as each of the other pictures' does.
   */
  sizeOf(url: string): PictureSize | null {
    if (!url) return null;
    let size = this.sizes.get(url);
    if (!size) {
      size = signal<PictureSize | null>(null);
      this.sizes.set(url, size);
      this.load(url, size);
    }
    return size();
  }

  /** How opaque the picture at a URL is at each point, or null while that is not known or cannot be read. */
  maskOf(url: string): AlphaMask | null {
    return this.masks.get(url) ?? null;
  }

  /**
   * Loads a picture to learn its size, told to whatever asked even where so many others were asked
   * about meanwhile that it was let go of, which asks about it afresh then.
   */
  private load(url: string, size: WritableSignal<PictureSize | null>): void {
    if (typeof Image !== 'function') return;
    const picture = new Image();
    picture.onload = () => {
      if (!(picture.naturalWidth > 0) || !(picture.naturalHeight > 0)) return;
      if (this.sizes.get(url) === size) {
        this.masks.set(url, readAlphaMask(picture, picture.naturalWidth, picture.naturalHeight));
      }
      size.set({ width: picture.naturalWidth, height: picture.naturalHeight });
      this.changes.update((version) => version + 1);
    };
    picture.src = url;
  }
}
