import { inject, Injectable, InjectionToken, Injector, Type } from '@angular/core';
import { ImageService } from '@axe/application/storage/image.service';
import type { FloorPictureSource } from '@axe/application/tabletop/floor-picture.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { whileInSight } from '@axe/application/ui/out-of-sight-windows';
import type { GameObject } from '@axe/core/sync/game-object';
import { loadImage } from '@axe/core/util/load-image';
import { floorPictureNameOf } from '@axe/domain/tabletop/floor-picture';
import { loadFileSelecter } from '@axe/ui/components/file-selecter/file-selecter-loader';

/** How long a picture chosen is waited for to learn its size, before it is laid square. */
const SIZE_WAIT_MS = 5000;

/**
 * Fetches the dialogue a picture is chosen in, the first time it is asked for. The specs hand in one of
 * their own.
 */
export const FLOOR_PICTURE_PICKER_LOADER = new InjectionToken<() => Promise<Type<unknown>>>(
  'FLOOR_PICTURE_PICKER_LOADER',
  { providedIn: 'root', factory: () => loadFileSelecter }
);

/**
 * Asks for a picture to lay on the floor, out of the room's pictures, and answers it with what it is
 * called and how large it is, as a picture laid on the floor is made of it.
 */
@Injectable({ providedIn: 'root' })
export class FloorPicturePickerService {
  private readonly modals = inject(ModalService);
  private readonly images = inject(ImageService);
  private readonly loadPicker = inject(FLOOR_PICTURE_PICKER_LOADER);
  private readonly injector = inject(Injector);

  /**
   * Asks for a picture, and answers it named after its file, without the file's kind, with its size in
   * its own pixels where it can be read in time; null where the asking is dropped. Asked for a picture
   * already laid, to change it, the dialogue goes unanswered once this seat may no longer know of that
   * one, as a window about it would (see `whileInSight`), and opens nothing where it may not already.
   */
  async pick(about?: GameObject): Promise<FloorPictureSource | null> {
    const kept = about ? whileInSight(this.injector, about) : null;
    if (about && !kept) return null;
    const identifier = await this.modals
      .openLazy<string>(this.loadPicker, undefined, undefined, kept?.signal)
      .catch(() => null)
      .finally(() => kept?.stop());
    if (!identifier) return null;
    const image = this.images.getEmptyOr(identifier);
    return { identifier, name: floorPictureNameOf(image.name), size: await sizeOf(image.url) };
  }
}

/** How large the picture at a URL is in its own pixels, or null where it cannot be read in time. */
async function sizeOf(url: string): Promise<{ width: number; height: number } | null> {
  if (!url) return null;
  try {
    const image = await loadImage(url, { timeoutMs: SIZE_WAIT_MS });
    return image.naturalWidth > 0 && image.naturalHeight > 0
      ? { width: image.naturalWidth, height: image.naturalHeight }
      : null;
  } catch {
    return null;
  }
}
