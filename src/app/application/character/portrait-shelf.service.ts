import { inject, Injectable } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { portraitNameOf, usePortraitFolder } from '@axe/domain/character/character-portrait';
import { GameCharacter } from '@axe/domain/character/game-character';
import { portraitFolderInUse, portraitFolderOf, portraitFoldersOf } from '@axe/domain/character/portrait-folders';
import { EMPTY_PORTRAIT_SHELF, type PortraitShelf } from '@axe/domain/character/portrait-shelf';
import type { DataElement } from '@axe/domain/data/data-element';

/** Reads a character's portraits for the screens one is chosen on, and turns to another folder of them. */
@Injectable({ providedIn: 'root' })
export class PortraitShelfService {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly images = inject(ImageStorage);
  private readonly permission = inject(RolePermissionService);

  /**
   * The portraits of the character of this identifier; an empty shelf for a speaker that is none. Called
   * from a reactive context, it is read again as the character or the pictures change.
   */
  of(identifier: string): PortraitShelf {
    this.objectChange.fileVersion();
    this.objectChange.versionOf(identifier)();
    const pictures = this.characterOf(identifier)?.imageDataElement;
    if (!pictures) return EMPTY_PORTRAIT_SHELF;
    return {
      choices: (pictures.children as DataElement[]).map((picture, index) => ({
        index,
        name: portraitNameOf(picture),
        url: this.images.get(`${picture.value ?? ''}`)?.url ?? '',
        folder: portraitFolderOf(picture),
      })),
      folders: portraitFoldersOf(pictures).map(({ name }) => name),
      folder: portraitFolderInUse(pictures),
    };
  }

  /** Whether this seat may turn the character to another folder, or put its portraits in order. */
  mayKeep(identifier: string): boolean {
    const character = this.characterOf(identifier);
    return character !== null && this.permission.canHandle(character);
  }

  /** Turns the character to a folder of its portraits, or to all of them for the empty name; nothing for a seat that may not. */
  use(identifier: string, folder: string): void {
    const character = this.characterOf(identifier);
    if (character && this.mayKeep(identifier)) usePortraitFolder(character, folder);
  }

  private characterOf(identifier: string): GameCharacter | null {
    const found = this.objectStore.get(identifier);
    return found instanceof GameCharacter ? found : null;
  }
}
