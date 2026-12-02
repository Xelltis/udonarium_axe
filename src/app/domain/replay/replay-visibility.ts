import { DisclosureMode } from '@axe/domain/disclosure/disclosure';
import { syncValueOf } from '@axe/domain/replay/replay-diff';
import {
  GM_ONLY_VISIBILITY,
  PLAYERS_VISIBILITY,
  PUBLIC_VISIBILITY,
  type ReplayEvent,
  ReplayEventKind,
  type ReplayTargetSnapshot,
  type ReplayVisibility,
  resolveSnapshotAt,
} from '@axe/domain/replay/replay-event';
import type { ReplayObjectSnapshot } from '@axe/domain/replay/replay-keyframe';
import { isPutOutOfSight } from '@axe/domain/tabletop/board-switch/concealed-place';

const CHAT_TAB_ALIAS = 'chat-tab';

/** The kinds that are lines said in a tab. */
const CHAT_LINE_KINDS: ReadonlySet<ReplayEventKind> = new Set([ReplayEventKind.ChatMessage, ReplayEventKind.ChatDice]);

/** Who may see an object with this disclosure: the game master only, the chosen users, or everyone. */
export function visibilityOfDisclosure(mode: unknown, userIds: unknown): ReplayVisibility {
  if (mode === DisclosureMode.GameMaster) return GM_ONLY_VISIBILITY;
  if (mode === DisclosureMode.Selected && Array.isArray(userIds)) {
    return { kind: 'direct', to: userIds.filter((id): id is string => typeof id === 'string') };
  }
  return PUBLIC_VISIBILITY;
}

/**
 * Who may see what happens to a thing the game master has put out of sight: the one who owns it,
 * with the game master, and the game master alone where nobody does.
 */
export function visibilityOfConcealed(owner: string): ReplayVisibility {
  return owner.length > 0 ? { kind: 'direct', to: [owner] } : GM_ONLY_VISIBILITY;
}

/** A thing as the recording judges who may see it: by what it discloses, and by where it is kept. */
export interface ReplayHeld {
  readonly disclosureMode?: unknown;
  readonly disclosureUserIds?: unknown;
  readonly owner?: unknown;
  readonly parent?: unknown;
  readonly location?: { readonly name?: unknown };
}

/**
 * Who may see what happens to a thing in the room: as one the game master has put out of sight is
 * seen while it is away, and otherwise as it discloses itself.
 */
export function visibilityOfHeld(holder: ReplayHeld | null | undefined): ReplayVisibility {
  if (holder && isPutOutOfSight(holder)) {
    return visibilityOfConcealed(typeof holder.owner === 'string' ? holder.owner : '');
  }
  return visibilityOfDisclosure(holder?.disclosureMode, holder?.disclosureUserIds);
}

/**
 * Who may see a chat line as it was said: the speaker and the game master for a secret roll, even
 * one whispered, as its words were kept from the one it was whispered to; those it was whispered to,
 * with its speaker; and otherwise those who may read its tab then.
 */
export function visibilityOfChatLine(
  detail: Readonly<Record<string, unknown>>,
  tab: { plCanView: boolean; guestCanView: boolean } | null
): ReplayVisibility {
  const to = String(detail['to'] ?? '')
    .trim()
    .split(/\s+/)
    .filter((userId) => userId.length > 0);
  if (String(detail['tag'] ?? '').includes('secret')) return { kind: 'direct', to: [] };
  if (to.length > 0) return { kind: 'direct', to };
  if (tab && !tab.plCanView) return GM_ONLY_VISIBILITY;
  if (tab && !tab.guestCanView) return PLAYERS_VISIBILITY;
  return PUBLIC_VISIBILITY;
}

/**
 * Keeps the lines of a recording made before tabs' views were recorded to those who could read
 * their tab, as the tabs stood on the board when recording began. A line in a tab made later stays
 * as it was recorded. A secret roll whispered to somebody, which such a recording kept to them too,
 * goes to its roller and the game master alone.
 */
