import { inject, Injectable } from '@angular/core';
import { ModelPictureService } from '@axe/application/media/model-picture.service';
import { downscaleImageBlob } from '@axe/core/storage/image-downscale';
import type { ImageFile } from '@axe/core/storage/image-file';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ModelStorage } from '@axe/core/storage/model-storage';
import { type StoredBytes, storedBytesOf } from '@axe/core/storage/stored-bytes';
import type { GameObject } from '@axe/core/sync/game-object';
import { Card } from '@axe/domain/card/card';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { Terrain } from '@axe/domain/tabletop/terrain';

/** The longer side of the pictures the shelf lists things by, in px. */
const THUMBNAIL_PX = 176;
/** The most bytes one may be, past which it was not made smaller and is left out. */
const THUMBNAIL_BYTES = 256 * 1024;

/** Makes the small picture the shelf lists a thing by. */
@Injectable({ providedIn: 'root' })
export class ShelfPictureService {
  private readonly images = inject(ImageStorage);
  private readonly models = inject(ModelStorage);
  private readonly modelPictures = inject(ModelPictureService);

  /**
   * The picture of a thing, small enough to list it by: the front of a card, a side of a block, the floor of
   * a table, the picture of anything else, or its 3D model as the list of models draws it. Nothing where it
   * has none.
   */
  async pictureOf(object: GameObject): Promise<StoredBytes | undefined> {
    try {
      const picture = await this.blobOf(object);
      const small = picture ? await downscaleImageBlob(picture, THUMBNAIL_PX) : null;
      return small && small.size <= THUMBNAIL_BYTES ? await storedBytesOf(small) : undefined;
    } catch {
      return undefined;
    }
  }

  private async blobOf(object: GameObject): Promise<Blob | null> {
    const image = this.imageOf(object);
    if (image?.blob) return image.blob;
    const url = image?.url || (await this.modelUrlOf(object));
    return url ? (await fetch(url)).blob() : null;
  }

  private imageOf(object: GameObject): ImageFile | null {
    if (object instanceof Card) return object.frontImage;
    if (object instanceof Terrain) return object.wallImage?.url ? object.wallImage : object.floorImage;
    if (object instanceof GameTable) return this.images.get(object.imageIdentifier);
    return (object as { imageFile?: ImageFile }).imageFile ?? null;
  }

  private async modelUrlOf(object: GameObject): Promise<string | null> {
    const { modelIdentifier } = object as { modelIdentifier?: unknown };
    const model = typeof modelIdentifier === 'string' && modelIdentifier ? this.models.get(modelIdentifier) : null;
    return model ? this.modelPictures.drawnPictureOf(model) : null;
  }
}
