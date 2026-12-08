import {
  PICTURE_EFFECT_COLOURS,
  PICTURE_EFFECT_FAMILIES,
  PICTURE_EFFECT_KINDS,
  type PictureEffect,
  pictureEffect,
  type PictureEffectFamily,
  pictureEffectFamilyOf,
  type PictureEffectKind,
  pictureEffectRgb,
  pictureEffectTakesColour,
  type PictureRgb,
  readPictureEffects,
  withPictureEffect,
  writePictureEffects,
} from '@axe/domain/character/picture-effect';
import { pictureEffectsChangedBy } from '@axe/domain/character/picture-effect-words';
import type { PictureLookFromState } from '@axe/domain/character/status-ailment-looks';
import { rgbCss } from '@axe/ui/components/effect-picture/effect-picture-look';

/**
 * The effects on a piece's picture as they are offered to be chosen, family by family, and as they
 * are told to the reader. Every code these write is one `writePictureEffects` writes, so nothing is
 * laid on a picture but the kinds and colours the effects know, which keep to the limit on how fast
 * a picture may flash whatever is chosen.
 */

/** The kinds of each family, in the order they are named. */
export const PICTURE_EFFECT_KINDS_BY_FAMILY: Readonly<Record<PictureEffectFamily, readonly PictureEffectKind[]>> = {
  color: kindsOf('color'),
  glow: kindsOf('glow'),
  fade: kindsOf('fade'),
  motion: kindsOf('motion'),
  blink: kindsOf('blink'),
};

/** A colour an effect may be drawn in, as it is offered. */
export interface PictureColourChoice {
  /** The colour as the code writes it. */
  readonly word: string;
  /** The colour as the page draws it. */
  readonly css: string;
  /** Whether the effect is drawn in it now. */
  readonly chosen: boolean;
}

/** One family of effects as it is offered: its kinds, the one chosen, and the colours that one may take. */
export interface PictureEffectFamilyRow {
  readonly family: PictureEffectFamily;
  readonly kinds: readonly PictureEffectKind[];
  /** The effect of the family on the picture now; null for none. */
  readonly chosen: PictureEffect | null;
  /** The colours with a name the chosen effect may be drawn in; empty where it takes none. */
  readonly colours: readonly PictureColourChoice[];
  /** The colour the chosen effect is drawn in, as `#rrggbb`, for a colour of the reader's own to start from. */
  readonly ownColour: string;
  /** Whether the chosen effect is drawn in a colour none of the named ones is. */
  readonly ownColourChosen: boolean;
  /**
   * The kind a state the piece wears shows in the family where none is chosen, and the state's name,
   * as the picture shows it beneath; null where one is chosen or no state shows one.
   */
  readonly fromState: { readonly kind: PictureEffectKind; readonly name: string } | null;
}

/** One effect as the reader is told it: its kind, and the colour it is drawn in where it takes one. */
export interface PictureEffectLabel {
  readonly kind: PictureEffectKind;
  /** The colour as the code writes it; empty for an effect that takes none. */
  readonly colour: string;
  /** Whether the colour is one of those with a name of its own, which is told by that name. */
  readonly named: boolean;
  /** The colour as the page draws it; empty for an effect that takes none. */
  readonly css: string;
}

/**
 * Each family of effects as a code leaves it to be chosen, in the order the families are laid on,
 * with what the states the piece wears show in a family none is chosen of (`fromStates`, as
 * `PictureLookService.looksFromStatesOn` gives them).
 */
export function pictureEffectRows(
  code: unknown,
  fromStates: readonly PictureLookFromState[] = []
): PictureEffectFamilyRow[] {
  const effects = readPictureEffects(code);
  return PICTURE_EFFECT_FAMILIES.map((family) => {
    const chosen = effects.find((effect) => pictureEffectFamilyOf(effect.kind) === family) ?? null;
    const colours = chosen && pictureEffectTakesColour(chosen.kind) ? namedColoursFor(chosen) : [];
    const shown = chosen ? null : fromStates.find((one) => pictureEffectFamilyOf(one.effect.kind) === family);
    return {
      family,
      kinds: PICTURE_EFFECT_KINDS_BY_FAMILY[family],
      chosen,
      colours,
      ownColour: chosen ? hexOf(pictureEffectRgb(chosen)) : '#000000',
      ownColourChosen: colours.length > 0 && !colours.some((colour) => colour.chosen),
      fromState: shown ? { kind: shown.effect.kind, name: shown.from } : null,
    };
  });
}

/** The effects a code names as the reader is told them, family by family. */
export function pictureEffectLabels(code: unknown): PictureEffectLabel[] {
  return readPictureEffects(code).map((effect) => ({
    kind: effect.kind,
    colour: effect.colour,
    named: isNamedColour(effect.colour),
    css: effect.colour ? rgbCss(pictureEffectRgb(effect)) : '',
  }));
}

/**
 * The code with the effect of a family put in place of the one it had, in its kind's own colour, or
 * taken off for no kind, as a kind or a family named in a line of chat changes it
 * (`pictureEffectsChangedBy`). A kind already chosen keeps the colour it was given, and a kind of
 * another family leaves the code as it was.
 */
export function withKindChosen(code: unknown, family: PictureEffectFamily, kind: PictureEffectKind | null): string {
  if (kind !== null && pictureEffectFamilyOf(kind) !== family) return writePictureEffects(readPictureEffects(code));
  return writePictureEffects(
    readPictureEffects(
      pictureEffectsChangedBy(code, kind === null ? { kind: 'drop', family } : { kind: 'pick', effect: kind })
    )
  );
}

/**
 * The code with the effect of a kind drawn in another colour, by name or as `#rrggbb`. A kind not on
 * the picture, or one that takes no colour, is left as it was.
 */
export function withColourChosen(code: unknown, kind: PictureEffectKind, colour: string): string {
  const effects = readPictureEffects(code);
  if (!pictureEffectTakesColour(kind) || !effects.some((effect) => effect.kind === kind) || !colour.trim()) {
    return writePictureEffects(effects);
  }
  return writePictureEffects(withPictureEffect(effects, pictureEffect(kind, colour)));
}

function kindsOf(family: PictureEffectFamily): PictureEffectKind[] {
  return PICTURE_EFFECT_KINDS.filter((kind) => pictureEffectFamilyOf(kind) === family);
}

function namedColoursFor(effect: PictureEffect): PictureColourChoice[] {
  return PICTURE_EFFECT_COLOURS.map((word) => ({
    word,
    css: rgbCss(pictureEffectRgb(pictureEffect(effect.kind, word))),
    chosen: effect.colour === word,
  }));
}

function isNamedColour(word: string): boolean {
  return (PICTURE_EFFECT_COLOURS as readonly string[]).includes(word);
}

function hexOf(rgb: PictureRgb): string {
  return `#${rgb
    .map((channel) =>
      Math.round(channel * 255)
        .toString(16)
        .padStart(2, '0')
    )
    .join('')}`;
}
