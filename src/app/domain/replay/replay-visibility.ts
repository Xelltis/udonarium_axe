import { cardFrontShownTo, isFaceDownState } from '@axe/domain/card/card-front';
import { characterOfHolder, handHolderOf, keeperOfHolderOwnedBy } from '@axe/domain/card/hand-location';
import type { ChatTabPermission } from '@axe/domain/chat/chat-tab-permission';
import { recipientsOf } from '@axe/domain/chat/whisper-recipients';
import { DisclosureMode } from '@axe/domain/disclosure/disclosure';
import { type PartyMemberLike, type PartyPlayersLike, readPartyIdentifiers } from '@axe/domain/party/party-membership';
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
import { guestsSeeThroughStealth, isInStealth, usersSeeingThroughStealth } from '@axe/domain/tabletop/stealth-sight';
import { playersAmong } from '@axe/domain/tabletop/vision-scene';

const CHAT_TAB_ALIAS = 'chat-tab';
const CHARACTER_ALIAS = 'character';
const CARD_ALIAS = 'card';
const PARTY_ALIAS = 'party';
const PEER_CURSOR_ALIAS = 'PeerCursor';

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

/**
 * A thing as the recording judges who may see it: by what it discloses, by where it is kept, by
 * whether it keeps out of sight of the table in stealth, and, for a card, by which way it lies and
 * whose hand holds it.
 */
export interface ReplayHeld {
  readonly aliasName?: unknown;
  readonly disclosureMode?: unknown;
  readonly disclosureUserIds?: unknown;
  readonly owner?: unknown;
  readonly parent?: unknown;
  readonly location?: { readonly name?: unknown };
  readonly stealth?: unknown;
  readonly partyIdentifier?: unknown;
  /** Which way a card lies (`CardState`). */
  readonly state?: unknown;
}

/**
 * Who stands in which party in the room, which is how the table seats a player who sees through stealth,
 * and who is in the room as a player, whose pieces a guest sees through (`guestSeatOf`).
 */
export interface ReplayParties {
  readonly members: readonly PartyMemberLike[];
  readonly parties: readonly PartyPlayersLike[];
  readonly players: readonly string[];
}

/** What is asked of the room or of the recorded board, besides a thing itself, to judge who may see it. */
export interface ReplayHeldContext {
  /** Who stands in which party, asked for only for a thing in stealth. */
  readonly parties?: () => ReplayParties;
  /**
   * A character as it stands, asked for only for a card in a character's hand, or one leaving it; null
   * where it is not there.
   */
  readonly character?: (identifier: string) => ReplayHeld | null;
}

const NO_PARTIES: ReplayParties = { members: [], parties: [], players: [] };

/**
 * A character the room holds, as {@link visibilityOfHeld} judges one, for what judges a card in its
 * hand (`ReplayHeldContext.character`); null for anything else, or nothing.
 */
export function characterHeldIn(object: { readonly aliasName?: unknown } | null | undefined): ReplayHeld | null {
  return object?.aliasName === CHARACTER_ALIAS ? object : null;
}

/** Seen by the game master, and by the one who did it, alone. */
const NOBODY_ELSE: ReplayVisibility = { kind: 'direct', to: [] };

/**
 * Who may see what happens to a thing in the room: as one the game master has put out of sight is
 * seen while it is away; otherwise as it discloses itself, and while it keeps out of sight in stealth,
 * by none but those who see through it, as the table seats them (`stealth-sight`). A card in a hand is
 * seen as its front is (see {@link visibilityOfFront}), so one lying face down by whoever keeps the hand
 * alone, and one in a character's hand by no more than may see the character. The parties of the room
 * are asked for only for a thing in stealth, and the characters only for a card in a character's hand.
 */
export function visibilityOfHeld(
  holder: ReplayHeld | null | undefined,
  context: ReplayHeldContext = {}
): ReplayVisibility {
  if (holder && isPutOutOfSight(holder)) {
    return visibilityOfConcealed(textOf(holder.owner));
  }
  const disclosed = visibilityOfDisclosure(holder?.disclosureMode, holder?.disclosureUserIds);
  if (!holder) return disclosed;
  const seen = isInStealth({ stealth: textOf(holder.stealth) })
    ? narrowerVisibility(disclosed, visibilityOfStealth(holder, context))
    : disclosed;
  const hand = handHolderOf(textOf(holder.location?.name));
  return hand === null ? seen : narrowerVisibility(seen, visibilityOfHand(holder, hand, context));
}

