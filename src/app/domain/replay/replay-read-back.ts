import { characterOfHolder, handHolderOf } from '@axe/domain/card/hand-location';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { LiveReplayBoard, type ReplayBoard } from '@axe/domain/replay/replay-board-index';
import { isReplayBoardPieceAlias } from '@axe/domain/replay/replay-board-kinds';
import { type ReplayBoardWitness, replayBoardWitness } from '@axe/domain/replay/replay-board-view';
import { syncValueOf } from '@axe/domain/replay/replay-diff';
import {
  isReplayVisibilityOpenTo,
  PUBLIC_VISIBILITY,
  type ReplayEvent,
  ReplayEventKind,
  type ReplayTargetSnapshot,
  type ReplayViewer,
  type ReplayVisibility,
} from '@axe/domain/replay/replay-event';
import type { ReplayObjectSnapshot } from '@axe/domain/replay/replay-keyframe';
import { objectsPlayedBy, playReplayEvent } from '@axe/domain/replay/replay-patch';
import {
  describesReplayThing,
  directTo,
  heldOnReplayBoard,
  narrowerVisibility,
  replayBoardContext,
  type ReplayHeldContext,
  replayHolderOf,
  replayVisibilityIn,
  sameVisibility,
  visibilityOfEventOn,
  visibilityOfFront,
  visibilityOfHeld,
} from '@axe/domain/replay/replay-visibility';
import {
  replayGameMastersIn,
  replayRosterOf,
  replayViewTableIn,
  ReplayVisionCache,
} from '@axe/domain/replay/replay-vision-scene';

/**
 * The detail an event is given as a recording is read back, telling who may be told the name of each
 * thing it names, where some of those it is shown to may not: a card by those shown its front just then,
 * and a character by those the table would name it to just then (`ReplayBoardWitness.names`), no more of
 * them than the recording kept the name to ({@link REPLAY_NAME_KEPT_TO}). A line reads it through
 * {@link mayNameReplayThing}. Worked out afresh each time a recording is read back.
 */
export const REPLAY_NAMED_TO = 'namedTo';

/**
 * The detail a move is given as a recording is read back, where some of those it is shown to could not
 * see the thing where it set out from: who could, as a line tells where it came from only to them
 * ({@link mayTellReplayOrigin}). Worked out afresh each time a recording is read back.
 */
export const REPLAY_FROM_SEEN_BY = 'fromSeenBy';

/**
 * The detail a line naming a piece in passing is given where the recording itself kept the name of that
 * piece to some (see {@link openOlderLinesNamingInPassing}): those it was kept to. Unlike what a reading
 * works out, it is what was recorded, so it stays with the line, a recording saved from an edit among
 * it, and every reading keeps the name to no more of them.
 */
export const REPLAY_NAME_KEPT_TO = 'nameKeptTo';

/**
 * The detail an earlier version gave an event about a card, telling who was shown its front, which
 * {@link REPLAY_NAMED_TO} now tells. A recording saved from an edit may still carry it, and reading one
 * back lets it go.
 */
const REPLAY_FRONT_SEEN_BY = 'frontSeenBy';

const CHARACTER_ALIAS = 'character';
const CARD_ALIAS = 'card';
const TERRAIN_ALIAS = 'terrain';
const TABLE_PLACE = 'table';

/**
 * Keeps each event about a thing to those who could see the thing just then, as the board of the
 * recording holds it, and tells each event who may be told the names it holds and where a moved thing
 * came from: {@link ReplayReadBack} read through at once.
 */
export function keepHeldThingsAsSeen(
  events: readonly ReplayEvent[],
  board: readonly ReplayObjectSnapshot[]
): ReplayEvent[] {
  const reading = new ReplayReadBack(events, board);
  reading.readOn(events.length);
  return reading.result;
}

