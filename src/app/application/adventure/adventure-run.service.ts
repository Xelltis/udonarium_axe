import { computed, inject, Injectable } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { type AskedOfHand, callPartyOrder, type PartyDoing } from '@axe/core/event/domain-events';
import { getPeerContext } from '@axe/core/network/peer-context-source';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import {
  changeRunOptions,
  readFightersKept,
  readMarks,
  readRunBands,
  type RunOptions,
} from '@axe/domain/adventure/run-records';
import { seatToAsk } from '@axe/domain/adventure/run-seat';
import { actsByItself, keptOver, keptToOrders } from '@axe/domain/adventure/turn-hand';
import { GameCharacter } from '@axe/domain/character/game-character';
import { limitSubjectOf } from '@axe/domain/peer/limit-subject';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { mayEditBoard, mayHandle, type PlayReader } from '@axe/domain/peer/play-limits';
import { piecesByKey } from '@axe/domain/scene/scene-cast';
import type { TurnState } from '@axe/domain/tabletop/turn-state';

/** What keeps a seat from leading an adventure: a game master who is here to, or a board it may not change. */
export const LEAD_BARS = ['master', 'board'] as const;
export type LeadBar = (typeof LEAD_BARS)[number];

/** What is asked for of the lair of a foe: that the floor it is on be that, or that it have none there. */
export const HERE = 'here';
const ELSEWHERE = 'elsewhere';

/** Who plays the turns of a piece on an adventure. */
export interface HandOnTurns {
  readonly isFoe: boolean;
  /** Whether its turns go by themselves, a hand playing them otherwise. */
  readonly actsByItself: boolean;
}

/**
 * The adventure the room is on, and what the one who leads it does to it. A game master leads where
 * there is one, and anybody who may change the board where there is none.
 */
@Injectable({ providedIn: 'root' })
export class AdventureRunService {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly permission = inject(RolePermissionService);
  private readonly store = inject(ObjectStore);

  /** The adventure the room is on, read again as it changes; null on none. */
  readonly run = computed(
    () => {
      this.objectChange.collectionOf(DungeonRun.aliasName)();
      const run = DungeonRun.current();
      if (run) this.objectChange.versionOf(run.identifier)();
      return run;
    },
    { equal: () => false }
  );

  private readonly isMasterHere = computed(() => {
    this.objectChange.networkVersion();
    this.objectChange.collectionOf(PeerCursor.aliasName)();
    return PeerCursor.linkedCursors().some((cursor) => {
      this.objectChange.versionOf(cursor.identifier)();
      return cursor.isGameMaster;
    });
  });

  /** What keeps this seat from leading an adventure, or null where nothing does. */
  readonly barred = computed((): LeadBar | null => {
    if (this.permission.isGameMaster()) return null;
    if (this.isMasterHere()) return 'master';
    return this.permission.canEditBoard() ? null : 'board';
  });

  /** Whether a fight of the adventure is going on. */
  readonly isFighting = computed(() => (this.run()?.fight ?? '') !== '');

  /** Whether anybody of the adventure may be being asked something, in a fight or with none on. */
  readonly isAsked = computed(() => (this.run()?.asks ?? '') !== '');

  /** How the adventure ended, or null while it goes on, and with none. */
  readonly ended = computed(() => this.run()?.end ?? null);

  /** Whether the party goes about a floor with no fight on. */
  readonly isExploring = computed(() => this.run() !== null && !this.isFighting() && this.ended() !== 'lost');

  /** The piece whose turn it is in a fight of the adventure, '' while it is nobody's; null with no fight on. */
  readonly inTurn = computed<string | null>(() => {
    if (!this.isFighting()) return null;
    this.objectChange.collectionOf('TurnState')();
    this.objectChange.versionOf('TurnState')();
    return this.store.get<TurnState>('TurnState')?.currentIdentifier ?? '';
  });

