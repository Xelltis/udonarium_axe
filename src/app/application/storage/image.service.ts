import { computed, inject, Injectable, Signal } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ImageFile } from '@axe/core/storage/image-file';
import { ImageStorage } from '@axe/core/storage/image-storage';

const skeletonImage: ImageFile = ImageFile.create('./assets/images/skeleton.png');

@Injectable({
  providedIn: 'root',
})
export class ImageService {
  private readonly imageStorage = inject(ImageStorage);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly followed = new Map<string, Signal<string>>();

  /** The picture named, or the skeleton placeholder when it is missing, unknown or empty. */
  getSkeletonOr(arg: ImageFile | string | null): ImageFile {
    if (!arg) return skeletonImage;
    const image = arg instanceof ImageFile ? arg : this.imageStorage.get(arg);
    return image && !image.isEmpty ? image : skeletonImage;
  }

  /** The picture named, or the empty image when it is missing, unknown or empty. */
  getEmptyOr(arg: ImageFile | string | null): ImageFile {
    if (!arg) return ImageFile.Empty;
    const image = arg instanceof ImageFile ? arg : this.imageStorage.get(arg);
    return image && !image.isEmpty ? image : ImageFile.Empty;
  }

  /**
   * Where the picture named is read from, as `getEmptyOr` gives it: nothing where it is missing,
   * unknown or empty. Read in a signal's reckoning, it follows that picture alone, so what is worked
   * out from it is worked out again as that picture comes or changes, and not as each of the other
   * files of a room being loaded comes.
   */
  urlOf(identifier: string): string {
    this.followedUrlOf(identifier)();
    return this.getEmptyOr(identifier).url;
  }

  /** Where a picture is read from, worked out again as the files change and told of only where it moved. */
  private followedUrlOf(identifier: string): Signal<string> {
    let url = this.followed.get(identifier);
    if (!url) {
      url = computed(() => {
        this.objectChange.fileVersion();
        return this.getEmptyOr(identifier).url;
      });
      this.followed.set(identifier, url);
    }
    return url;
  }
}
