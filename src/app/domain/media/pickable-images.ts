import type { ImageFile } from '@axe/core/storage/image-file';
import { canBrowseImage, type ImageSight, ImageTag } from '@axe/domain/media/image-tag';
import { isAccountAvatar } from '@axe/domain/peer/account-avatar';

/**
 * The pictures a seat may pick, out of those held, as the screen's picker offers them: every one but
 * the avatars of accounts, which are no pictures of the room's, and those {@link canBrowseImage} keeps
 * from the seat.
 *
 * A picture has a tag of its own only once somebody files it, keeps it back or the like, so one just
 * added has none, and is among these all the same.
 */
export function pickableImages(images: readonly ImageFile[], sight: ImageSight): ImageFile[] {
  return images.filter(
    (image) => !isAccountAvatar(image.identifier) && canBrowseImage(ImageTag.get(image.identifier), sight)
  );
}