  /** Whether this seat leads a fight of the adventure that is going on. */
  readonly leadsFight = computed(() => this.isFighting() && this.barred() === null);

  /**
   * Who plays the turns of a piece, for a seat that may say so: whoever leads the adventure of a foe, and
   * anybody of one of the party. Null for a piece of no adventure, and for a seat that has no say.
   */
  handOn(piece: GameCharacter): HandOnTurns | null {
    const turns = this.turnsOf(piece);
    return turns?.isFoe && this.barred() !== null ? null : turns;
  }

  /** Whether the turns of a piece go by themselves, so that nobody need be told that one has come. */
  goesByItself(piece: GameCharacter): boolean {
    return this.turnsOf(piece)?.actsByItself ?? false;
  }

  /** How the turns of a piece on the adventure are played, or null for one of no adventure. */
  private turnsOf(piece: GameCharacter): HandOnTurns | null {
    const run = this.run();
    if (!run || !piece.sceneKey) return null;
    const over = keptOver(run.fighters, piece.sceneKey);
    const master = over !== undefined && over !== piece.sceneKey ? this.pieceOf(over) : undefined;
    if (master) return this.ownTurnsOf(run, master);
    const own = this.ownTurnsOf(run, piece);
    if (own && keptToOrders(run.fighters, piece.sceneKey)) return { ...own, actsByItself: true };
    return own && over === piece.sceneKey ? { ...own, actsByItself: false } : own;
  }

  /** How the turns of a piece on the adventure are played with nothing on it that has another hand play them. */
  private ownTurnsOf(run: DungeonRun, piece: GameCharacter): HandOnTurns | null {
    const band = readRunBands(run.bands).find(({ pieces }) => pieces.includes(piece.sceneKey)) ?? null;
    if (!band && !isOfParty(run, piece.sceneKey)) return null;
    return { isFoe: band !== null, actsByItself: actsByItself({ piece, band }) };
  }

  /** Whether a seat may lead the adventure, its own seat where none is named: see {@link barred}. */
  mayLead(seat: PeerCursor = PeerCursor.myCursor): boolean {
    if (!seat) return false;
    const reader: PlayReader = { role: seat.role, userId: seat.userId, inRoom: this.isInRoom() };
    return seat.isGameMaster || (!this.isMasterHere() && mayEditBoard(this.permission.limits(), reader));
  }

  /**
   * Whether a seat may play the turns of a piece that are left to a hand, its own seat where none is named:
   * those of a foe whoever leads, and those of one of the party the game master, and whoever may handle the
   * piece. One somebody else holds is theirs to play for as long as they are in the room.
   */
  mayPlay(piece: GameCharacter, seat: PeerCursor = PeerCursor.myCursor): boolean {
    const run = this.run();
    if (!run || !seat || !piece.sceneKey) return false;
    const over = keptOver(run.fighters, piece.sceneKey);
    const master = over !== undefined && over !== piece.sceneKey ? this.pieceOf(over) : undefined;
    return this.mayPlayOwn(run, master ?? piece, seat);
  }

  /** The piece of one of the adventure, by its mark. */
  private pieceOf(mark: string): GameCharacter | undefined {
    return piecesByKey(this.store.getObjects<GameCharacter>(GameCharacter)).get(mark);
  }

  /** Whether a seat may play a piece with nothing on it that has another hand play it. */
  private mayPlayOwn(run: DungeonRun, piece: GameCharacter, seat: PeerCursor): boolean {
    if (readRunBands(run.bands).some(({ pieces }) => pieces.includes(piece.sceneKey))) return this.mayLead(seat);
    if (!isOfParty(run, piece.sceneKey)) return false;
    if (seat.isGameMaster) return true;
    const reader: PlayReader = { role: seat.role, userId: seat.userId, inRoom: this.isInRoom() };
    return mayHandle(this.permission.limits(), reader, limitSubjectOf(piece)) && !this.isAnothers(piece, seat);
  }

