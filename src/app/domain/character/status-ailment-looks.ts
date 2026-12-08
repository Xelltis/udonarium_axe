import {
  type PictureEffect,
  pictureEffectsBeneath,
  pictureLookWith,
  readPictureEffects,
} from '@axe/domain/character/picture-effect';
import { parseStatusAilments, type StatusAilment } from '@axe/domain/character/status-ailment';

/**
 * What the effects a piece's picture shows are worked out from: the effects laid on it by hand, and
 * the looks of the states it wears where the room's list of states asks for them. The live piece and
 * a piece read back from a recording are both read by these rules, the one from the room and the
 * other from the record, so a recording drawn away from the page shows what the table showed. Nothing
 * here loads the synchronised objects.
 */

/** The attribute of the room's list of states that says whether the pictures show the looks the states are given. */
export const STATUS_AILMENT_LOOK_ATTRIBUTE = 'pictureLook';

/**
 * Whether the list's attribute asks the pictures to show the states' looks: only where it says so in
 * so many words, so that a list saved before it could be asked, and one an older version sends, shows
 * every picture as it did.
 */
export function asksForStatusAilmentLooks(attribute: unknown): boolean {
  return attribute === 'true';
}

/** A state the room lists that shows a look on the pictures of the pieces wearing it. */
export interface StatusAilmentLook {
  readonly name: string;
  /** The look, as its state writes it. */
  readonly look: string;
}

/** The room's list of states as the looks are read from it. */
export interface StatusAilmentLookList {
  /** Whether the room asks the pictures to show the looks (see {@link asksForStatusAilmentLooks}). */
  readonly showsLooks: boolean;
  /** The states the list gives a look this version draws, in its order (see {@link statusAilmentLooksIn}). */
  readonly looks: readonly StatusAilmentLook[];
}

/** What is asked of a piece for the looks its picture shows. */
export interface StatusAilmentWearer {
  /** Whether it hides its buffs, whose states the picture would otherwise tell. */
  readonly hidesBuffs: boolean;
  /** Whether it wears the state of that name, as it carries a buff that goes by it. */
  wears(name: string): boolean;
}

/** The states of a list that are given a look this version draws, in their order. */
export function statusAilmentLooksIn(ailments: readonly StatusAilment[]): StatusAilmentLook[] {
  return ailments
    .filter((ailment) => readPictureEffects(ailment.look).length > 0)
    .map((ailment) => ({ name: ailment.name, look: ailment.look ?? '' }));
}

/** The list a reader without the room's own reads from its text, written one to a line, the last one read kept. */
let lastListRead: { readonly text: string; readonly looks: readonly StatusAilmentLook[] } | null = null;

/**
 * The room's list of states as the looks are read from it, out of whether the room asks for them and
 * the list's text, written one to a line: for what reads a list kept elsewhere than in the room, as a
 * recording keeps it.
 */
export function statusAilmentLookListOf(showsLooks: boolean, text: string): StatusAilmentLookList {
  if (lastListRead?.text !== text) lastListRead = { text, looks: statusAilmentLooksIn(parseStatusAilments(text)) };
  return { showsLooks, looks: lastListRead.looks };
}

/**
 * The states a piece wears whose looks its picture shows, in the order the list holds them. None
 * where there is no list, or it does not ask for them, and none on a piece that hides its buffs.
 */
export function statusAilmentLooksWorn(
  list: StatusAilmentLookList | null,
  wearer: StatusAilmentWearer
): StatusAilmentLook[] {
  if (!list?.showsLooks || wearer.hidesBuffs) return [];
  return list.looks.filter((listed) => wearer.wears(listed.name));
}

/**
 * What a piece's picture shows of the effects laid on it by hand, `own` as the piece keeps them, and
 * of the looks of the states it wears (see {@link statusAilmentLooksWorn}), as a code
 * `readPictureEffects` reads: each family shows its own effect laid by hand, and else the look of the
 * first state the list holds that has one. Empty for none.
 */
export function pictureLookWorn(own: string, worn: readonly StatusAilmentLook[]): string {
  return pictureLookWith(
    own.trim(),
    worn.map((one) => one.look)
  );
}

/** An effect the look of a state a piece wears shows on its picture, and the state it comes from. */
export interface PictureLookFromState {
  readonly effect: PictureEffect;
  /** The name of the state. */
  readonly from: string;
}

/**
 * The effects the looks of the states a piece wears show on its picture where nothing laid by hand
 * covers their family, each with the state it comes from, as {@link pictureLookWorn} shows them.
 */
export function pictureLooksFromStates(own: string, worn: readonly StatusAilmentLook[]): PictureLookFromState[] {
  return pictureEffectsBeneath(
    own.trim(),
    worn.map((one) => one.look)
  ).map(({ effect, from }) => ({ effect, from: worn[from].name }));
}
