import { computed, DestroyRef, effect, inject, Injectable, linkedSignal, signal } from '@angular/core';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { HAND_END } from '@axe/application/adventure/adventure-turn.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { TableToolInHandService } from '@axe/application/tabletop/table-tool-in-hand.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { callHandOrder } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import type { RunCast } from '@axe/domain/adventure/run-board';
import { readRunFight } from '@axe/domain/adventure/run-records';
import { seatToAsk } from '@axe/domain/adventure/run-seat';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { feetLeft } from '@axe/domain/rules5e/conditions';
import {
  HAND_STAND,
  HAND_WALK,
  type HandOrder,
  type HandReach,
  handReach,
  type HandUse,
  handUsesOf,
  likeliestCell,
  type Prospect,
  prospectsOf,
  type Taken,
  takenBy,
} from '@axe/domain/rules5e/hand';
import { mayStand } from '@axe/domain/rules5e/uses';
import { TurnState } from '@axe/domain/tabletop/turn-state';

/** How long the seat that runs the adventure is given to do what was asked of it, before this one is told it did not. */
export const HEARD_MS = 2500;

/** What a hand points at, on the table or among what it may choose: somebody, by their mark, or a cell. */
export interface HandPoint {
  readonly who: string | null;
  readonly cell: number | null;
}

/** Pointed at nothing. */
export const NOWHERE: HandPoint = { who: null, cell: null };

export function isSamePoint(a: HandPoint, b: HandPoint): boolean {
  return a.who === b.who && a.cell === b.cell;
}

/** Whose turn this seat's hand plays, and how far the fight has come. */
interface HandAt {
  readonly run: DungeonRun;
  readonly who: string;
  readonly nth: number;
  readonly isShowing: boolean;
  /** Whether the hand has the piece off the table now. */
  readonly isCarried: boolean;
}

function isSameAt(a: HandAt | null, b: HandAt | null): boolean {
  if (!a || !b) return a === b;
  return (
    a.run === b.run && a.who === b.who && a.nth === b.nth && a.isShowing === b.isShowing && a.isCarried === b.isCarried
  );
}

/** A turn this seat's hand plays, as everything stands now. */
export interface HandTurn {
  readonly board: AdventureBoard;
  /**
   * The fight with only those in it this reader may know of, and for one of the party, the foes about who
   * are no part of it as well: struck at, they come into it.
   */
  readonly battle: Battle;
  readonly current: RunCast;
  readonly nth: number;
  readonly uses: readonly HandUse[];
  /** Where it may be walked to, of the ground this reader is shown. */
  readonly reach: HandReach;
  /** The feet it has left to walk. */
  readonly feet: number;
  readonly mayStand: boolean;
}

/**
 * The turn this seat's hand plays in a fight of an adventure: what it may have the one whose turn it is do,
 * what it has chosen and is yet to point at, and the asking of it.
 *
 * Nothing is done here. Whatever is chosen is asked of the seat that runs the adventure, and what came of it
 * comes back as the fight does.
 */
