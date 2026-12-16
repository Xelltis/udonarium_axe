import { computed, DestroyRef, effect, inject, Injectable, untracked } from '@angular/core';
import { heroesOf } from '@axe/application/adventure/adventure-begin.service';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureFightService, FIGHT_TOLD_MS } from '@axe/application/adventure/adventure-fight.service';
import { AdventureLookoutService } from '@axe/application/adventure/adventure-lookout.service';
import { AdventureSeatService } from '@axe/application/adventure/adventure-seat.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { MoveWardenService } from '@axe/application/tabletop/move-warden.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { Logger } from '@axe/core/logging/logger';
import { ObjectStore } from '@axe/core/sync/object-store';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { readMarks, readRunFight, readRunOptions } from '@axe/domain/adventure/run-records';
import { GameCharacter } from '@axe/domain/character/game-character';
import { Party } from '@axe/domain/party/party';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { Terrain } from '@axe/domain/tabletop/terrain';

/** How long after something changes the board is looked over for who has noticed whom, with all that changes meanwhile. */
export const LOOK_MS = 150;

/** What of the room changing has the board looked over. */
const LOOKED_FOR = [GameCharacter.aliasName, Terrain.aliasName, PeerCursor.aliasName, DungeonRun.aliasName];

/**
 * Keeps the adventure the room is on going, from the moment there is one: the rules read, the way pieces
 * get about kept to on this seat, a master who goes along seeing what the party sees, and, on the one
 * seat that runs it, whatever happens by itself.
 */
@Injectable({ providedIn: 'root' })
export class AdventureDeskService {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly store = inject(ObjectStore);
  private readonly boards = inject(AdventureBoardService);
  private readonly seat = inject(AdventureSeatService);
  private readonly lookout = inject(AdventureLookoutService);
  private readonly fights = inject(AdventureFightService);
  private readonly turns = inject(TurnOrderService);
  private readonly warden = inject(MoveWardenService);
  private readonly vision = inject(VisionService);

  private lookTimer: ReturnType<typeof setTimeout> | null = null;
  private openingTimer: ReturnType<typeof setTimeout> | null = null;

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

  /** The party this seat's master goes about with, or null where the seat is none's or sees everything. */
  private readonly goesWith = computed(() => {
    const run = this.run();
    return run && readRunOptions(run.options).masterExplores ? heroesOf(run) : null;
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    effect(() => {
      const run = this.run();
      untracked(() => this.follow(run));
    });
    effect(() => {
      const party = this.goesWith();
      untracked(() => this.vision.exploresWith.set(party));
    });
    effect(() => {
      if (this.seat.runs()) untracked(() => this.stir());
    });
    this.objectChange.objectChanged$.subscribe((event) => {
      if (LOOKED_FOR.includes(event.aliasName)) this.stir();
    }, destroyRef);
    destroyRef.onDestroy(() => {
      for (const timer of [this.lookTimer, this.openingTimer]) if (timer !== null) clearTimeout(timer);
      this.follow(null);
      this.vision.exploresWith.set(null);
    });
  }

  private follow(run: DungeonRun | null): void {
    this.warden.current = run ? this.lookout : null;
    if (!run) return;
    void this.boards
      .prepare(run)
      .then(() => this.stir())
      .catch((error: unknown) => Logger.warn('[Adventure] the rules could not be read', error));
  }

  /** Has the board looked over in a moment, unless it is about to be. */
  private stir(): void {
    if (this.lookTimer !== null) return;
    this.lookTimer = setTimeout(() => {
      this.lookTimer = null;
      this.lookOver();
    }, LOOK_MS);
  }

  private lookOver(): void {
    const run = DungeonRun.current();
    if (!run || !this.seat.runs()) return;
    this.takeInPlayers(run);
    if (run.isPaused) return;
    if (readRunFight(run.fight)) {
      this.openRounds();
      return;
    }
    const board = this.boards.read(run);
    const roused = board ? this.lookout.noticing(board) : [];
    if (roused.length > 0) this.fights.begin(run, roused);
  }

  /** Begins the rounds of a fight once the room has been told of it, unless they have begun. */
  private openRounds(): void {
    if (this.turns.phase !== 'idle' || this.openingTimer !== null) return;
    this.openingTimer = setTimeout(() => {
      this.openingTimer = null;
      const run = DungeonRun.current();
      if (run && readRunFight(run.fight) && this.seat.runs() && this.turns.phase === 'idle') this.fights.startRounds();
    }, FIGHT_TOLD_MS);
  }

  /** Has every player who has come since see what the party sees. */
  private takeInPlayers(run: DungeonRun): void {
    const party = this.store.get(heroesOf(run));
    if (!(party instanceof Party) || readMarks(run.heroes).length < 1) return;
    const named = party.players.split(' ').filter((one) => one);
    const players = PeerCursor.linkedCursors()
      .filter(({ role, userId }) => role === PeerRole.Player && userId !== '' && !named.includes(userId))
      .map(({ userId }) => userId);
    if (players.length > 0) party.players = [...named, ...players].join(' ');
  }
}