/**
 * A recording being read back, a stretch of events at a time, so that a long one can be read without
 * holding up the page: what keeps each event about a thing to those who could see the thing just then,
 * as the board of the recording holds it, and tells each event who may be told the names it holds and
 * where a moved thing came from.
 *
 * A thing is judged as {@link visibilityOfEventOn} judges it, and one standing on the table in view
 * besides as the board of that moment draws it for each seat (`ReplayBoardWitness.draws`): through the
 * dark and the fog, and a block of glass for the game master alone. It is judged as the event leaves it,
 * as the recorder judges it in the room: a piece going into stealth, or into the dark, is kept to those
 * who still see it from that event on, and one coming out is shown to those who see it from then; a card
 * going into a hand face down is kept to whoever keeps the hand. A thing taken away is judged as it was
 * just before. A part, such as the HP of a piece, is judged by the piece it is part of. The board is the
 * one before the first event, played forward through the events.
 *
 * A line that names a thing in passing, as whose turn it is or what an effect was cast at, is not kept
 * from anyone for it; instead it is told who may be told the name ({@link REPLAY_NAMED_TO}), and so is a
 * line naming a card by its front. A move is told who saw its thing where it set out from
 * ({@link REPLAY_FROM_SEEN_BY}), where that is fewer than see the move.
 *
 * Only ever narrows: an event comes back as it was recorded where nothing keeps it, a name in it or
 * where it came from, from anyone more.
 */
export class ReplayReadBack {
  private readonly objects: Map<string, ReplayObjectSnapshot>;
  private readonly forget: () => void;
  private readonly judge: ThingJudge;
  private readonly seats: BoardSeats;
  private readonly read: ReplayEvent[] = [];

  constructor(
    private readonly events: readonly ReplayEvent[],
    board: readonly ReplayObjectSnapshot[]
  ) {
    this.objects = new Map(board.map((snapshot) => [snapshot.identifier, snapshot]));
    const { context, forget } = replayBoardContext(this.objects);
    this.forget = forget;
    this.seats = new BoardSeats(this.objects);
    this.judge = new ThingJudge(this.objects, context, this.seats);
  }

  /** How many events there are to read. */
  get total(): number {
    return this.events.length;
  }

  /** How many of them have been read so far. */
  get done(): number {
    return this.read.length;
  }

  /** The events read so far, in order: every one of them once none is left to read. */
  get result(): ReplayEvent[] {
    return this.read;
  }

  /**
   * Works out ahead one piece of what reading the next event may ask of the board as it stands, answering
   * whether it worked one out: after what the eyes under the fog look through changed, as the walls
   * moving, the cells of one pair of them. What reads a stretch at a time calls it until it answers false
   * before reading on, giving the page back between, so no one event is left to work all of it out at once.
   */
  readAhead(): boolean {
    return this.read.length < this.events.length && this.seats.readAhead();
  }

  /** Reads up to `count` more events, answering whether any are left to read. */
  readOn(count: number): boolean {
    const until = Math.min(this.events.length, this.read.length + Math.max(0, count));
    while (this.read.length < until) this.read.push(this.readOne(this.events[this.read.length]));
    return this.read.length < this.events.length;
  }

  private readOne(event: ReplayEvent): ReplayEvent {
    const { objects, judge, seats } = this;
    const judged = event.targetId && describesReplayThing(event.kind) ? event.targetId : null;
    const removed = event.kind === ReplayEventKind.ObjectRemove;
    const leaving = judged && removed ? judge.seen(judged, event) : null;
    const namedLeaving = removed ? judge.named(event, judged) : null;
    const origin = judged && event.kind === ReplayEventKind.ObjectMove ? judge.origin(judged, event) : null;
    const roster = seats.rosterVersion();
    seats.playing(event);
    playReplayEvent(objects, event);
    seats.played(event);
    if (seats.rosterVersion() !== roster) this.forget();
    const seen = judged && !removed ? judge.seen(judged, event) : leaving;
    const visibility = seen ? narrowerVisibility(event.visibility, seen) : event.visibility;
    const named = namedLeaving ?? judge.named(event, judged);
    const fromSeenBy = origin && narrows(origin, visibility) ? origin : null;
    const detail = withReadBack(event, named, visibility, fromSeenBy);
    if (sameVisibility(visibility, event.visibility) && detail === event.detail) return event;
    return { ...event, visibility, detail };
  }
}

