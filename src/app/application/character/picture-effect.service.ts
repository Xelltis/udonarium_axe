import { inject, Injectable } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PICTURE_EFFECT_PRESETS, type PictureEffectPresetId } from '@axe/domain/character/picture-effect';
import { type PictureEffectChange, pictureEffectsChangedBy } from '@axe/domain/character/picture-effect-words';

/**
 * How a seat comes to change the effects on a piece's picture: by its own hand on the piece, through
 * a menu, the panel, a hotbar slot or an AI, or by a line of chat aimed at the piece with `t:`.
 */
export type PictureEffectReach = 'hand' | 'aimed';

/**
 * Lays effects on a piece's picture and takes them off again.
 *
 * Changing them makes no sound and says nothing in the chat: the picture shows it.
 */
@Injectable({ providedIn: 'root' })
export class PictureEffectService {
  private readonly rolePermission = inject(RolePermissionService);

  /**
   * Whether this seat may change the effects on a piece's picture: one that may handle the piece
   * (`RolePermissionService.canHandle`), the game master and a player, but not a guest, and a player the
   * room keeps to their own pieces only on their own and those everyone may use. A part takes none of
   * its own, as it shows its body's. Every way of changing them asks here.
   *
   * A line of chat aimed at the piece with `t:` (`reach` of `'aimed'`) may change those of any piece,
   * for any seat that may change the table, as such a line changes the values and the buffs of any
   * piece it is aimed at, whoever holds it, and stays in the chat for everyone to read.
   */
  mayChange(piece: GameCharacter, reach: PictureEffectReach = 'hand'): boolean {
    if (reach === 'aimed') return this.rolePermission.canEditTabletop() && !piece.isWrittenAsPart;
    return this.rolePermission.canHandle(piece) && !piece.isWrittenAsPart;
  }

  /**
   * Lays the effects a code names on the piece in place of those it had, for a seat that may. What
   * a later version laid on it that this one does not know is kept.
   */
  set(piece: GameCharacter, code: string, reach: PictureEffectReach = 'hand'): void {
    this.apply(piece, { kind: 'lay', code }, reach);
  }

  /**
   * Makes a change asked of the piece's effects, for a seat that may, as `pictureEffectsChangedBy`
   * makes it: lays those of a code in place of those it had, puts a kind in place of the one of its
   * family, takes a family's off, or takes every one off. Nothing is sent where nothing changes.
   */
  apply(piece: GameCharacter, change: PictureEffectChange, reach: PictureEffectReach = 'hand'): void {
    if (!this.mayChange(piece, reach)) return;
    const next = pictureEffectsChangedBy(piece.pictureEffects, change);
    if (next !== (piece.pictureEffects ?? '')) piece.pictureEffects = next;
  }

  /** Shows the piece in one of the states named in {@link PICTURE_EFFECT_PRESETS}, for a seat that may. */
  applyPreset(piece: GameCharacter, preset: PictureEffectPresetId): void {
    const found = PICTURE_EFFECT_PRESETS.find((one) => one.id === preset);
    if (found) this.set(piece, found.code);
  }

  /** Takes every effect off the piece's picture, those of a later version too, for a seat that may. */
  clear(piece: GameCharacter, reach: PictureEffectReach = 'hand'): void {
    this.apply(piece, { kind: 'clear' }, reach);
  }
}