@Injectable({ providedIn: 'root' })
export class HandTurnService {
  private readonly adventure = inject(AdventureRunService);
  private readonly boards = inject(AdventureBoardService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly snackbar = inject(SnackbarService);
  private readonly store = inject(ObjectStore);
  private readonly tools = inject(TableToolInHandService);
  private readonly turns = inject(TurnOrderService);
  private readonly vision = inject(VisionService);
  private readonly t = inject(TRANSLATE_FN);

  /** What was asked for last and has not been answered, by how far the fight had come then. */
  private readonly asked = signal<{ readonly who: string; readonly nth: number } | null>(null);
  private askedTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly chosen = signal<{ readonly who: string; readonly key: string } | null>(null);
  private readonly chosenWho = signal<readonly string[]>([]);
  private readonly sharesOut = signal(false);
  private readonly pointing = signal(NOWHERE, { equal: isSamePoint });
  /** What is pointed at now, for what would come of it to be seen before it is done. */
  readonly pointed = this.pointing.asReadonly();
  private readonly offering = signal<{ readonly who: string; readonly nth: number; readonly cell: number } | null>(
    null
  );

  /**
   * The cell a walk was put down at that would draw a blow, asked about before it is done, while the turn
   * it was put down in goes on; null for none.
   */
  readonly offered = computed<number | null>(() => {
    const at = this.at();
    const offer = this.offering();
    return at && offer?.who === at.who && offer.nth === at.nth ? offer.cell : null;
  });

  private readonly at = computed<HandAt | null>(
    () => {
      const run = this.adventure.run();
      const fight = run && readRunFight(run.fight);
      if (!run || !fight || run.isPaused) return null;
      this.objectChange.versionOf('TurnState')();
      const piece = this.store.get(this.turns.currentIdentifier);
      if (!(piece instanceof GameCharacter) || this.turns.phase !== 'acting') return null;
      this.objectChange.versionOf(piece.identifier)();
      if (fight.who !== piece.sceneKey || fight.round !== Math.max(1, TurnState.instance.round)) return null;
      const hand = this.adventure.handOn(piece);
      if (!hand || hand.actsByItself || !this.adventure.mayPlay(piece)) return null;
      return { run, who: fight.who, nth: fight.nth, isShowing: fight.busy, isCarried: this.isCarried(piece) };
    },
    { equal: isSameAt }
  );

  /**
   * The turn this seat's hand plays, as it stood before whatever is still being shown, and, while the hand
   * carries the piece, before it took it up; null for nobody's.
   */
  readonly turn = linkedSignal<HandAt | null, HandTurn | null>({
    source: this.at,
    computation: (at, previous) => {
      if (!at) return null;
      const before = previous?.value;
      return (at.isShowing || at.isCarried) && before?.current.mark === at.who ? before : this.read(at);
    },
  }).asReadonly();

  /**
   * The turn as it is laid out on the table to be played from: the same, but nobody's while a tool has the
   * presses on the table, for what would be pressed, drawn or said of it to stand back for the tool.
   */
  readonly laidOut = computed(() => (this.tools.isInHand() ? null : this.turn()));

  /** Whether what was done last is still being shown, or what was asked for has yet to be done. */
  readonly isBusy = computed(() => {
    const at = this.at();
    const asked = this.asked();
    return at !== null && (at.isShowing || (asked?.who === at.who && asked.nth === at.nth));
  });

  /** What has been chosen and is yet to be pointed at something, or null. */
  readonly armed = computed<HandUse | null>(() => {
    const turn = this.turn();
    const chosen = this.chosen();
    if (!turn || chosen?.who !== turn.current.mark) return null;
    return turn.uses.find(({ key, isReady }) => isReady && key === chosen.key) ?? null;
  });

  /** Whether what has been chosen is being shared out among several, picked out one by one before it is done. */
  readonly isPicking = computed(() => (this.armed()?.most ?? 1) > 1 && this.sharesOut());

  /**
   * Those what has been chosen may be turned on, each with what there is to look forward to: only those in
   * reach already where it is shared out among several, as one walk cannot be up to each of them.
   */
  readonly prospects = computed<readonly Prospect[]>(() => {
    const turn = this.turn();
    const armed = this.armed();
    if (!turn || !armed) return [];
    const all = prospectsOf(turn.battle, turn.current.fighter, armed.key, turn.reach);
    return this.isPicking() ? all.filter(({ feet }) => feet === 0) : all;
  });

  /** Those picked out so far for something that may be turned on several at once. */
  readonly picked = computed<readonly string[]>(() => {
    const names = this.prospects().map(({ who }) => who);
    return this.chosenWho().filter((who) => names.includes(who));
  });

  /** What something put at a place, or going out from where it is done, would take in as it is pointed now. */
  readonly taken = computed<Taken | null>(() => {
    const asks = this.armed()?.asks;
    const { cell } = this.pointing();
    if (asks === 'around') return this.takenAt(this.turn()?.current.fighter.at ?? -1);
    return asks === 'place' && cell !== null ? this.takenAt(cell) : null;
  });

  /** Those waiting for whatever is being done to be over. */
  private waiting: (() => void)[] = [];

  constructor() {
    effect(() => {
      if (!this.isBusy()) for (const tell of this.waiting.splice(0)) tell();
    });
    inject(DestroyRef).onDestroy(() => this.stopWaiting());
  }

  /** Settles once nothing asked for is yet to be done, nor anything done being shown. */
  quiet(): Promise<void> {
    return this.isBusy() ? new Promise((tell) => this.waiting.push(tell)) : Promise.resolve();
  }

  /**
   * Takes up something to do: done at once where there is nothing to point at, and otherwise held until it
   * is pointed at something. Taken up again, it is put down.
   */
  choose(use: HandUse): void {
    if (!use.isReady || this.isBusy()) return;
    if (use.asks === 'nothing') {
      this.ask({ key: use.key });
      return;
    }
    const turn = this.turn();
    if (!turn) return;
    if (this.armed()?.key === use.key) {
      this.putDown();
      return;
    }
    this.offering.set(null);
    this.chosen.set({ who: turn.current.mark, key: use.key });
    this.sharesOut.set(use.asks === 'ally' && use.most > 1);
    this.chosenWho.set(this.likeliest(use));
    const cell = use.asks === 'place' ? likeliestCell(turn.battle, turn.current.fighter, use.key) : null;
    this.pointing.set({ who: null, cell });
  }

  /** Points at something, with nothing done yet. */
  point(at: HandPoint): void {
    this.pointing.set(at);
  }

  /** Puts down whatever has been taken up, and a walk asked about. */
  putDown(): void {
    this.offering.set(null);
    this.chosen.set(null);
    this.chosenWho.set([]);
    this.pointing.set(NOWHERE);
  }

  /** Has what has been taken up shared out among several, or turned on one again. */
  shareOut(isShared: boolean): void {
    this.sharesOut.set(isShared);
    this.chosenWho.set([]);
  }

  /** Turns what has been taken up on somebody, walking up to them first where they are out of reach. */
  turnOn(who: string): void {
    const armed = this.armed();
    const prospect = this.prospects().find((one) => one.who === who);
    if (!armed || !prospect) return;
    this.ask({ key: armed.key, targets: [who], ...(prospect.feet > 0 ? { to: prospect.from } : {}) });
  }

  /** Picks somebody out among those something is to be turned on, or leaves them out again. */
  pick(who: string): void {
    const armed = this.armed();
    if (!armed || !this.isPicking() || !this.prospects().some((one) => one.who === who)) return;
    const picked = this.picked();
    if (picked.includes(who)) this.chosenWho.set(picked.filter((one) => one !== who));
    else this.chosenWho.set([...picked, who].slice(-armed.most));
  }

  /** Turns what has been taken up on those picked out. */
  turnOnPicked(): void {
    const armed = this.armed();
    if (armed && this.picked().length > 0) this.ask({ key: armed.key, targets: this.picked() });
  }

  /** What has been taken up would take in, turned on a cell; null where it cannot be. */
  takenAt(cell: number): Taken | null {
    const turn = this.turn();
    const armed = this.armed();
    if (!turn || !armed || (armed.asks !== 'place' && armed.asks !== 'around')) return null;
    const { fighter } = turn.current;
    return takenBy(turn.battle, fighter, armed.key, armed.asks === 'around' ? fighter.at : cell);
  }

  /** Turns what has been taken up on a cell. */
  turnOnCell(cell: number): void {
    const armed = this.armed();
    if (!armed || !this.takenAt(cell)) return;
    this.ask({ key: armed.key, ...(armed.asks === 'around' ? {} : { at: cell }) });
  }

  /** Walks the one whose turn it is to a cell, and answers whether there is a way there. */
  walkTo(cell: number): boolean {
    if (!this.turn()?.reach.cells.includes(cell)) return false;
    this.ask({ key: HAND_WALK, to: cell });
    return true;
  }

  /**
   * Holds a walk of the one whose turn it is to a cell to be asked about before it is done, pointing the way
   * there meanwhile.
   */
  offer(cell: number): void {
    const at = this.at();
    if (!at) return;
    this.putDown();
    this.offering.set({ who: at.who, nth: at.nth, cell });
    this.pointing.set({ who: null, cell });
  }

  /** Does the walk asked about, and answers whether there is a way there. */
  takeOffer(): boolean {
    const cell = this.offered();
    return cell !== null && this.walkTo(cell);
  }

  stand(): void {
    this.ask({ key: HAND_STAND });
  }

  /** Has the turn done with. */
  end(): void {
    this.ask({ key: HAND_END });
  }

  private isCarried({ sceneKey }: GameCharacter): boolean {
    const mine = PeerCursor.myCursor;
    if (!mine) return false;
    this.objectChange.versionOf(mine.identifier)();
    return mine.carrying === sceneKey;
  }

  private ask(order: HandOrder): void {
    const at = this.at();
    if (!at || this.isBusy()) return;
    this.putDown();
    this.stopWaiting();
    this.asked.set({ who: at.who, nth: at.nth });
    this.askedTimer = setTimeout(() => this.giveUp(), HEARD_MS);
    callHandOrder({ run: at.run.identifier, who: at.who, nth: at.nth, ...order }, seatToAsk(at.run));
  }

  /** Says that nothing came of what was asked for, unless something has. */
  private giveUp(): void {
    this.askedTimer = null;
    const at = this.at();
    const asked = this.asked();
    this.asked.set(null);
    if (at && asked?.who === at.who && asked.nth === at.nth) {
      this.snackbar.show(this.t('feature.dungeonRun.hand.unheard'));
    }
  }

  private stopWaiting(): void {
    if (this.askedTimer !== null) clearTimeout(this.askedTimer);
    this.askedTimer = null;
  }

  /** Those something that helps several at once is first meant for: whoever it does the most for, as many as it takes. */
  private likeliest({ key, asks, most }: HandUse): string[] {
    const turn = this.turn();
    if (!turn || asks !== 'ally' || most < 2) return [];
    return prospectsOf(turn.battle, turn.current.fighter, key, turn.reach)
      .filter(({ feet }) => feet === 0)
      .sort((a, b) => b.amount - a.amount)
      .slice(0, most)
      .map(({ who }) => who);
  }

  private read({ run, who, nth }: HandAt): HandTurn | null {
    const board = this.boards.read(run);
    const current = board?.cast.find(({ mark }) => mark === who);
    if (!board || !current) return null;
    for (const { piece } of board.cast) this.objectChange.versionOf(piece.identifier)();
    const { fighter } = current;
    const isHero = current.band === null;
    const isTold = (one: Fighter): boolean =>
      one.side === fighter.side || !isHero || this.boards.isKnown(board, one.id);
    const { fighters, about = [] } = board.battle;
    const toStrike = isHero ? about.map((one) => ({ ...one, reacted: true })) : [];
    const battle: Battle = {
      ...board.battle,
      fighters: [...fighters, ...toStrike].filter(isTold),
      about: isHero ? [] : about,
    };
    const whole = handReach(battle, fighter);
    const reach = { ...whole, cells: whole.cells.filter((cell) => this.vision.isCellShown(board.grid, cell)) };
    return {
      board,
      battle,
      current,
      nth,
      uses: handUsesOf(battle, fighter),
      reach,
      feet: feetLeft(battle, fighter),
      mayStand: mayStand(battle, fighter),
    };
  }
}