  /** Whether a piece is somebody's who is in the room and not at a seat, its own seat where none is named. */
  isAnothers({ owner }: GameCharacter, seat: PeerCursor = PeerCursor.myCursor): boolean {
    return owner !== '' && owner !== seat?.userId && PeerCursor.linkedCursors().some(({ userId }) => userId === owner);
  }

  private isInRoom(): boolean {
    this.objectChange.networkVersion();
    return getPeerContext()?.isRoom ?? false;
  }

  /** Has the turns of a piece go by themselves, or leaves them to a hand. */
  setActsByItself(piece: GameCharacter, byItself: boolean): void {
    const hand = this.handOn(piece);
    const { fighters = '' } = this.run() ?? {};
    const isOver = keptOver(fighters, piece.sceneKey) !== undefined || keptToOrders(fighters, piece.sceneKey);
    if (!hand || isOver || hand.actsByItself === byItself) return;
    GameObject.unwatched(() => (piece.autoPlay = hand.isFoe ? (byItself ? '' : '0') : byItself ? '1' : ''));
  }

  /**
   * Whether one of the party goes quietly, for a seat that may say so of them; null for any other piece,
   * and for everybody while a fight is on, where hiding is something done in a turn.
   */
  sneaks(piece: GameCharacter): boolean | null {
    const run = this.run();
    if (!run || this.isFighting() || this.turnsOf(piece)?.isFoe !== false || !this.mayPlay(piece)) return null;
    return readFightersKept(run.fighters)[piece.sceneKey]?.hidden !== undefined;
  }

  /**
   * Whether one of the party has been sent off to another plane for good and may be called back: for a seat that may
   * lead the adventure, while no fight is on.
   */
  isAway(piece: GameCharacter): boolean {
    const run = this.run();
    if (!run || this.isFighting() || this.barred() !== null || this.turnsOf(piece)?.isFoe !== false) return false;
    const kept = readFightersKept(run.fighters)[piece.sceneKey];
    return kept?.gone === true && !kept.effects?.some(({ jarred, bound }) => jarred || bound);
  }

  /**
   * What is to end the spell that imprisons one of the adventure, in the words of whoever cast it, blank where nothing
   * was said: for a seat that may lead the adventure, while no fight is on; null for any other piece and seat.
   */
  imprisonedTill(piece: GameCharacter): string | null {
    const run = this.run();
    if (!run || this.isFighting() || this.barred() !== null || !this.turnsOf(piece)) return null;
    const { effects = [] } = readFightersKept(run.fighters)[piece.sceneKey] ?? {};
    const bound = effects.find((one) => one.bound)?.bound;
    return bound ? (bound.words ?? '') : null;
  }

  /**
   * Whether a foe that has more of some things in its lair has that on the floor it is on: for a seat that may lead the
   * adventure, while no fight is on; null for any other piece and seat.
   */
  hasLair(piece: GameCharacter): boolean | null {
    const run = this.run();
    if (!run || this.isFighting() || this.barred() !== null || this.turnsOf(piece)?.isFoe !== true) return null;
    const { lair } = readFightersKept(run.fighters)[piece.sceneKey] ?? {};
    return lair === undefined ? null : lair === true || lair.length > 0;
  }

  /**
   * How one of an adventure that lies dead and is to rise by itself does that: only once it is buried, or in its time:
   * for a seat that may lead the adventure, while no fight is on; null for any other piece and seat.
   */
  risesAs(piece: GameCharacter): 'unburied' | 'due' | null {
    const run = this.run();
    if (!run || this.isFighting() || this.barred() !== null) return null;
    const { waking } = readFightersKept(run.fighters)[piece.sceneKey] ?? {};
    return waking === undefined ? null : waking.isUnburied ? 'unburied' : 'due';
  }

