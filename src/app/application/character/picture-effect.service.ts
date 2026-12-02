import { inject, Injectable } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { GameCharacter } from '@axe/domain/character/game-character';
import {
  PICTURE_EFFECT_PRESETS,
  type PictureEffectPresetId,
  readPictureEffects,
  writePictureEffects,
} from '@axe/domain/character/picture-effect';

/**
 * Lays effects on a piece's picture and takes them off again.
 *
 * Changing them makes no sound and says nothing in the chat: the picture shows it.
 */
@Injectable({ providedIn: 'root' })
export class PictureEffectService {
  private readonly rolePermission = inject(RolePermissionService);

  /**
   * Whether this seat may change the effects on a piece's picture: any seat that may change the
   * table, the game master's and a player's, but not a guest's. A part takes none of its own, as
   * it shows its body's. Every way of changing them asks here.
   */
  mayChange(piece: GameCharacter): boolean {
    return this.rolePermission.canEditTabletop() && !piece.isWrittenAsPart;
  }

  /**
   * Lays the effects a code names on the piece in place of those it had, for a seat that may. What
   * a later version laid on it that this one does not know is kept.
   */
  set(piece: GameCharacter, code: string): void {
    if (!this.mayChange(piece)) return;
    const next = writePictureEffects(readPictureEffects(code), piece.pictureEffects);
    if (next !== (piece.pictureEffects ?? '')) piece.pictureEffects = next;
  }

  /** Shows the piece in one of the states named in {@link PICTURE_EFFECT_PRESETS}, for a seat that may. */
  applyPreset(piece: GameCharacter, preset: PictureEffectPresetId): void {
    const found = PICTURE_EFFECT_PRESETS.find((one) => one.id === preset);
    if (found) this.set(piece, found.code);
  }

  /** Takes every effect off the piece's picture, those of a later version too, for a seat that may. */
  clear(piece: GameCharacter): void {
    if (!this.mayChange(piece) || !piece.pictureEffects) return;
    piece.pictureEffects = '';
  }
}