/**
 * The lines of a recording made in a format before `REPLAY_PASSING_NAMES_SINCE_FORMAT` that name a piece
 * set out on the board in passing, as whose turn it is, told to the whole room as the recorder now tells
 * them. Such a recorder kept the whole line to those who could see the piece and to nobody for any other
 * reason, so the line comes back to everyone and the name in it to no more than the line was kept to
 * ({@link REPLAY_NAME_KEPT_TO}), which reading it back may narrow further but never widens. Any other
 * line is left as it was.
 */
export function openOlderLinesNamingInPassing(
  events: readonly ReplayEvent[],
  targets: readonly ReplayTargetSnapshot[]
): ReplayEvent[] {
  const kinds = new Map<string, string>();
  for (const target of targets) if (!kinds.has(target.identifier)) kinds.set(target.identifier, target.aliasName);
  return events.map((event) => {
    if (describesReplayThing(event.kind) || event.visibility.kind === 'public') return event;
    if (!isReplayBoardPieceAlias(kinds.get(event.targetId ?? '') ?? '')) return event;
    const detail = { ...event.detail, [REPLAY_NAME_KEPT_TO]: event.visibility };
    return { ...event, visibility: PUBLIC_VISIBILITY, detail };
  });
}

/**
 * Whether a line may name a thing it names to a viewer: anything it was not told to keep the name of
 * from anyone, and otherwise only to those it says may be told it ({@link REPLAY_NAMED_TO}), with the
 * game master. Without a viewer, only a name told to everyone is named.
 */
export function mayNameReplayThing(event: ReplayEvent, identifier: string, viewer?: ReplayViewer): boolean {
  const named = event.detail[REPLAY_NAMED_TO];
  const told = typeof named === 'object' && named !== null ? (named as Record<string, unknown>)[identifier] : null;
  return mayBeTold(replayVisibilityIn(told), viewer);
}

/**
 * Whether a line may tell a viewer where a moved thing set out from: anyone, unless the move says only
 * some saw it there ({@link REPLAY_FROM_SEEN_BY}), and then only them, with the game master. Without a
 * viewer, only where everyone saw it.
 */
export function mayTellReplayOrigin(event: ReplayEvent, viewer?: ReplayViewer): boolean {
  return mayBeTold(replayVisibilityIn(event.detail[REPLAY_FROM_SEEN_BY]), viewer);
}

function mayBeTold(told: ReplayVisibility | null, viewer: ReplayViewer | undefined): boolean {
  if (!told || told.kind === 'public') return true;
  return viewer ? isReplayVisibilityOpenTo(told, viewer) : false;
}

/**
 * The things an event names, by identifier: what it is about, the piece that cast an effect and those
 * it was cast at, and the character whose hand a move takes a thing out of or puts it into.
 */
export function replayThingsNamedBy(event: ReplayEvent): string[] {
  const detail = event.detail;
  const named = [event.targetId ?? '', textOf(detail['caster'])];
  if (Array.isArray(detail['targets'])) named.push(...detail['targets'].map(textOf));
  for (const end of [detail['from'], detail['to']]) {
    const hand = handHolderOf(placeNameOf(end));
    const character = hand === null ? null : characterOfHolder(hand);
    if (character !== null) named.push(character);
  }
  return [...new Set(named.filter((identifier) => identifier.length > 0))];
}

/** Whether keeping something to `told` keeps it from anyone `seen` lets see. */
function narrows(told: ReplayVisibility, seen: ReplayVisibility): boolean {
  return !sameVisibility(narrowerVisibility(seen, told), seen);
}

/**
 * An event's detail as read back: who may be told each name it holds, no more of them than the recording
 * kept the name of its piece to, and where its thing came from, where that is fewer than see the event,
 * and nothing an earlier reading left; as it was where nothing changes.
 */