/**
 * Who sees through a thing in stealth, as the table seats them: the players who see through it, and the
 * guests where they do, which is where it is a piece of a player in the room.
 */
function visibilityOfStealth(holder: ReplayHeld, context: ReplayHeldContext): ReplayVisibility {
  const { members, parties, players } = (context.parties ?? (() => NO_PARTIES))();
  const piece = { owner: textOf(holder.owner), partyIdentifier: textOf(holder.partyIdentifier) };
  return directTo(usersSeeingThroughStealth(piece, members, parties), guestsSeeThroughStealth(piece, players));
}

/**
 * Who may see what happens to a card in a hand: those shown its front, and in a character's hand no
 * more than may see the character.
 */
function visibilityOfHand(card: ReplayHeld, hand: string, context: ReplayHeldContext): ReplayVisibility {
  const front = visibilityOfFront(card, context);
  const character = characterOfHolder(hand);
  return character === null ? front : narrowerVisibility(front, visibilityOfCharacter(character, context));
}

/**
 * Who may see a character, as {@link visibilityOfHeld} judges it, asking after no other character; the
 * game master alone for one that is not there.
 */
function visibilityOfCharacter(identifier: string, context: ReplayHeldContext): ReplayVisibility {
  const character = context.character?.(identifier) ?? null;
  return character ? visibilityOfHeld(character, { parties: context.parties }) : NOBODY_ELSE;
}

/**
 * Who is shown a card's front, its picture, its name and its words, as it lies (`cardFrontShownTo`),
 * with the game master: everyone for one lying face up on its own, and otherwise only those listed, the
 * one keeping a character's hand being whoever owns the character just then.
 */
export function visibilityOfFront(card: ReplayHeld, context: ReplayHeldContext = {}): ReplayVisibility {
  const hand = handHolderOf(textOf(card.location?.name));
  const ownerOf = (identifier: string) => textOf(context.character?.(identifier)?.owner);
  const shown = cardFrontShownTo({
    loose: card.parent === undefined || card.parent === null,
    faceUp: !isFaceDownState(card.state),
    owner: textOf(card.owner),
    keeper: hand === null ? '' : keeperOfHolderOwnedBy(hand, ownerOf),
  });
  return shown === 'everyone' ? PUBLIC_VISIBILITY : { kind: 'direct', to: [...shown] };
}

/**
 * Who may see an event about a thing, as the event leaves the thing (see {@link visibilityOfHeld}): for
 * a part of a card, which holds the card's name, words and pictures, no more than are shown its front;
 * and for a move out of a character's hand, which names the hand, no more than may see the character.
 */
export function visibilityOfEventOn(
  holder: ReplayHeld | null | undefined,
  about: { readonly part: boolean; readonly detail: Readonly<Record<string, unknown>> },
  context: ReplayHeldContext = {}
): ReplayVisibility {
  let seen = visibilityOfHeld(holder, context);
  if (about.part && holder?.aliasName === CARD_ALIAS)
    seen = narrowerVisibility(seen, visibilityOfFront(holder, context));
  const left = handHolderOf(placeNameOf(about.detail['from']));
  const character = left === null ? null : characterOfHolder(left);
  return character === null ? seen : narrowerVisibility(seen, visibilityOfCharacter(character, context));
}

/** The name of the place a move's end stands in, or empty for anything that names none. */
function placeNameOf(value: unknown): string {
  return typeof value === 'object' && value !== null ? textOf((value as { name?: unknown }).name) : '';
}

/** Who may see what both of two visibilities let see: the narrower of the two, or what they share. */
export function narrowerVisibility(a: ReplayVisibility, b: ReplayVisibility): ReplayVisibility {
  if (a.kind === 'public') return b;
  if (b.kind === 'public' || a.kind === 'gm-only') return a;
  if (b.kind === 'gm-only') return b;
  if (a.kind === 'players') return b.kind === 'direct' ? directTo(b.to, false) : b;
  if (b.kind === 'players') return directTo(a.to, false);
  return directTo(
    a.to.filter((userId) => b.to.includes(userId)),
    a.guests === true && b.guests === true
  );
}

/** Seen by those listed and, where `guests` says so, every guest, with the game master. */
export function directTo(to: readonly string[], guests: boolean): ReplayVisibility {
  return guests ? { kind: 'direct', to, guests: true } : { kind: 'direct', to };
}

