import { TranslateFn } from '@axe/application/i18n/translate.token';
import { ContextMenuAction, ContextMenuSeparator } from '@axe/application/ui/context-menu.service';
import type { GameCharacter } from '@axe/domain/character/game-character';
import {
  PICTURE_EFFECT_PRESETS,
  type PictureEffectPresetId,
  pictureEffectPresetOf,
} from '@axe/domain/character/picture-effect';

/**
 * Whether the menus of the pieces offer the effects on their pictures yet, a piece's own and that of
 * several chosen together. They are offered once the table draws them, so that no entry is given
 * that changes nothing to be seen.
 */
export const PICTURE_EFFECTS_OFFERED = true;

/** What the menu asks of whatever changes the effects on a piece's picture, as `PictureEffectService` does. */
export interface PictureEffectChanger {
  mayChange(piece: GameCharacter): boolean;
  applyPreset(piece: GameCharacter, preset: PictureEffectPresetId): void;
  clear(piece: GameCharacter): void;
}

/**
 * The entry that lays effects on the pictures of the pieces, gathered under one entry: the states
 * they may be shown in by name, the one all of them show ticked, then taking every effect off, to
 * be picked while any of them carries one. Where a way to choose them one by one is given, it comes
 * before taking them off. It changes those of the pieces the changer lets it, passing over the rest,
 * and is left out where it lets it change none. A piece's own menu and the menu of several pieces
 * chosen together both build it here.
 *
 * No entry names a piece, so the menu says nothing of a piece whose name is kept back.
 */
export function buildPictureEffectMenu(
  pieces: readonly GameCharacter[],
  changer: PictureEffectChanger,
  t: TranslateFn,
  onChooseInDetail?: () => void
): ContextMenuAction[] {
  const changed = pieces.filter((piece) => changer.mayChange(piece));
  if (changed.length === 0) return [];
  const shown = changed.map((piece) => pictureEffectPresetOf(piece.pictureEffects));
  const allShow = (preset: PictureEffectPresetId) => shown.every((one) => one === preset);
  const presets: ContextMenuAction[] = PICTURE_EFFECT_PRESETS.map((preset) => ({
    name: (allShow(preset.id) ? '✔ ' : '') + t(`feature.character.pictureEffect.preset.${preset.id}`),
    action: () => {
      for (const piece of changed) changer.applyPreset(piece, preset.id);
    },
  }));
  return [
    {
      name: t('feature.character.pictureEffect.menu'),
      action: undefined,
      subActions: [
        ...presets,
        ContextMenuSeparator,
        ...(onChooseInDetail
          ? [{ name: t('feature.character.pictureEffect.chooseInDetail'), action: onChooseInDetail }]
          : []),
        {
          name: t('feature.character.pictureEffect.clear'),
          enabled: changed.some((piece) => (piece.pictureEffects ?? '') !== ''),
          action: () => {
            for (const piece of changed) changer.clear(piece);
          },
        },
      ],
    },
  ];
}
