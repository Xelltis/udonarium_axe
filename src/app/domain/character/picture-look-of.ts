import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { pictureLookWith, readPictureEffects } from '@axe/domain/character/picture-effect';
import { parseStatusAilments } from '@axe/domain/character/status-ailment';
import { StatusAilmentCatalog } from '@axe/domain/character/status-ailment-catalog';
import { wearsStatusAilment } from '@axe/domain/character/status-ailment-plant';

/** A state the room lists that shows a look on the pictures of the pieces wearing it. */
export interface StatusAilmentLook {
  readonly name: string;
  /** The look, as its state writes it. */
  readonly look: string;
}

/** The states with a look the room's list held when it was last read, kept with the text they were read from. */
let lastLooksRead: { readonly text: string; readonly looks: readonly StatusAilmentLook[] } | null = null;

/**
 * What a piece's picture shows of the effects laid on it, as a code `readPictureEffects` reads.
 *
 * The effects a piece shows are those laid on it by hand, as they were written, and beneath them the
 * looks of the states it wears, where the room shows those (see {@link statusAilmentLooksOn}): each
 * family shows its own effect laid by hand, and else the look of the first state the room lists that
 * has one. A part shows its body's, and none of its own. Empty for none.
 *
 * Every surface that draws a piece with its effects, and every line said as one that keeps a copy of
 * them, asks here.
 */
export function pictureLookOf(piece: GameCharacter): string {
  const bearer = pictureLookBearerOf(piece);
  if (!bearer) return '';
  const own = `${bearer.pictureEffects ?? ''}`.trim();
  return pictureLookWith(
    own,
    statusAilmentLooksOn(bearer).map((worn) => worn.look)
  );
}

/**
 * The piece whose effects a piece's picture shows: the piece itself, or, for a part, its body; null
 * for a part whose body is gone, or is itself a part.
 */
export function pictureLookBearerOf(piece: GameCharacter): GameCharacter | null {
  const bearer = piece.isWrittenAsPart ? ObjectStore.instance.get(piece.ridingOn) : piece;
  return bearer instanceof GameCharacter && !bearer.isWrittenAsPart ? bearer : null;
}

/**
 * The states a piece wears whose looks its picture shows, in the order the room lists them: those
 * the room gives a look this version draws. None where the room does not ask the pictures to show
 * them, or keeps none, and none on a piece that hides its buffs, whose states the picture would
 * otherwise tell. A part is asked of through its body (see {@link pictureLookBearerOf}).
 */
export function statusAilmentLooksOn(piece: GameCharacter): StatusAilmentLook[] {
  const catalog = StatusAilmentCatalog.inRoom();
  if (!catalog?.showsLooksOnPictures || piece.hideBuff) return [];
  return statusAilmentLooksListed(`${catalog.value ?? ''}`).filter((listed) => wearsStatusAilment(piece, listed.name));
}

/** The states a list written one to a line gives a look this version draws, in their order. */
function statusAilmentLooksListed(text: string): readonly StatusAilmentLook[] {
  if (lastLooksRead?.text === text) return lastLooksRead.looks;
  const looks = parseStatusAilments(text)
    .filter((ailment) => readPictureEffects(ailment.look).length > 0)
    .map((ailment) => ({ name: ailment.name, look: ailment.look ?? '' }));
  lastLooksRead = { text, looks };
  return looks;
}

/**
 * Whether a code names an effect this version draws: what tells a picture to be drawn with its
 * effects from one drawn as it is. Anything but such a code, as a field a peer of an older version
 * never wrote, names none.
 */
export function showsPictureLook(code: unknown): boolean {
  return readPictureEffects(code).length > 0;
}
