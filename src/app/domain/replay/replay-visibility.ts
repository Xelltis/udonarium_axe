import { cardFrontShownTo, isFaceDownState } from '@axe/domain/card/card-front';
import { characterOfHolder, handHolderOf, keeperOfHolderOwnedBy } from '@axe/domain/card/hand-location';
import { DisclosureMode } from '@axe/domain/disclosure/disclosure';
import { type PartyMemberLike, type PartyPlayersLike, readPartyIdentifiers } from '@axe/domain/party/party-membership';
import { syncValueOf } from '@axe/domain/replay/replay-diff';
import {
  GM_ONLY_VISIBILITY,
  isReplayVisibilityOpenTo,
  PLAYERS_VISIBILITY,
  PUBLIC_VISIBILITY,
  type ReplayEvent,
  ReplayEventKind,
  type ReplayTargetSnapshot,
  type ReplayViewer,
  type ReplayVisibility,
  resolveSnapshotAt,
} from '@axe/domain/replay/replay-event';
import type { ReplayObjectSnapshot } from '@axe/domain/replay/replay-keyframe';
import { objectsPlayedBy, playReplayEvent } from '@axe/domain/replay/replay-patch';
import { isPutOutOfSight } from '@axe/domain/tabletop/board-switch/concealed-place';
import { isInStealth, usersSeeingThroughStealth } from '@axe/domain/tabletop/stealth-sight';

const CHAT_TAB_ALIAS = 'chat-tab';
const CHARACTER_ALIAS = 'character';
const CARD_ALIAS = 'card';
const PARTY_ALIAS = 'party';

/** The kinds that say who stands in which party: a character by its owner and party, a party by its players. */
const PARTY_KINDS: ReadonlySet<string> = new Set([CHARACTER_ALIAS, PARTY_ALIAS]);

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

