import { computed, DestroyRef, effect, inject, Injectable, untracked } from '@angular/core';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureClockService } from '@axe/application/adventure/adventure-clock.service';
import { AdventureDeedsService } from '@axe/application/adventure/adventure-deeds.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureFoeLookService } from '@axe/application/adventure/adventure-foe-look.service';
import { AdventureLookoutService } from '@axe/application/adventure/adventure-lookout.service';
import { AdventurePartyService } from '@axe/application/adventure/adventure-party.service';
import { AdventurePatrolService } from '@axe/application/adventure/adventure-patrol.service';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { AdventureSeatService } from '@axe/application/adventure/adventure-seat.service';
import { AdventureSnareService } from '@axe/application/adventure/adventure-snare.service';
import { AdventureTallyService } from '@axe/application/adventure/adventure-tally.service';
import { AdventureTurnService } from '@axe/application/adventure/adventure-turn.service';
import { AdventureWardenService } from '@axe/application/adventure/adventure-warden.service';
import { FIGHT_TOLD_MS, FightCallService } from '@axe/application/adventure/fight-call.service';
import { fightSidesOf } from '@axe/application/adventure/fight-sides';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { MoveWardenService } from '@axe/application/tabletop/move-warden.service';
import { TableFocusService } from '@axe/application/tabletop/table-focus.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { SeatViewPreferenceService } from '@axe/application/ui/seat-view-preference.service';
import { handOrder$, partyOrder$ } from '@axe/core/event/domain-events';
import { getMyPeerId } from '@axe/core/network/peer-context-source';
import { ObjectStore } from '@axe/core/sync/object-store';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { readMarks, readRunFight, readRunOptions } from '@axe/domain/adventure/run-records';
import { heroesOf } from '@axe/domain/adventure/run-sides';
import { GameCharacter } from '@axe/domain/character/game-character';
import { Party } from '@axe/domain/party/party';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { piecesByKey } from '@axe/domain/scene/scene-cast';
import { ISOMETRIC_RECOMMENDATION } from '@axe/domain/tabletop/seat-view';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { TurnState } from '@axe/domain/tabletop/turn-state';

/** How long after something changes the board is looked over for who has noticed whom, with all that changes meanwhile. */
export const LOOK_MS = 150;

/** How often the bands that keep a round walk on a little, in ms. */
export const ROUND_EVERY_MS = 10_000;

/** How much of a floor is in sight about the party as a seat comes to it, in cells across the screen's shorter side. */
const PARTY_CELLS = 18;

