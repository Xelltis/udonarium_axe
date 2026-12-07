import { buffRowNamed, firstElementNamed } from '@axe/domain/character/buff-rows';
import {
  asksForStatusAilmentLooks,
  pictureLookWorn,
  STATUS_AILMENT_LOOK_ATTRIBUTE,
  type StatusAilmentLookList,
  statusAilmentLookListOf,
  statusAilmentLooksWorn,
} from '@axe/domain/character/status-ailment-looks';
import type { ReplayBoard } from '@axe/domain/replay/replay-board-index';
import { replayDataElementOf, replayIndexOf } from '@axe/domain/replay/replay-data-tree';
import { syncValueOf } from '@axe/domain/replay/replay-diff';
import type { ReplayObjectSnapshot } from '@axe/domain/replay/replay-keyframe';
import { isPartOf } from '@axe/domain/tabletop/ride/ride-rules';

/** The kind of object a room keeps its list of states as, which a recording keeps for the looks the pictures show. */
export const REPLAY_STATUS_AILMENT_LIST_ALIAS = 'status-ailment-catalog';

const CHARACTER_ALIAS = 'character';
const BUFF_ELEMENT = 'buff';

/**
 * The room's list of states as a recorded board holds it, as the looks the pictures show are read
 * from it; null where the board holds none, or the room does not ask the pictures to show them.
 */
export function replayStatusAilmentLookList(board: Pick<ReplayBoard, 'ofKind'>): StatusAilmentLookList | null {
  const list = board.ofKind(REPLAY_STATUS_AILMENT_LIST_ALIAS)[0];
  if (!list || !asksForStatusAilmentLooks(syncValueOf(list.syncData, STATUS_AILMENT_LOOK_ATTRIBUTE))) return null;
  return statusAilmentLookListOf(true, String(syncValueOf(list.syncData, 'value') ?? ''));
}

/**
 * What the picture of a recorded character shows of the effects laid on it, as a code
 * `readPictureEffects` reads, by the rules the live piece's are read by (`pictureLookOf`): the effects
 * laid on it by hand, and beneath them the looks of the states it wears where the room's list, as
 * `list` holds it, asks for them; none of those on a piece that hides its buffs. A part shows its
 * body's, and none of its own. Empty for none, as for a piece of a recording made before pictures
 * had effects.
 */
export function replayPictureLookOf(
  snapshot: ReplayObjectSnapshot,
  board: Pick<ReplayBoard, 'get' | 'childrenOf'>,
  list: StatusAilmentLookList | null
): string {
  const bearer = bearerOf(snapshot, board);
  if (!bearer) return '';
  const worn = statusAilmentLooksWorn(list, {
    hidesBuffs: booleanOf(syncValueOf(bearer.syncData, 'hideBuff')),
    wears: (name) => wearsInRecord(board.childrenOf, bearer, name),
  });
  return pictureLookWorn(String(syncValueOf(bearer.syncData, 'pictureEffects') ?? ''), worn);
}

/**
 * The character whose effects a recorded character's picture shows, as the live piece's bearer is
 * found (`pictureLookBearerOf`): itself, or, for a part, its body; null for a part whose body the
 * board does not hold, or is itself a part.
 */
function bearerOf(snapshot: ReplayObjectSnapshot, board: Pick<ReplayBoard, 'get'>): ReplayObjectSnapshot | null {
  const written = writtenOf(snapshot);
  const bearer = isPartOf(written) ? board.get(written.ridingOn) : snapshot;
  return bearer?.aliasName === CHARACTER_ALIAS && !isPartOf(writtenOf(bearer)) ? bearer : null;
}

function writtenOf(snapshot: ReplayObjectSnapshot): { id: string; ridingOn: string; rideSeat: string } {
  return {
    id: snapshot.identifier,
    ridingOn: String(syncValueOf(snapshot.syncData, 'ridingOn') ?? ''),
    rideSeat: String(syncValueOf(snapshot.syncData, 'rideSeat') ?? ''),
  };
}

/**
 * Whether a recorded character carries a buff of that name, as the live piece is asked
 * (`wearsStatusAilment`, which asks its buffs to find one): its `buff` element found in its data as
 * the piece finds it, and in it the buff by the rules the piece's buffs are found by (`buffRowNamed`).
 */
function wearsInRecord(
  childrenOf: Map<string, ReplayObjectSnapshot[]>,
  character: ReplayObjectSnapshot,
  name: string
): boolean {
  const root = [...(childrenOf.get(character.identifier) ?? [])]
    .sort((a, b) => replayIndexOf(a) - replayIndexOf(b))
    .find((one) => String(syncValueOf(one.syncData, 'name') ?? '') === CHARACTER_ALIAS);
  const buffs = root ? firstElementNamed(replayDataElementOf(childrenOf, root).children, BUFF_ELEMENT) : null;
  return buffRowNamed(buffs, name) !== null;
}

function booleanOf(value: unknown): boolean {
  return value === true || value === 'true';
}
