import { Injectable, signal } from '@angular/core';
import { RecentCopies } from '@axe/core/util/recent-copies';

/**
 * As many copies of pictures as are kept at once, the still copies with effects laid in and the turned
 * copies together: the table makes still copies of up to 16 pieces ahead of their going down, an
 * exchange stands up to 5 fighters, each with a still copy and a turned copy, and the pieces of a
 * defeat across an area may be cut at once. Twice that and more leaves room for the states coming
 * and going on them a few times over, each change a copy of its own, while what is kept stays within
 * some tens of pictures, each at most the size of the picture copied.
 */
export const MOST_PICTURE_COPIES = 64;

/**
 * How long after a copy was last asked for it is taken to be on screen, and is not let go of however
 * many are kept: longer than an exchange on the battle stage plays, which asks for its copies as it
 * opens and then shows them throughout, and than any cut of a picture lasts.
 */
export const PICTURE_COPY_IN_USE_MS = 30_000;

/**
 * The copies made of the pictures pieces are drawn with away from the table, kept for the session by a
 * key of their own: the copies with the effects on a picture held still, and the pictures turned left
 * for right. No more than {@link MOST_PICTURE_COPIES} are kept, those asked for least lately let go of
 * first and their object urls revoked, but never one asked for in the last
 * {@link PICTURE_COPY_IN_USE_MS}. One let go of is made again when it is asked for again.
 */
@Injectable({ providedIn: 'root' })
export class PictureCopiesService {
  private readonly copies = new RecentCopies(MOST_PICTURE_COPIES, PICTURE_COPY_IN_USE_MS, releaseCopy);
  private readonly kept = signal(0);

  /**
   * The copy kept under a key, made by `make` the first time it is asked for: empty until it has been
   * made, and for one that could not be. Asking marks it as in use, and starts the making; the answer
   * changes as it is done.
   */
  copyOf(key: string, make: () => Promise<string | null>): string {
    this.kept();
    const copy = this.copies.use(key);
    if (copy !== undefined) return copy;
    if (this.copies.begin(key)) {
      void make().then(
        (made) => this.keep(key, made ?? ''),
        () => this.keep(key, '')
      );
    }
    return '';
  }

  private keep(key: string, copy: string): void {
    this.copies.keep(key, copy);
    this.kept.update((count) => count + 1);
  }
}

/** Lets go of a copy let go of: its object url, where it has one. */
function releaseCopy(copy: string): void {
  if (copy.startsWith('blob:')) URL.revokeObjectURL(copy);
}