function withReadBack(
  event: ReplayEvent,
  named: ReadonlyMap<string, ReplayVisibility>,
  seen: ReplayVisibility,
  fromSeenBy: ReplayVisibility | null
): Readonly<Record<string, unknown>> {
  const detail = event.detail;
  const told = new Map(named);
  const kept = replayVisibilityIn(detail[REPLAY_NAME_KEPT_TO]);
  if (kept && event.targetId) {
    const judged = told.get(event.targetId);
    told.set(event.targetId, judged ? narrowerVisibility(judged, kept) : kept);
  }
  const namedTo: Record<string, ReplayVisibility> = {};
  for (const [identifier, visibility] of told) if (narrows(visibility, seen)) namedTo[identifier] = visibility;
  const next: Record<string, unknown> = { ...detail };
  delete next[REPLAY_NAMED_TO];
  delete next[REPLAY_FROM_SEEN_BY];
  delete next[REPLAY_FRONT_SEEN_BY];
  if (Object.keys(namedTo).length > 0) next[REPLAY_NAMED_TO] = namedTo;
  if (fromSeenBy) next[REPLAY_FROM_SEEN_BY] = fromSeenBy;
  return sameDetail(detail, next) ? detail : next;
}

function sameDetail(a: Readonly<Record<string, unknown>>, b: Readonly<Record<string, unknown>>): boolean {
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every((key) => key in b && (a[key] === b[key] || sameReadBack(a[key], b[key])));
}

/** Whether two things read back say the same: the same visibility, or the same visibility by the same names. */
function sameReadBack(a: unknown, b: unknown): boolean {
  const one = replayVisibilityIn(a);
  const other = replayVisibilityIn(b);
  if (one && other) return sameVisibility(one, other);
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) return false;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  if (keys.length !== Object.keys(right).length) return false;
  return keys.every((key) => {
    const x = replayVisibilityIn(left[key]);
    const y = replayVisibilityIn(right[key]);
    return x !== null && y !== null && sameVisibility(x, y);
  });
}

/**
 * Who a recorded board shows a thing to and names a character to, seat by seat, as the board stands now:
 * the board is read again only once something has been played onto it since it was last read, and only
 * when it is asked.
 */
class BoardSeats {
  private witness: ReplayBoardWitness | null = null;
  private readers: { version: unknown; seats: readonly ReplayViewer[] } | null = null;
  private readonly cache = new ReplayVisionCache();
  private readonly board: LiveReplayBoard;
  private keeps: boolean | null = null;
  /** What the eyes looked through when the board was last read ahead to the end (see {@link readAhead}). */
  private readAheadOf: readonly unknown[] | null = null;

  constructor(private readonly objects: ReadonlyMap<string, ReplayObjectSnapshot>) {
    this.board = new LiveReplayBoard(objects);
  }

  /** What stands for who stands in which party on the board and who is in the room as what (`ReplayBoard.rosterVersion`). */
  rosterVersion(): unknown {
    return this.board.rosterVersion();
  }

  /** Notes, before an event is played onto the board, whether it touches the tables or which is in view. */
  playing(event: ReplayEvent): void {
    if (this.touchesTables(event)) this.keeps = null;
  }

  /** Takes in an event just played onto the board, which may change what it shows whom. */
  played(event: ReplayEvent): void {
    const played = objectsPlayedBy(event).filter((identifier) => identifier.length > 0);
    if (played.length < 1) return;
    this.board.played(played);
    this.witness = null;
    if (this.touchesTables(event)) this.keeps = null;
  }

  private touchesTables(event: ReplayEvent): boolean {
    return objectsPlayedBy(event).some((identifier) => {
      const played = this.objects.get(identifier);
      return played !== undefined && isTableOrSelecter(played);
    });
  }

  /**
   * Whether the table in view keeps anything in the dark or under the fog, which is when what stands on
   * it may be kept from a seat by where it stands.
   */
  keepsInSight(): boolean {
    if (this.keeps === null) {
      const table = replayViewTableIn(this.board);
      const flag = (name: string) => {
        const value = table ? syncValueOf(table.syncData, name) : false;
        return value === true || value === 'true';
      };
      this.keeps = flag('darknessEnabled') || flag('fogEnabled');
    }
    return this.keeps;
  }

