import { computed, inject, Injectable, Signal } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ImageFile } from '@axe/core/storage/image-file';
import { GameCharacter } from '@axe/domain/character/game-character';

/**
 * The picture each piece shows on the table (`GameCharacter.imageFile`), for everything that draws it,
 * worked out in two steps: which picture, looked for through the whole of the piece's sheet once each
 * time the piece changes, and the image of it, looked up again as the files change.
 *
 * The piece on the page, its parts' picture and its drawing on the table each looked through the
 * sheet for its `ICON` again whenever the piece or the files changed, and in a large room being loaded
 * the files change every tenth of a second as its pictures come, which came to a second and more.
 * Each of them follows the piece's version and the files' as this does, and reads the picture in a
 * task after the change, by when those versions have moved, so what it reads here is what the piece
 * itself would answer.
 */
@Injectable({ providedIn: 'root' })
export class ShownPictureService {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly kept = new WeakMap<GameCharacter, Signal<ImageFile>>();

  /**
   * The picture a piece shows, as `GameCharacter.imageFile` gives it. Kept with the piece itself, so it
   * goes when the piece does, and a piece made again under the same identifier is worked out afresh.
   */
  imageFileOf(body: GameCharacter): ImageFile {
    let file = this.kept.get(body);
    if (!file) {
      const identifier = computed(() => {
        this.objectChange.versionOf(body.identifier)();
        return body.shownImageIdentifier;
      });
      file = computed(
        () => {
          this.objectChange.fileVersion();
          return GameCharacter.pictureOf(identifier());
        },
        { equal: () => false }
      );
      this.kept.set(body, file);
    }
    return file();
  }
}