/** Who stands in which party in the room, which is how the table seats a player who sees through stealth. */
export interface ReplayParties {
  readonly members: readonly PartyMemberLike[];
  readonly parties: readonly PartyPlayersLike[];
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

const NO_PARTIES: ReplayParties = { members: [], parties: [] };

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

/** Who sees through a thing in stealth, as the table seats them. */
function visibilityOfStealth(holder: ReplayHeld, context: ReplayHeldContext): ReplayVisibility {
  const { members, parties } = (context.parties ?? (() => NO_PARTIES))();
  const piece = { owner: textOf(holder.owner), partyIdentifier: textOf(holder.partyIdentifier) };
  return { kind: 'direct', to: usersSeeingThroughStealth(piece, members, parties) };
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
  if (a.kind === 'players') return b;
  if (b.kind === 'players') return a;
  return { kind: 'direct', to: a.to.filter((userId) => b.to.includes(userId)) };
}

function textOf(value: unknown): string {
  return typeof value === 'string' ? value : '';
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
function boardContext(objects: ReadonlyMap<string, ReplayObjectSnapshot>): {
  context: ReplayHeldContext;
  forget: () => void;
} {
  let parties: ReplayParties | null = null;
  const context: ReplayHeldContext = {
    parties: () => (parties ??= replayPartiesIn(objects.values())),
    character: (identifier) => {
      const character = objects.get(identifier);
      return character?.aliasName === CHARACTER_ALIAS ? heldOnBoard(character, objects) : null;
    },
  };
  return { context, forget: () => (parties = null) };
}

/** A thing on a recorded board as {@link visibilityOfHeld} judges it, with what holds it there and its kind. */
function heldOnBoard(snapshot: ReplayObjectSnapshot, objects: ReadonlyMap<string, ReplayObjectSnapshot>): ReplayHeld {
  const parent = objects.get(textOf(snapshot.syncData['parentIdentifier']));
  return heldOfSyncData(snapshot.syncData, parent, snapshot.aliasName);
}

/**
 * Who stands in which party on a recorded board: the owner and the party of every character, wherever
 * it is, and the players each party names, as the table reads them to seat a player.
 */
export function replayPartiesIn(snapshots: Iterable<ReplayObjectSnapshot>): ReplayParties {
  const members: PartyMemberLike[] = [];
  const parties: PartyPlayersLike[] = [];
  for (const snapshot of snapshots) {
    if (snapshot.aliasName === CHARACTER_ALIAS) {
      members.push({
        owner: textOf(syncValueOf(snapshot.syncData, 'owner')),
        partyIdentifier: textOf(syncValueOf(snapshot.syncData, 'partyIdentifier')),
      });
    } else if (snapshot.aliasName === PARTY_ALIAS) {
      parties.push({
        identifier: snapshot.identifier,
        playerIds: readPartyIdentifiers(textOf(syncValueOf(snapshot.syncData, 'players'))),
      });
    }
  }
  return { members, parties };
}

/** The pieces on a board that were kept from somebody, with who could see each. Public pieces are left out. */
export function hiddenPiecesIn(snapshots: readonly ReplayObjectSnapshot[]): Map<string, ReplayVisibility> {
  const hidden = new Map<string, ReplayVisibility>();
  const { context } = boardContext(new Map(snapshots.map((snapshot) => [snapshot.identifier, snapshot])));
  for (const snapshot of snapshots) {
    const visibility = visibilityOfSyncData(snapshot.syncData, context);
    if (visibility.kind !== 'public') hidden.set(snapshot.identifier, visibility);
  }
  return hidden;
}

/**
 * The detail an event about a card, or a part of one, is given as a recording is read back, where not
 * everyone it is shown to was shown the card's front just then: who was (see {@link visibilityOfFront}),
 * so that a line names the card only to them (`mayNameReplayTarget`). An event that carries none names
 * its card to whoever sees it, as recordings made before it did.
 */
export const REPLAY_FRONT_SEEN_BY = 'frontSeenBy';

/**
 * Keeps each event about a thing to those who could see the thing just then, as the board of the
 * recording holds it and as {@link visibilityOfEventOn} judges it. The thing is judged as the event leaves
 * it, as the recorder judges it in the room: a piece going into stealth is kept to those who see through
 * it from that event on, and one coming out of it is shown to everyone from that event on, as the table
 * shows it from then; a card going into a hand face down is kept to whoever keeps the hand, and one
 * coming out of it onto the table is shown as the table shows it. A thing taken away is judged as it was
 * just before. A part, such as the HP of a piece, is judged by the piece it is part of. The board is the
 * one before the first event, played forward through the events. An event about a card is told, too, who
 * was shown the card's front just then ({@link REPLAY_FRONT_SEEN_BY}), worked out afresh each time.
 *
 * Only ever narrows: an event comes back as it was recorded where nothing keeps it, or its card's name,
 * from anyone more.
 */
export function keepHeldThingsAsSeen(
  events: readonly ReplayEvent[],
  board: readonly ReplayObjectSnapshot[]
): ReplayEvent[] {
  const objects = new Map(board.map((snapshot) => [snapshot.identifier, snapshot]));
  const { context, forget } = boardContext(objects);
  const judge = (identifier: string, event: ReplayEvent) => {
    const holder = holderOf(identifier, objects);
    if (!holder) return null;
    const held = heldOnBoard(holder, objects);
    return {
      seen: visibilityOfEventOn(held, { part: holder.identifier !== identifier, detail: event.detail }, context),
      front: holder.aliasName === CARD_ALIAS ? visibilityOfFront(held, context) : PUBLIC_VISIBILITY,
    };
  };

  return events.map((event) => {
    const judged = event.targetId && OBJECT_KINDS.has(event.kind) ? event.targetId : null;
    const removed = event.kind === ReplayEventKind.ObjectRemove;
    const leaving = judged && removed ? judge(judged, event) : null;
    if (touchesParties(event, objects)) forget();
    playReplayEvent(objects, event);
    if (touchesParties(event, objects)) forget();
    const found = judged && !removed ? judge(judged, event) : leaving;
    const visibility = found ? narrowerVisibility(event.visibility, found.seen) : event.visibility;
    const detail = withFrontSeenBy(event.detail, found?.front ?? PUBLIC_VISIBILITY);
    if (sameVisibility(visibility, event.visibility) && detail === event.detail) return event;
    return { ...event, visibility, detail };
  });
}

/** An event's detail telling who was shown its card's front, where that is not everyone; as it was where nothing changes. */
function withFrontSeenBy(
  detail: Readonly<Record<string, unknown>>,
  front: ReplayVisibility
): Readonly<Record<string, unknown>> {
  const held = asVisibility(detail[REPLAY_FRONT_SEEN_BY]);
  if (front.kind === 'public') {
    if (!(REPLAY_FRONT_SEEN_BY in detail)) return detail;
    const { [REPLAY_FRONT_SEEN_BY]: _dropped, ...rest } = detail;
    return rest;
  }
  return held && sameVisibility(held, front) ? detail : { ...detail, [REPLAY_FRONT_SEEN_BY]: front };
}

/**
 * Whether a line may name what an event is about to a viewer: anything but a card, and a card only to
 * those it says were shown its front just then ({@link REPLAY_FRONT_SEEN_BY}), with the game master.
 * Without a viewer, only a card shown to everyone is named.
 */
export function mayNameReplayTarget(event: ReplayEvent, viewer?: ReplayViewer): boolean {
  const front = asVisibility(event.detail[REPLAY_FRONT_SEEN_BY]);
  if (!front || front.kind === 'public') return true;
  return viewer ? isReplayVisibilityOpenTo(front, viewer) : false;
}

/** A visibility as a detail holds it, or null where what it holds is none. */
function asVisibility(value: unknown): ReplayVisibility | null {
  if (typeof value !== 'object' || value === null) return null;
  const kind = (value as { kind?: unknown }).kind;
  if (kind === 'public') return PUBLIC_VISIBILITY;
  if (kind === 'gm-only') return GM_ONLY_VISIBILITY;
  if (kind === 'players') return PLAYERS_VISIBILITY;
  if (kind !== 'direct') return null;
  const to = (value as { to?: unknown }).to;
  return { kind: 'direct', to: Array.isArray(to) ? to.filter((id): id is string => typeof id === 'string') : [] };
}

/**
 * The thing on a recorded board that answers for who sees an object: the object itself where it is a
 * thing set out somewhere, as a piece is, and otherwise the nearest such thing it is part of. Null where
 * there is none.
 */
function holderOf(identifier: string, objects: ReadonlyMap<string, ReplayObjectSnapshot>): ReplayObjectSnapshot | null {
  const seen = new Set<string>();
  for (let at = objects.get(identifier); at && !seen.has(at.identifier);) {
    if (syncValueOf(at.syncData, 'location') !== undefined) return at;
    seen.add(at.identifier);
    at = objects.get(textOf(at.syncData['parentIdentifier']));
  }
  return null;
}

/** Whether an event plays onto anything on the board that says who stands in which party. */
function touchesParties(event: ReplayEvent, objects: ReadonlyMap<string, ReplayObjectSnapshot>): boolean {
  return objectsPlayedBy(event).some((identifier) => PARTY_KINDS.has(objects.get(identifier)?.aliasName ?? ''));
}

function sameVisibility(a: ReplayVisibility, b: ReplayVisibility): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind !== 'direct' || b.kind !== 'direct') return true;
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