  /**
   * Works out ahead one piece of what the board as it stands is read for once a thing on it is judged,
   * answering whether it worked one out: the cells of one pair of eyes under the fog, only once what they
   * look through has changed since the board was last read ahead to the end, as a piece crossing the floor
   * leaves every other pair as it was and the event moving it works its own out.
   */
  readAhead(): boolean {
    const looksThrough = EYES_LOOK_THROUGH.map((aliasName) => this.board.versionOf(aliasName));
    if (this.readAheadOf && sameItems(this.readAheadOf, looksThrough)) return false;
    if (this.keepsInSight() && this.read().readAhead()) return true;
    this.readAheadOf = looksThrough;
    return false;
  }

  /** Whether the board stands a thing on the table in view, for whoever may be shown it. */
  stands(identifier: string): boolean {
    return this.read().stands(identifier);
  }

  /** The seats the board shows a thing to, as a visibility. */
  shownTo(identifier: string): ReplayVisibility {
    const witness = this.read();
    return this.asVisibility((viewer) => witness.draws(identifier, viewer));
  }

  /** The seats the board would name a character to, as a visibility. */
  namesTo(identifier: string): ReplayVisibility {
    const witness = this.read();
    return this.asVisibility((viewer) => witness.names(identifier, viewer));
  }

  /**
   * The seats that pass a test, as a visibility: everyone where every seat the board knows of does, and
   * otherwise those players by name, and the guests where a guest does.
   */
  private asVisibility(passes: (viewer: ReplayViewer) => boolean): ReplayVisibility {
    const players = this.seats().filter((seat) => seat.role === PeerRole.Player);
    const passed = players.filter(passes).map((seat) => seat.userId);
    const guests = passes(GUEST_SEAT);
    if (guests && passed.length === players.length) return PUBLIC_VISIBILITY;
    return directTo(passed, guests);
  }

  private read(): ReplayBoardWitness {
    this.witness ??= replayBoardWitness(this.board, this.cache);
    return this.witness;
  }

  /** The seats a recording may be read from, read again only once the roster changes. */
  private seats(): readonly ReplayViewer[] {
    const version = this.board.rosterVersion();
    if (this.readers && this.readers.version === version) return this.readers.seats;
    const seats = readerSeatsOf(this.board);
    this.readers = { version, seats };
    return seats;
  }
}

/** A guest, who sees what the players in the room see. */
const GUEST_SEAT: ReplayViewer = { userId: '', role: PeerRole.Guest };

/**
 * The kinds of thing the eyes on a board look through, besides the eyes: the tables and which is in
 * view, the blocks, the patches of air, the raised ground and the lights.
 */
const EYES_LOOK_THROUGH = [
  'game-table',
  'TableSelecter',
  TERRAIN_ALIAS,
  'table-ambience',
  'ground-field',
  'ground-chunk',
  'light-source',
] as const;

function sameItems(a: readonly unknown[], b: readonly unknown[]): boolean {
  return a.length === b.length && a.every((item, index) => item === b[index]);
}

function isTableOrSelecter(snapshot: ReplayObjectSnapshot): boolean {
  return snapshot.aliasName === 'game-table' || snapshot.aliasName === 'TableSelecter';
}

/**
 * The players a recorded board knows of, as the seats a recording may be read from: whoever owns a
 * character or is named in a party, and whoever is in the room as a player, but anyone in the room as
 * the game master, who sees everything.
 */
function readerSeatsOf(board: ReplayBoard): ReplayViewer[] {
  const { members, parties, players: inRoom } = replayRosterOf(board);
  const players = new Set([
    ...members.map((member) => member.owner),
    ...parties.flatMap((party) => party.playerIds),
    ...inRoom,
  ]);
  players.delete('');
  for (const master of replayGameMastersIn(board)) players.delete(master);
  return [...players].map((userId) => ({ userId, role: PeerRole.Player }));
}

/** How a recording read back judges who may see a thing, be told its name, or be told where it was. */
class ThingJudge {
  constructor(
    private readonly objects: ReadonlyMap<string, ReplayObjectSnapshot>,
    private readonly context: ReplayHeldContext,
    private readonly seats: BoardSeats
  ) {}

