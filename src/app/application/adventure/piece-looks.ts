import type { ShapedFrom } from '@axe/domain/adventure/run-records';
import type { GameCharacter } from '@axe/domain/character/game-character';

/** What a piece is drawn as and how many cells it takes, or null for one with no place for a picture. */
export function wornOf(piece: GameCharacter): ShapedFrom | null {
  const element = piece.imageDataElement?.getFirstElementByName('imageIdentifier');
  return element ? { picture: `${element.value}`, model: piece.modelIdentifier, size: piece.size } : null;
}

/** Has a piece be drawn as something, over as many cells as that takes. */
export function wear(piece: GameCharacter, { picture, model, size }: ShapedFrom): void {
  const element = piece.imageDataElement?.getFirstElementByName('imageIdentifier');
  if (element) element.value = picture;
  piece.modelIdentifier = model;
  piece.size = size;
}