export function keepOlderLinesAsSeen(
  events: readonly ReplayEvent[],
  board: readonly ReplayObjectSnapshot[]
): ReplayEvent[] {
  const tabs = new Map(
    board
      .filter((snapshot) => snapshot.aliasName === CHAT_TAB_ALIAS)
      .map((snapshot) => [
        snapshot.identifier,
        {
          plCanView: isTrue(syncValueOf(snapshot.syncData, 'plCanView')),
          guestCanView: isTrue(syncValueOf(snapshot.syncData, 'guestCanView')),
        },
      ])
  );
  return events.map((event) => {
    if (!CHAT_LINE_KINDS.has(event.kind) || event.visibility.kind === 'gm-only') return event;
    const visibility = visibilityOfChatLine(
      event.detail,
      tabs.get(String(event.detail['tabIdentifier'] ?? '')) ?? null
    );
    const narrower = visibility.kind === 'direct' ? visibility.to.length === 0 : visibility.kind !== 'public';
    return narrower ? { ...event, visibility } : event;
  });
}

/** Whether a synced flag is on, as a missing one is by default. */
const isTrue = (value: unknown): boolean => value !== false && value !== 'false';

/**
 * Who may see an object, read from its synced state: by the disclosure among its attributes, or none,
 * and by the place it is kept, as {@link visibilityOfHeld} judges one in the room.
 */
export function visibilityOfSyncData(syncData: Readonly<Record<string, unknown>>): ReplayVisibility {
  const location = syncValueOf(syncData, 'location');
  return visibilityOfHeld({
    disclosureMode: syncValueOf(syncData, 'disclosureMode'),
    disclosureUserIds: syncValueOf(syncData, 'disclosureUserIds'),
    owner: syncValueOf(syncData, 'owner'),
    location: typeof location === 'object' && location !== null ? (location as { name?: unknown }) : undefined,
  });
}

/** The pieces on a board that were kept from somebody, with who could see each. Public pieces are left out. */
export function hiddenPiecesIn(snapshots: readonly ReplayObjectSnapshot[]): Map<string, ReplayVisibility> {
  const hidden = new Map<string, ReplayVisibility>();
  for (const snapshot of snapshots) {
    const visibility = visibilityOfSyncData(snapshot.syncData);
    if (visibility.kind !== 'public') hidden.set(snapshot.identifier, visibility);
  }
  return hidden;
}

/** The kinds that describe the object they name, as opposed to naming it in passing (whose turn it is, say). */
const OBJECT_KINDS: ReadonlySet<ReplayEventKind> = new Set([
  ReplayEventKind.ObjectCreate,
  ReplayEventKind.ObjectRemove,
  ReplayEventKind.ObjectMove,
  ReplayEventKind.ObjectRotate,
  ReplayEventKind.ObjectFace,
  ReplayEventKind.ObjectDiceRoll,
  ReplayEventKind.ObjectShuffle,
  ReplayEventKind.ObjectValue,
  ReplayEventKind.ObjectImage,
  ReplayEventKind.ObjectOwner,
  ReplayEventKind.ObjectLock,
  ReplayEventKind.ObjectUpdate,
]);

/**
 * Hides a change to part of a hidden piece, such as its HP, as the piece itself was hidden.
 *
 * Recordings made before this rule judged each part on its own, and a part has no disclosure of its
 * own, so the HP of a monster kept to the game master went down as public. A part is known by the
 * owner the manifest gives it. The owner's visibility starts as the board before the first event
 * shows it and follows the owner's own events after that. Only public events are narrowed; nothing
 * is ever made more visible than it was recorded.
 */
export function inheritOwnerVisibility(
  events: readonly ReplayEvent[],
  targets: readonly ReplayTargetSnapshot[],
  initial: ReadonlyMap<string, ReplayVisibility>
): ReplayEvent[] {
  const histories = new Map<string, ReplayTargetSnapshot[]>();
  for (const target of targets) {
    const history = histories.get(target.identifier);
    if (history) history.push(target);
    else histories.set(target.identifier, [target]);
  }
  for (const history of histories.values()) history.sort((a, b) => a.sinceSeq - b.sinceSeq);

  const current = new Map<string, ReplayVisibility>(initial);
  return events.map((event) => {
    if (!event.targetId || !OBJECT_KINDS.has(event.kind)) return event;
    const history = histories.get(event.targetId);
    const owner = history ? (resolveSnapshotAt(history, event.seq) ?? history[0]).ownerIdentifier : undefined;
    if (!owner) {
      current.set(event.targetId, event.visibility);
      return event;
    }
    const inherited = current.get(owner);
    if (event.visibility.kind !== 'public' || !inherited || inherited.kind === 'public') return event;
    return { ...event, visibility: inherited };
  });
}
