import { computed, inject, Injectable } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { callPartyOrder, type PartyDoing } from '@axe/core/event/domain-events';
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
import { actsByItself } from '@axe/domain/adventure/turn-hand';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { limitSubjectOf } from '@axe/domain/peer/limit-subject';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { mayEditBoard, mayHandle, type PlayReader } from '@axe/domain/peer/play-limits';
import type { TurnState } from '@axe/domain/tabletop/turn-state';

/** What keeps a seat from leading an adventure: a game master who is here to, or a board it may not change. */
export const LEAD_BARS = ['master', 'board'] as const;
export type LeadBar = (typeof LEAD_BARS)[number];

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
    if (!hand || hand.actsByItself === byItself) return;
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

  /** Asks the seat that runs the adventure to have the party, or the one of them named, do something, with something named too. */
  ask(doing: PartyDoing, who?: string, what?: string): void {
    const run = this.run();
    if (!run) return;
    callPartyOrder({ run: run.identifier, doing, ...(who ? { who } : {}), ...(what ? { what } : {}) }, seatToAsk(run));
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

/** Whether a mark is one of the party's: one of them, or one a spell called up to go with them. */
function isOfParty(run: DungeonRun, mark: string): boolean {
  return readMarks(run.heroes).includes(mark) || readMarks(run.allies).includes(mark);
}