  /**
   * Whether its book leaves something of a foe to settle, which is written with what the foe is by the rules: for a seat
   * that may lead the adventure, while no fight is on.
   */
  maySettle(piece: GameCharacter): boolean {
    const run = this.run();
    if (!run || this.isFighting() || this.barred() !== null || this.turnsOf(piece)?.isFoe !== true) return false;
    return SETTLED.test(piece.rulesKey);
  }

  /** Whether one of the party may be given inspiration, in a fight too: for a seat that may lead the adventure. */
  mayInspire(piece: GameCharacter): boolean {
    const run = this.run();
    if (!run || run.asks !== '' || this.barred() !== null) return false;
    return ADVENTURER.test(piece.rulesKey) && this.turnsOf(piece)?.isFoe === false;
  }

  /**
   * Whom one of the party may hand its inspiration on to, by the older rules, which have a player give their own up to
   * another's character: for whoever plays that one; nobody where it has none.
   */
  mayHandOnTo(piece: GameCharacter): readonly GameCharacter[] {
    const run = this.run();
    if (!run || run.asks !== '' || !OLDER_ADVENTURER.test(piece.rulesKey) || !this.mayPlay(piece)) return [];
    const kept = readFightersKept(run.fighters);
    const isInspired = ({ sceneKey }: GameCharacter): boolean =>
      kept[sceneKey]?.effects?.some(({ boon }) => boon?.inspires) === true;
    if (!isInspired(piece)) return [];
    return readMarks(run.heroes)
      .flatMap((mark) => this.pieceOf(mark) ?? [])
      .filter((one) => one !== piece && OLDER_ADVENTURER.test(one.rulesKey) && !isInspired(one));
  }

  /** Asks for what its book leaves open of a foe to be as written (see `inVariant`). */
  settle(piece: GameCharacter, written: string): void {
    this.ask('settle', piece.sceneKey, written);
  }

  /** Asks for the floor a foe is on to be its lair, or not to be. */
  setLair(piece: GameCharacter, isHere: boolean): void {
    this.ask('lair', piece.sceneKey, isHere ? HERE : ELSEWHERE);
  }

  /** Asks the seat that runs the adventure to have the party, or the one of them named, do something, with something named too. */
  ask(doing: PartyDoing, who?: string, what?: string): void {
    const run = this.run();
    if (!run) return;
    callPartyOrder({ run: run.identifier, doing, ...(who ? { who } : {}), ...(what ? { what } : {}) }, seatToAsk(run));
  }

  /** Asks the seat that runs the adventure to have somebody of the party cast, end or do something with no fight on. */
  askToCast(who: string, order: AskedOfHand): void {
    const run = this.run();
    if (run) callPartyOrder({ run: run.identifier, doing: 'cast', who, order }, seatToAsk(run));
  }

  /** Changes some of what was chosen for an adventure while it goes on. */
  change(run: DungeonRun, options: Partial<RunOptions>): void {
    if (this.barred()) return;
    GameObject.unwatched(() => (run.options = changeRunOptions(run.options, options)));
  }

  /** Stops everything that moves by itself, or lets it go on. */
  pause(run: DungeonRun, stops: boolean): void {
    if (this.barred()) return;
    GameObject.unwatched(() => (run.paused = stops ? '1' : ''));
  }
}

/** What a piece is by the rules, where it is a monster of the books with something settled of it (see `writeRulesKey`). */
const SETTLED = /^[^/]+\/[^/@][^/]*\/[^/]+$/;

/** What a piece is by the rules, where it is an adventurer, by either book or by the older one (see `writeRulesKey`). */
const ADVENTURER = /^[^/]+\/@/;
const OLDER_ADVENTURER = /^5\.1\/@/;

/** Whether a mark is one of the party's: one of them, or one a spell called up to go with them. */
function isOfParty(run: DungeonRun, mark: string): boolean {
  return readMarks(run.heroes).includes(mark) || readMarks(run.allies).includes(mark);
}
