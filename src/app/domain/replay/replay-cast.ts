import { SAID_HIDDEN_NAME } from '@axe/domain/character/hidden-name';
import { replayShownPictureOf } from '@axe/domain/replay/replay-board-view';
import { groupReplayChildren, replayValueOfNamed } from '@axe/domain/replay/replay-data-tree';
import { syncValueOf } from '@axe/domain/replay/replay-diff';
import type { ReplayObjectSnapshot } from '@axe/domain/replay/replay-keyframe';

export interface ReplayCastMember {
  identifier: string;
  name: string;
  imageIdentifier: string;
  chatColor: string;
  /** Whether it was on the board when the recording opened, which is how one put away is told apart. */
  onTable: boolean;
}

const CHARACTER_ALIAS = 'character';

/**
 * Every character in the snapshots, with its name, the picture it shows on the table (the one its
 * sheet picks), its first chat colour and whether it was on the table; a piece whose name was hidden is
 * named as everyone was told it.
 */
export function collectReplayCast(snapshots: readonly ReplayObjectSnapshot[]): ReplayCastMember[] {
  const childrenOf = groupReplayChildren(snapshots);

  const cast: ReplayCastMember[] = [];
  for (const snapshot of snapshots) {
    if (snapshot.aliasName !== CHARACTER_ALIAS) continue;
    cast.push({
      identifier: snapshot.identifier,
      name: hidesName(snapshot)
        ? SAID_HIDDEN_NAME
        : replayValueOfNamed(childrenOf, snapshot.identifier, ['common', 'name']),
      imageIdentifier: replayShownPictureOf(childrenOf, snapshot),
      chatColor: firstChatColor(snapshot),
      onTable: locationNameOf(snapshot) === 'table',
    });
  }
  return cast;
}

/**
 * Who is in the keepsake photo.
 *
 * Only the pieces that were out are photographed; with those put away as well the sheet fills with faces that were not there that day.
 * In a recording where none was out there would be nobody to photograph, so it returns them all.
 */
export function replayCastOnTable(cast: readonly ReplayCastMember[]): ReplayCastMember[] {
  const onTable = cast.filter((member) => member.onTable);
  return onTable.length > 0 ? onTable : [...cast];
}

/**
 * Who is in the keepsake photo for one reader: of those the board may tell the reader of by name
 * (`replayCharactersNamedTo`), as the turn of each is named, those out on the board, or all of them
 * where none was (see {@link replayCastOnTable}). What the table keeps from the reader, as a piece kept
 * to the game master, one in stealth, one in the dark or under the fog, or one put out of sight, is
 * not photographed for them.
 */
export function replayPhotoCast(cast: readonly ReplayCastMember[], named: ReadonlySet<string>): ReplayCastMember[] {
  return replayCastOnTable(cast.filter((member) => named.has(member.identifier)));
}

/** Whether the piece's name was hidden, which a replay shows as everyone was told it. */
function hidesName(snapshot: ReplayObjectSnapshot): boolean {
  const hidden = syncValueOf(snapshot.syncData, 'hideName');
  return hidden === true || hidden === 'true';
}

function locationNameOf(snapshot: ReplayObjectSnapshot): string {
  const location = syncValueOf(snapshot.syncData, 'location');
  if (!location || typeof location !== 'object') return '';
  const name = (location as Record<string, unknown>)['name'];
  return typeof name === 'string' ? name : '';
}

function firstChatColor(snapshot: ReplayObjectSnapshot): string {
  const colors = syncValueOf(snapshot.syncData, 'chatColorCode');
  return Array.isArray(colors) && typeof colors[0] === 'string' ? colors[0] : '';
}
