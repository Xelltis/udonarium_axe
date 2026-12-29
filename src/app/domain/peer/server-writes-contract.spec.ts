import writes from '@axe/core/network/server/contract/writes.json';
import { withinReactionLimits } from '@axe/domain/chat/chat-reaction';
import {
  canSpeakInTab,
  canViewTab,
  type ChatTabPermission,
  type ChatTabSeat,
} from '@axe/domain/chat/chat-tab-permission';
import { canRoleEdit, canRoleEditShared, PeerRole } from '@axe/domain/peer/peer-role';
import {
  mayClaimPiece,
  mayHandlePiece,
  mayReact,
  PieceHolding,
  PlayLimits,
  PlayReader,
} from '@axe/domain/peer/play-limits';

type Case = (typeof writes.cases)[number];
type Thing = { aliasName: string; identifier: string; syncData: Record<string, unknown> };

const ROLES: Record<string, PeerRole> = { gm: PeerRole.GameMaster, pl: PeerRole.Player, guest: PeerRole.Guest };

/**
 * The writes no screen of Axe makes, each with why: Axe is the stricter of the two there, whatever
 * the server says to them.
 */
const NOT_MADE_BY_AXE: Record<string, string> = {
  'a setting written off as empty where none is stored is no change':
    'the limits are written from the room settings, which offer them to the game master alone',
  'a setting without a value where none is stored is no change':
    'what a player changes of the settings goes out with the rest of them as they stand, which changes none',
  'a player may delete Config holding none': 'no screen deletes the room settings',
  "the GM writes anyone's record": 'a seat writes only its own record of the stamps on a line',
  "a player held to their own pieces may not mark one as the GM's":
    "the mark of the game master's piece is offered to the game master alone, from the piece's menu",
  "a player's new line may not carry the mark of a transcription, which is taken off":
    'only the room server writes the lines of the transcription, and no screen sets their mark',
};

/** The writes kept to the rules of the cards in a character's hand, which the card specs pin down. */
const HAND_CARD_ALIAS = 'card';

/** The limits the room's settings hold in a case, each on only as '1'. */
function limitsOf(config: Record<string, unknown> | null): PlayLimits {
  const on = (name: string) => config?.[name] === '1';
  return {
    plOwnPiecesOnly: on('_plOwnPiecesOnly'),
    boardByMaster: on('_boardByMaster'),
    plMakesNothing: on('_plMakesNothing'),
    guestReactions: on('_guestReactions'),
  };
}

function readerOf(entry: Case): PlayReader {
  const viewer = writes.viewers[entry.by as keyof typeof writes.viewers];
  return { role: ROLES[viewer.role], userId: viewer.userId, inRoom: true };
}

function attributesOf(thing: Thing | undefined): Record<string, unknown> {
  return (thing?.syncData['attributes'] ?? {}) as Record<string, unknown>;
}

function pieceOf(thing: Thing): PieceHolding {
  const attributes = attributesOf(thing);
  return {
    identifier: thing.identifier,
    owner: String(attributes['owner'] ?? ''),
    isNpc: attributes['isNpc'] === true,
  };
}

function stampsOf(thing: Thing | undefined): string[] {
  return `${thing?.syncData['stamps'] ?? ''}`.split(/\s+/).filter((id) => id.length > 0);
}

/** Who may read and speak in the tab a line of a case is in, or null where the room holds no such tab. */
function tabOf(before: readonly Thing[], line: Thing | undefined): ChatTabPermission | null {
  const tab = before.find((thing) => thing.identifier === line?.syncData['parentIdentifier']);
  if (!tab) return null;
  const attributes = attributesOf(tab);
  return {
    plCanView: attributes['plCanView'] !== false,
    plCanSpeak: attributes['plCanSpeak'] !== false,
    guestCanView: attributes['guestCanView'] !== false,
    guestCanSpeak: attributes['guestCanSpeak'] === true,
    readers: `${attributes['readers'] ?? ''}`,
  };
}

/** Whether a line in the room of a case reaches a reader, by the tab it is said in. */
function lineReaches(before: readonly Thing[], lineId: string, reader: ChatTabSeat): boolean {
  const tab = tabOf(
    before,
    before.find((thing) => thing.identifier === lineId)
  );
  return tab !== null && canViewTab(tab, reader);
}