  /**
   * Who may see what an event does to a thing, as the board stands now: as {@link visibilityOfEventOn}
   * judges it, and no wider than the board shows the thing to (see {@link sightOf}).
   */
  seen(identifier: string, event: ReplayEvent): ReplayVisibility | null {
    const holder = replayHolderOf(identifier, this.objects);
    if (!holder) return null;
    const held = heldOnReplayBoard(holder, this.objects);
    const seen = visibilityOfEventOn(
      held,
      { part: holder.identifier !== identifier, detail: event.detail },
      this.context
    );
    const sight = this.sightOf(holder);
    return sight ? narrowerVisibility(seen, sight) : seen;
  }

  /**
   * Who could see a thing where a move of it sets out from, the board standing as it does before the
   * move: as {@link visibilityOfHeld} judges the thing there and no wider than the board shows it to. A
   * thing setting out from a hand was seen there by whoever sees the hand, which is no secret of the
   * card itself, so the hand is told to all who see the move.
   */
  origin(identifier: string, event: ReplayEvent): ReplayVisibility | null {
    if (handHolderOf(placeNameOf(event.detail['from'])) !== null) return null;
    const holder = replayHolderOf(identifier, this.objects);
    if (!holder) return null;
    const seen = visibilityOfHeld(heldOnReplayBoard(holder, this.objects), this.context);
    const sight = this.sightOf(holder);
    return sight ? narrowerVisibility(seen, sight) : seen;
  }

  /**
   * Who may be told the name of each thing an event names, the board standing as it does when this is
   * asked: a card, and any part of it, those shown its front, and a character those the board names it
   * to (`ReplayBoardWitness.names`, the table's own rule) who may also see what it does
   * ({@link visibilityOfHeld}), so a piece in stealth is named to those who see through it alone. The
   * character an event describes is not asked after, as whoever is shown the event is shown it.
   */
  named(event: ReplayEvent, judged: string | null): Map<string, ReplayVisibility> {
    const named = new Map<string, ReplayVisibility>();
    const describedHolder = judged ? replayHolderOf(judged, this.objects)?.identifier : undefined;
    for (const identifier of replayThingsNamedBy(event)) {
      const holder = replayHolderOf(identifier, this.objects);
      if (!holder) continue;
      if (holder.aliasName === CARD_ALIAS) {
        const front = visibilityOfFront(heldOnReplayBoard(holder, this.objects), this.context);
        named.set(identifier, front);
        named.set(holder.identifier, front);
        continue;
      }
      if (holder.aliasName !== CHARACTER_ALIAS || holder.identifier === describedHolder) continue;
      const held = visibilityOfHeld(heldOnReplayBoard(holder, this.objects), this.context);
      const told = narrowerVisibility(this.seats.namesTo(holder.identifier), held);
      named.set(identifier, told);
      named.set(holder.identifier, told);
    }
    return named;
  }

  /**
   * The seats the board shows a thing standing on the table in view to, where where it stands may keep
   * it from a seat: in the dark or under the fog, or as a block the game master alone is shown. Null
   * where nothing of that can keep it from anyone, or the board stands it nowhere.
   */
  private sightOf(holder: ReplayObjectSnapshot): ReplayVisibility | null {
    if (
      !isReplayBoardPieceAlias(holder.aliasName) ||
      placeNameOf(syncValueOf(holder.syncData, 'location')) !== TABLE_PLACE
    ) {
      return null;
    }
    if (holder.aliasName !== TERRAIN_ALIAS && !this.seats.keepsInSight()) return null;
    if (!this.seats.stands(holder.identifier)) return null;
    return this.seats.shownTo(holder.identifier);
  }
}

/** The name of the place a move's end stands in, or empty for anything that names none. */
function placeNameOf(value: unknown): string {
  return typeof value === 'object' && value !== null ? textOf((value as { name?: unknown }).name) : '';
}

function textOf(value: unknown): string {
  return typeof value === 'string' ? value : '';
}
