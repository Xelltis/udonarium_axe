import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { readPictureEffects } from '@axe/domain/character/picture-effect';
import {
  type PictureEffectAsk,
  pictureEffectAskedBy,
  pictureEffectNamesIn,
} from '@axe/domain/character/picture-effect-words';
import { parseStatusAilments, type StatusAilment } from '@axe/domain/character/status-ailment';
import { StatusAilmentCatalog } from '@axe/domain/character/status-ailment-catalog';
import {
  pictureLookWorn,
  type StatusAilmentLook,
  statusAilmentLooksIn,
  statusAilmentLooksWorn,
} from '@axe/domain/character/status-ailment-looks';
import { wearsStatusAilment } from '@axe/domain/character/status-ailment-plant';
import type { ChatTagLanguage } from '@axe/domain/chat/chat-decoration';

export type { StatusAilmentLook } from '@axe/domain/character/status-ailment-looks';

/**
 * The room's list as it was last read: its states, and those with a look, kept with the text they
 * were read from.
 */
let lastListRead: {
  readonly text: string;
  readonly ailments: readonly StatusAilment[];
  readonly looks: readonly StatusAilmentLook[];
} | null = null;

/**
 * What a piece's picture shows of the effects laid on it, as a code `readPictureEffects` reads.
 *
 * The effects a piece shows are those laid on it by hand, as they were written, and beneath them the
 * looks of the states it wears, where the room shows those (see {@link statusAilmentLooksOn}): each
 * family shows its own effect laid by hand, and else the look of the first state the room lists that
 * has one. A part shows its body's, and none of its own. Empty for none. The two are put together by
 * `pictureLookWorn`, which a piece read back from a recording is read by too.
 *
 * Every surface that draws a piece with its effects, and every line said as one that keeps a copy of
 * them, asks here.
 */
export function pictureLookOf(piece: GameCharacter): string {
  const bearer = pictureLookBearerOf(piece);
  if (!bearer) return '';
  return pictureLookWorn(`${bearer.pictureEffects ?? ''}`, statusAilmentLooksOn(bearer));
}

/**
 * The piece whose effects a piece's picture shows: the piece itself, or, for a part, its body; null
 * for a part of a part. A piece whose body is gone from the room is no part (`isWrittenAsPart`), and
 * shows its own.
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
  return statusAilmentLooksWorn(
    catalog ? { showsLooks: catalog.showsLooksOnPictures, looks: listRead(`${catalog.value ?? ''}`).looks } : null,
    { hidesBuffs: piece.hideBuff, wears: (name) => wearsStatusAilment(piece, name) }
  );
}

/**
 * What the words of a look token, `《見た目:毒》`, ask of a piece's picture in this room, read against
 * the states the room lists, whether or not the room shows them on the pictures (see
 * `pictureEffectAskedBy`). What a line of chat lays, and what its input finds of it, are read here.
 */
export function pictureEffectAskedInRoom(words: string): PictureEffectAsk {
  return pictureEffectAskedBy(words, roomStatesRead());
}

/**
 * The names a look token may be written with in this room, in a language, as the chat offers them to
 * be written: the states the room lists that have a look first (see `pictureEffectNamesIn`).
 */
export function pictureEffectNamesInRoom(language: ChatTagLanguage): string[] {
  return pictureEffectNamesIn(language, roomStatesRead());
}

/** The states the room lists, as they were last read; none where the room keeps no list. */
function roomStatesRead(): readonly StatusAilment[] {
  return listRead(`${StatusAilmentCatalog.inRoom()?.value ?? ''}`).ailments;
}

/** The states a list written one to a line holds, and those of them with a look this version draws, in their order. */
function listRead(text: string): NonNullable<typeof lastListRead> {
  if (lastListRead?.text === text) return lastListRead;
  const ailments = parseStatusAilments(text);
  const looks = statusAilmentLooksIn(ailments);
  lastListRead = { text, ailments, looks };
  return lastListRead;
}

/**
 * Whether a code names an effect this version draws: what tells a picture to be drawn with its
 * effects from one drawn as it is. Anything but such a code, as a field a peer of an older version
 * never wrote, names none.
 */
export function showsPictureLook(code: unknown): boolean {
  return readPictureEffects(code).length > 0;
}