/** What of the room changing has the board looked over. */
const LOOKED_FOR = [GameCharacter, Terrain, PeerCursor, DungeonRun, TurnState].map(({ aliasName }) => aliasName);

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
  private readonly clock = inject(AdventureClockService);
  private readonly deeds = inject(AdventureDeedsService);
  private readonly chat = inject(ChatMessageService);
  private readonly seat = inject(AdventureSeatService);
  private readonly lookout = inject(AdventureLookoutService);
  private readonly fights = inject(AdventureFightService);
  private readonly turns = inject(TurnOrderService);
  private readonly turn = inject(AdventureTurnService);
  private readonly snares = inject(AdventureSnareService);
  private readonly patrol = inject(AdventurePatrolService);
  private readonly party = inject(AdventurePartyService);
  private readonly tallies = inject(AdventureTallyService);
  private readonly moves = inject(MoveWardenService);
  private readonly warden = inject(AdventureWardenService);
  private readonly vision = inject(VisionService);
  private readonly tabletop = inject(TabletopService);
  private readonly seatView = inject(SeatViewPreferenceService);
  private readonly focus = inject(TableFocusService);

  private readonly run = inject(AdventureRunService).run;
  private readonly call = inject(FightCallService);

  /** The adventure this seat last saw, and whether a fight was going on in it. */
  private seen: { run: string; fights: boolean } | null = null;
  /** The floor this seat's view was last brought to the party on. */
  private shownFloor = '';
  private lookTimer: ReturnType<typeof setTimeout> | null = null;
  private openingTimer: ReturnType<typeof setTimeout> | null = null;
  /** What has the bands that keep a round walk on, while there is an adventure. */
  private rounds: ReturnType<typeof setInterval> | null = null;

  /** The party this seat's master goes about with, or null where the seat is none's or sees everything. */
  private readonly goesWith = computed(() => {
    const run = this.run();
    return run && readRunOptions(run.options).masterExplores ? heroesOf(run) : null;
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    inject(AdventureFoeLookService);
    effect(() => {
      const run = this.run();
      untracked(() => this.follow(run));
    });
    effect(() => {
      const party = this.goesWith();
      untracked(() => this.vision.exploresWith.set(party));
    });
    effect(() => {
      const run = this.run();
      this.objectChange.collectionOf(GameCharacter.aliasName)();
      const isInView = run !== null && run.table?.identifier === this.tabletop.tableInView();
      untracked(() => this.show(isInView ? run : null));
    });
    effect(() => {
      if (this.seat.runs()) untracked(() => this.stir());
    });
    effect(() => {
      const marks = this.carriedMarks();
      untracked(() => this.warden.holdCarried(marks));
    });
    this.objectChange.objectChanged$.subscribe((event) => {
      if (LOOKED_FOR.includes(event.aliasName) && !this.isInHand(event.identifier)) this.stir();
    }, destroyRef);
    handOrder$.subscribe(({ run: id, from, ...order }) => {
      this.onAsked(id, from, (run, seat) => void this.turn.obey(run, order, seat));
    }, destroyRef);
    partyOrder$.subscribe(({ run: id, from, ...order }) => {
      this.onAsked(id, from, (run, seat) => this.party.obey(run, order, seat));
    }, destroyRef);
    destroyRef.onDestroy(() => {
      for (const timer of [this.lookTimer, this.openingTimer]) if (timer !== null) clearTimeout(timer);
      this.follow(null);
      this.vision.exploresWith.set(null);
      this.seatView.suggest(null);
    });
  }

  /**
   * Whether something is a piece a hand in the room is carrying. It is nowhere yet: it tires nobody, wakes nothing and
   * takes no time, however it is moved about, until it is put down, which the board is looked over for.
   */
  private isInHand(identifier: string): boolean {
    const marks = PeerCursor.linkedCursors().flatMap(({ carrying }) => carrying || []);
    if (marks.length < 1) return false;
    const piece = this.store.get(identifier);
    return piece instanceof GameCharacter && marks.includes(piece.sceneKey);
  }

  /** Sees to what a seat asks for, on the seat that runs the adventure it is asked of. */
  private onAsked(id: string, from: string, see: (run: DungeonRun, seat: PeerCursor) => void): void {
    const run = DungeonRun.current();
    const seat = from === getMyPeerId() ? PeerCursor.myCursor : PeerCursor.findByPeerId(from);
    if (run?.identifier === id && seat && this.seat.runs()) see(run, seat);
  }

  /**
   * Shows a seat the floor in view: corner on and without perspective, for a reader who has never chosen a
   * way of looking, and the party in the middle of it as the seat first comes to it.
   */
  private show(run: DungeonRun | null): void {
    this.seatView.suggest(run ? ISOMETRIC_RECOMMENDATION : null);
    const floor = run ? `${run.identifier} ${run.floor}` : this.shownFloor;
    if (!run || floor === this.shownFloor) return;
    const named = piecesByKey(this.store.getObjects<GameCharacter>(GameCharacter));
    const party = readMarks(run.heroes).flatMap((mark) => named.get(mark) ?? []);
    if (party.length < 1) return;
    this.shownFloor = floor;
    this.focus.focusAround(party, PARTY_CELLS);
  }

  /** The marks of the pieces of the adventure the hands linked to the room are carrying, this seat's own among them. */
  private carriedMarks(): Set<string> {
    const marks = new Set<string>();
    if (!this.run()) return marks;
    this.objectChange.networkVersion();
    this.objectChange.collectionOf(PeerCursor.aliasName)();
    for (const cursor of PeerCursor.linkedCursors()) {
      this.objectChange.versionOf(cursor.identifier)();
      if (cursor.carrying) marks.add(cursor.carrying);
    }
    return marks;
  }

  private follow(run: DungeonRun | null): void {
    this.moves.current = run ? this.warden : null;
    this.watchFor(run);
    if (!run && this.rounds !== null) {
      clearInterval(this.rounds);
      this.rounds = null;
    }
    if (!run) return;
    this.rounds ??= setInterval(() => this.walkRounds(), ROUND_EVERY_MS);
    void this.boards.ready(run).then((isReady) => isReady && this.stir());
  }

  /** Tells this seat of a fight it saw begin, and not of one that was going on as it came. */
  private watchFor(run: DungeonRun | null): void {
    const fight = run && readRunFight(run.fight);
    const fights = fight !== null;
    if (run && fight && this.seen?.run === run.identifier && !this.seen.fights) {
      const board = this.boards.read(run);
      const sides = board ? fightSidesOf(board, fight, (mark) => this.boards.isKnown(board, mark)) : undefined;
      this.call.call({ ambush: fight.ambush, sprung: fight.sprung, sides });
    }
    this.seen = run && { run: run.identifier, fights };
    this.call.expect(run !== null);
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
    const board = this.boards.read(run);
    if (board) this.snares.mark(board);
    if (board && !run.isLost && !this.deeds.isAsked(run)) this.clock.walked(board);
    if (run.isPaused || run.isLost) return;
    if (readRunFight(run.fight) || this.deeds.isAsked(run)) {
      if (this.turns.phase === 'idle' && !this.deeds.isAsked(run)) this.openRounds();
      else void this.turn.play(run);
      return;
    }
    if (!board || this.fights.sendOn(run)) return;
    this.fights.settleFled(run);
    this.fights.settleWoken(board);
    this.deeds.do(run, { is: 'fallen' });
    if (this.deeds.isAsked(run)) return;
    const roused = this.lookout.noticing(board);
    if (roused.length > 0) this.fights.begin(run, roused);
    else this.deeds.do(run, { is: 'look' });
  }

  /**
   * Has the bands that keep a round walk on a little, and the time played written down. One that comes in sight
   * of the party is seen to as it does.
   */
  private walkRounds(): void {
    const run = DungeonRun.current();
    if (!run) return;
    if (this.seat.runs()) this.tallies.beat(run);
    void this.patrol.round(run);
  }

  /**
   * Begins the rounds of a fight once the room has been told of it and seen who goes first, unless they have begun; or
   * has those who may change places in the order do so first.
   */
  private openRounds(): void {
    if (this.openingTimer !== null) return;
    this.openingTimer = setTimeout(() => {
      const run = this.runToOpen();
      const watched = run ? this.fights.showOrder(run) : 0;
      this.openingTimer = setTimeout(() => {
        this.openingTimer = null;
        const run = this.runToOpen();
        if (!run) return;
        if (readRunFight(run.fight)?.swaps) void this.turn.play(run);
        else this.fights.startRounds();
      }, watched);
    }, FIGHT_TOLD_MS);
  }

  /** The adventure with a fight on whose rounds this seat has yet to begin, or null where there is none. */
  private runToOpen(): DungeonRun | null {
    const run = DungeonRun.current();
    return run && readRunFight(run.fight) && this.seat.runs() && this.turns.phase === 'idle' ? run : null;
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