/** Whether Axe would make the write of a case from one of its screens, by the rules the screens ask. */
function axeWouldWrite(entry: Case): boolean {
  const reader = readerOf(entry);
  const limits = limitsOf(entry.config as Record<string, unknown> | null);
  const before = entry.before as Thing[];
  const after = (entry as { after?: Thing }).after;
  const deleted = (entry as { delete?: string }).delete;
  const stored = before.find((thing) => thing.identifier === (after?.identifier ?? deleted));
  const alias = after?.aliasName ?? stored?.aliasName ?? (deleted === 'Config' ? 'config' : '');

  if (alias === 'config') return deleted === undefined && canRoleEditShared(reader.role);
  if (alias === 'character') {
    const piece = pieceOf(stored!);
    if (!after) return mayHandlePiece(limits, reader, piece);
    return mayClaimPiece(limits, reader, piece, pieceOf(after).owner);
  }
  // Who reads a tab is chosen in its settings, which only the game master is offered.
  if (alias === 'chat-tab') return canRoleEditShared(reader.role);
  if (alias === 'chat') {
    const tab = tabOf(before, after);
    const own = stored === undefined || attributesOf(stored)['from'] === reader.userId;
    return own && tab !== null && canSpeakInTab(tab, reader);
  }
  if (alias === 'progress-clock') {
    // Making a clock and setting one up are the master's; a switch moves one for whoever presses it.
    const settled = stored !== undefined && attributesOf(after)['masterOnly'] === attributesOf(stored)['masterOnly'];
    return settled ? canRoleEdit(reader.role) : canRoleEditShared(reader.role);
  }
  if (alias === 'chat-reaction') {
    const records = [stored, after].filter((thing): thing is Thing => thing !== undefined);
    if (records.some((record) => record.syncData['userId'] !== reader.userId)) return false;
    if (!after) return true;
    const had = stampsOf(stored);
    const takingOff = stored !== undefined && stampsOf(after).every((id) => had.includes(id));
    if (takingOff && after.syncData['userName'] === stored.syncData['userName']) return true;
    const lineId = String(after.syncData['messageIdentifier']);
    const another = before.some(
      (thing) =>
        thing.aliasName === 'chat-reaction' &&
        thing.identifier !== after.identifier &&
        thing.syncData['messageIdentifier'] === lineId &&
        thing.syncData['userId'] === reader.userId
    );
    return (
      mayReact(limits, reader) &&
      lineReaches(before, lineId, reader) &&
      !another &&
      withinReactionLimits(stampsOf(after))
    );
  }
  // The roles of a scenario and the steps of a session are laid out by the game master alone.
  if (alias === 'handout-role' || alias === 'stage-plan') return canRoleEditShared(reader.role);
  if (alias === 'safety-line') {
    if (!after) return canRoleEditShared(reader.role);
    return stored === undefined && canRoleEdit(reader.role);
  }
  if (alias === 'schedule-poll') {
    const [had, has] = [attributesOf(stored), attributesOf(after)];
    const isSettling = stored !== undefined && after !== undefined && had['settled'] !== has['settled'];
    const maySettle = canRoleEditShared(reader.role) || had['starter'] === reader.userId;
    return canRoleEdit(reader.role) && (!isSettling || maySettle);
  }
  if (alias === 'schedule-answer') {
    const others = Object.values(writes.viewers).flatMap(({ userId }) => (userId === reader.userId ? [] : [userId]));
    const answering = [stored, after].flatMap((thing) => (thing ? [`${attributesOf(thing)['userId']}`] : []));
    const isAnothers = answering.some((userId) => others.includes(userId));
    return canRoleEditShared(reader.role) || (canRoleEdit(reader.role) && !isAnothers);
  }
  if (alias === 'TurnState') return canRoleEdit(reader.role);
  throw new Error(`no rule of Axe is asked for a write of ${alias}`);
}

describe('the writes a room server takes, as the screens of Axe judge them', () => {
  const checked = writes.cases.filter(
    (entry) => !(entry.name in NOT_MADE_BY_AXE) && (entry as { after?: Thing }).after?.aliasName !== HAND_CARD_ALIAS
  );

  it('leaves out only the writes it says why it leaves out', () => {
    const named = new Set(writes.cases.map((entry) => entry.name));
    for (const name of Object.keys(NOT_MADE_BY_AXE)) expect(named.has(name), name).toBe(true);
    expect(checked.length).toBeGreaterThan(0);
  });

  for (const entry of checked) {
    it(`answers as the server does: ${entry.name}`, () => {
      expect(axeWouldWrite(entry)).toBe(entry.expect === 'accept');
    });
  }
});
