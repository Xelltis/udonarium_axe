import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { readPictureEffects } from '@axe/domain/character/picture-effect';

/**
 * What a piece's picture shows of the effects laid on it, as a code `readPictureEffects` reads:
 * those kept on the piece, as they were written, or, for a part, those kept on its body, a part
 * showing its body's and none of its own; empty for none. Every surface that draws a piece with its
 * effects, and every line said as one that keeps a copy of them, asks here.
 */
export function pictureLookOf(piece: GameCharacter): string {
  const bearer = piece.isWrittenAsPart ? ObjectStore.instance.get(piece.ridingOn) : piece;
  if (!(bearer instanceof GameCharacter) || bearer.isWrittenAsPart) return '';
  return `${bearer.pictureEffects ?? ''}`.trim();
}

/**
 * Whether a code names an effect this version draws: what tells a picture to be drawn with its
 * effects from one drawn as it is. Anything but such a code, as a field a peer of an older version
 * never wrote, names none.
 */
export function showsPictureLook(code: unknown): boolean {
  return readPictureEffects(code).length > 0;
}