function textOf(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/**
 * Who may see a chat line as it was said: the speaker and the game master for a secret roll, even
 * one whispered, as its words were kept from the one it was whispered to; those it was whispered to,
 * with its speaker; and otherwise those who may read its tab then, by their role or as those chosen to.
 */
export function visibilityOfChatLine(
  detail: Readonly<Record<string, unknown>>,
  tab: Pick<ChatTabPermission, 'plCanView' | 'guestCanView' | 'readers'> | null
): ReplayVisibility {
  const to = recipientsOf(String(detail['to'] ?? ''));
  if (String(detail['tag'] ?? '').includes('secret')) return { kind: 'direct', to: [] };
  if (to.length > 0) return { kind: 'direct', to };
  const readers = recipientsOf(tab?.readers);
  if (tab && !tab.plCanView) return readers.length > 0 ? { kind: 'direct', to: readers } : GM_ONLY_VISIBILITY;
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
          readers: textOf(syncValueOf(snapshot.syncData, 'readers')),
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
 * A thing as {@link visibilityOfHeld} judges it, read from its synced state: what it discloses, whose
 * it is, where it is kept, whether it is in stealth and in which party, which way a card lies, and what
 * holds it and what kind of thing it is, where those are known.
 */
export function heldOfSyncData(
  syncData: Readonly<Record<string, unknown>>,
  parent?: unknown,
  aliasName?: string
): ReplayHeld {
  const location = syncValueOf(syncData, 'location');
  return {
    aliasName,
    disclosureMode: syncValueOf(syncData, 'disclosureMode'),
    disclosureUserIds: syncValueOf(syncData, 'disclosureUserIds'),
    owner: syncValueOf(syncData, 'owner'),
    stealth: syncValueOf(syncData, 'stealth'),
    partyIdentifier: syncValueOf(syncData, 'partyIdentifier'),
    state: syncValueOf(syncData, 'state'),
    parent,
    location: typeof location === 'object' && location !== null ? (location as { name?: unknown }) : undefined,
  };
}

/**
 * Who may see an object, read from its synced state as {@link heldOfSyncData} reads it, and judged as
 * {@link visibilityOfHeld} judges one in the room.
 */
export function visibilityOfSyncData(
  syncData: Readonly<Record<string, unknown>>,
  context?: ReplayHeldContext,
  parent?: unknown
): ReplayVisibility {
  return visibilityOfHeld(heldOfSyncData(syncData, parent), context);
}

/**
 * What a recorded board is asked of to judge who may see a thing on it: the parties as the board holds
 * them, worked out once until `forget` says they may have changed, and each character as it stands.
 */
export function replayBoardContext(objects: ReadonlyMap<string, ReplayObjectSnapshot>): {
  context: ReplayHeldContext;
  forget: () => void;
} {
  let parties: ReplayParties | null = null;
  const context: ReplayHeldContext = {
    parties: () => (parties ??= replayPartiesIn(objects.values())),
    character: (identifier) => {
      const character = objects.get(identifier);
      return character?.aliasName === CHARACTER_ALIAS ? heldOnReplayBoard(character, objects) : null;
    },
  };
  return { context, forget: () => (parties = null) };
}

/** A thing on a recorded board as {@link visibilityOfHeld} judges it, with what holds it there and its kind. */
export function heldOnReplayBoard(
  snapshot: ReplayObjectSnapshot,
  objects: ReadonlyMap<string, ReplayObjectSnapshot>
): ReplayHeld {
  const parent = objects.get(textOf(snapshot.syncData['parentIdentifier']));
  return heldOfSyncData(snapshot.syncData, parent, snapshot.aliasName);
}

/**
 * Who stands in which party on a recorded board: the owner and the party of every character, wherever
 * it is, and the players each party names, as the table reads them to seat a player; and who is in the
 * room as a player, by the cursors on the board, as the table reads them to seat a guest.
 */
export function replayPartiesIn(snapshots: Iterable<ReplayObjectSnapshot>): ReplayParties {
  const members: PartyMemberLike[] = [];
  const parties: PartyPlayersLike[] = [];
  const cursors: { role: string; userId: string }[] = [];
  for (const snapshot of snapshots) {
    const read = rosterReadOf(snapshot);
    if (read?.kind === 'seat') cursors.push(read.seat);
    else if (read?.kind === 'member') members.push(read.member);
    else if (read?.kind === 'party') parties.push(read.party);
  }
  return { members, parties, players: playersAmong(cursors) };
}

/**
 * What the roster ({@link replayPartiesIn}) reads of a thing on a recorded board, as one string to compare:
 * the same for as long as none of it changes, and empty for nothing or a thing of a kind the roster does
 * not read. A character is read by its owner and party, a party by its players, a cursor by the role its
 * user is in the room as.
 */
export function replayRosterFaceOf(snapshot: ReplayObjectSnapshot | undefined): string {
  const read = snapshot ? rosterReadOf(snapshot) : null;
  return read ? JSON.stringify(read) : '';
}

type RosterRead =
  | { kind: 'seat'; seat: { role: string; userId: string } }
  | { kind: 'member'; member: PartyMemberLike }
  | { kind: 'party'; party: PartyPlayersLike };

function rosterReadOf(snapshot: ReplayObjectSnapshot): RosterRead | null {
  const read = (name: string) => textOf(syncValueOf(snapshot.syncData, name));
  if (snapshot.aliasName === PEER_CURSOR_ALIAS) {
    return { kind: 'seat', seat: { role: read('role'), userId: read('userId') } };
  }
  if (snapshot.aliasName === CHARACTER_ALIAS) {
    return { kind: 'member', member: { owner: read('owner'), partyIdentifier: read('partyIdentifier') } };
  }
  if (snapshot.aliasName === PARTY_ALIAS) {
    return {
      kind: 'party',
      party: { identifier: snapshot.identifier, playerIds: readPartyIdentifiers(read('players')) },
    };
  }
  return null;
}

/**
 * The pieces on a board that were kept from somebody, with who could see each, each judged as it
 * stands there, with what holds it ({@link heldOnReplayBoard}). Public pieces are left out.
 */
export function hiddenPiecesIn(snapshots: readonly ReplayObjectSnapshot[]): Map<string, ReplayVisibility> {
  const hidden = new Map<string, ReplayVisibility>();
  const objects = new Map(snapshots.map((snapshot) => [snapshot.identifier, snapshot]));
  const { context } = replayBoardContext(objects);
  for (const snapshot of snapshots) {
    const visibility = visibilityOfHeld(heldOnReplayBoard(snapshot, objects), context);
    if (visibility.kind !== 'public') hidden.set(snapshot.identifier, visibility);
  }
  return hidden;
}

/** A visibility as a detail holds it, or null where what it holds is none. */
export function replayVisibilityIn(value: unknown): ReplayVisibility | null {
  if (typeof value !== 'object' || value === null) return null;
  const kind = (value as { kind?: unknown }).kind;
  if (kind === 'public') return PUBLIC_VISIBILITY;
  if (kind === 'gm-only') return GM_ONLY_VISIBILITY;
  if (kind === 'players') return PLAYERS_VISIBILITY;
  if (kind !== 'direct') return null;
  const to = (value as { to?: unknown }).to;
  return directTo(
    Array.isArray(to) ? to.filter((id): id is string => typeof id === 'string') : [],
    (value as { guests?: unknown }).guests === true
  );
}

/**
 * The thing on a recorded board that answers for who sees an object: the object itself where it is a
 * thing set out somewhere, as a piece is, and otherwise the nearest such thing it is part of. Null where
 * there is none.
 */
export function replayHolderOf(
  identifier: string,
  objects: ReadonlyMap<string, ReplayObjectSnapshot>
): ReplayObjectSnapshot | null {
  const seen = new Set<string>();
  for (let at = objects.get(identifier); at && !seen.has(at.identifier);) {
    if (syncValueOf(at.syncData, 'location') !== undefined) return at;
    seen.add(at.identifier);
    at = objects.get(textOf(at.syncData['parentIdentifier']));
  }
  return null;
}

/**
 * Whether events of this kind describe the thing they name, and are seen as that thing is seen, as
 * opposed to naming it in passing, as whose turn it is or what an effect was cast at do: such a line is
 * the room's to read, and only the name in it is kept from whoever the table keeps the thing from.
 */
export function describesReplayThing(kind: ReplayEventKind): boolean {
  return OBJECT_KINDS.has(kind);
}

/** Whether two visibilities let the same seats see. */
export function sameVisibility(a: ReplayVisibility, b: ReplayVisibility): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind !== 'direct' || b.kind !== 'direct') return true;
  if ((a.guests === true) !== (b.guests === true)) return false;
  return a.to.length === b.to.length && a.to.every((userId) => b.to.includes(userId));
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
  ReplayEventKind.ObjectLook,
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
