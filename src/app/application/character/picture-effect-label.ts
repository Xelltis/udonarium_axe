import type { TranslateFn } from '@axe/application/i18n/translate.token';
import {
  PICTURE_EFFECT_COLOURS,
  pictureEffectPresetOf,
  readPictureEffects,
} from '@axe/domain/character/picture-effect';

/**
 * The effects a code names, told in a few words: the name of the state they are where they are
 * exactly one's, as the menus name it, and else each effect by its kind, with the colour after it
 * where it takes one, by its name or as written. Empty for a code naming none.
 */
export function pictureEffectsSaid(code: string, t: TranslateFn): string {
  const preset = pictureEffectPresetOf(code);
  if (preset) return t(`feature.character.pictureEffect.preset.${preset}`);
  return readPictureEffects(code)
    .map((effect) => {
      const kind = t(`feature.character.pictureEffect.kind.${effect.kind}`);
      if (!effect.colour) return kind;
      const named = (PICTURE_EFFECT_COLOURS as readonly string[]).includes(effect.colour);
      return `${kind}(${named ? t(`feature.character.pictureEffect.colour.${effect.colour}`) : effect.colour})`;
    })
    .join('・');
}
