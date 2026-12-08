import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { PiecePlaceService } from '@axe/application/tabletop/piece-place.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { closeWhenOffTheTable } from '@axe/application/ui/close-when-off-the-table';
import { ModalService } from '@axe/application/ui/modal.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { ImageFile } from '@axe/core/storage/image-file';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { RangeArea } from '@axe/domain/tabletop/range';
import { NgSelectWindowDirective } from '@axe/ui/directives/ng-select-window.directive';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { TranslocoModule } from '@jsverse/transloco';
import { NgOptionComponent, NgSelectComponent } from '@ng-select/ng-select';

@Component({
  selector: 'range-docking-character',
  templateUrl: './range-docking-character.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgSelectComponent, FormsModule, NgOptionComponent, NgSelectWindowDirective, SafePipe, TranslocoModule],
})
export class RangeDockingCharacterComponent {
  private readonly panelService = inject(PanelService);
  private readonly piecePlace = inject(PiecePlaceService);
  private readonly modalService = inject(ModalService);
  private readonly objectStore = inject(ObjectStore);
  private readonly imageStorage = inject(ImageStorage);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly vision = inject(VisionService);
  private readonly names = inject(PieceNameService);
  private readonly permission = inject(RolePermissionService);

  tabletopObject: RangeArea | null = null;

  readonly sendFrom = signal('');

  /**
   * The pieces the range may be docked to: those on the table this seat sees, by name, and may handle
   * (`RolePermissionService.canHandle`). A range following a piece answers for it as the piece does, so
   * one docked to a piece this seat may not handle would be out of its reach from then on.
   */
  readonly gameCharacters = computed(() => {
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    const all = this.objectStore.getObjects<GameCharacter>(GameCharacter);
    for (const c of all) this.objectChange.versionOf(c.identifier)();
    return all.filter(
      (character) =>
        character.isVisibleOnTable &&
        this.vision.isTokenVisible(character) &&
        !this.names.isKept(character) &&
        this.permission.canHandle(character)
    );
  });

  constructor() {
    closeWhenOffTheTable();
    this.sendFrom.set(this.gameCharacters().length >= 1 ? this.gameCharacters()[0].identifier : '');
  }

  readonly imageFile = computed((): ImageFile => {
    this.objectChange.fileVersion();
    this.objectChange.versionOf(this.sendFrom())();
    const object = this.objectStore.get(this.sendFrom());
    if (object instanceof GameCharacter) {
      const image = this.imageStorage.get(object.imageDataElement?.children[0]?.value as string);
      return image ? image : ImageFile.Empty;
    }
    return ImageFile.Empty;
  });

  readonly portraitCount = computed((): number => {
    this.objectChange.versionOf(this.sendFrom())();
    const object = this.objectStore.get(this.sendFrom());
    if (object instanceof GameCharacter) {
      return object.imageDataElement?.children.length ?? 0;
    }
    return 0;
  });

  /**
   * Docks the range to the character picked in the list, so it follows that piece about the table,
   * and closes the panel. With no character picked, or one this seat may no longer dock it to
   * ({@link gameCharacters}), the panel only closes.
   */
  follow() {
    if (!this.tabletopObject) return;
    const object = this.objectStore.get(this.sendFrom());
    if (object instanceof GameCharacter && this.gameCharacters().includes(object)) {
      SoundEffect.play(PresetSound.lock);
      this.tabletopObject.followingCharacterIdentifier = object.identifier;
      this.piecePlace.follow(this.tabletopObject);
    }
    this.panelService.close();
  }

  /** Closes the panel without docking the range. */
  cancel() {
    this.panelService.close();
  }
}
