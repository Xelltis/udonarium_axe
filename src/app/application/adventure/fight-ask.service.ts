import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { HAND_ANSWER } from '@axe/application/adventure/adventure-turn.service';
import type { RulesWords } from '@axe/application/adventure/rules-words';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { callHandOrder } from '@axe/core/event/domain-events';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { askGoingOn, type RunAsk } from '@axe/domain/adventure/run-asks';
import { seatToAsk } from '@axe/domain/adventure/run-seat';
import { answererOf } from '@axe/domain/adventure/turn-hand';
import type { GameCharacter } from '@axe/domain/character/game-character';

/** How long the seat that runs the adventure is given to hear an answer, before it may be given again. */
export const ANSWER_HEARD_MS = 2500;

/** Somebody asked what they do, in a fight or outside one, as this seat is shown it. */
export interface FightAsk {
  readonly ask: RunAsk;
  /** The piece of whoever is asked. */
  readonly piece: GameCharacter;
  /** Whether this seat may answer for them, and whether they are somebody else's, who is here to answer. */
  readonly mayAnswer: boolean;
  readonly isAnothers: boolean;
  readonly words: RulesWords;
  /** The board it is asked on, as it stood before what is being done. */
  readonly board: AdventureBoard;
  /** The piece of anybody on the board, by their mark. */
  readonly pieceOf: (mark: string) => GameCharacter | null;
}

/**
 * What somebody is being asked in the middle of something, in a fight or outside one: whether they roll again, whether
 * they use their reaction, which spell they throw in the way. The answer goes to the seat that runs the adventure,
 * which works out what was being done with it.
 */
@Injectable({ providedIn: 'root' })
export class FightAskService {
  private readonly adventure = inject(AdventureRunService);
  private readonly boards = inject(AdventureBoardService);
  private readonly objectChange = inject(ObjectChangeService);

  /** What has been answered and not heard yet: the ask it was given to, as it is written on the adventure. */
  private readonly sent = signal<string | null>(null);
  private sentTimer: ReturnType<typeof setTimeout> | null = null;

  /** Who is asked now, and what; null while nobody is, and while the fight is held. */
  readonly now = computed<FightAsk | null>(() => {
    const run = this.adventure.run();
    const ask = run && !run.isPaused ? askGoingOn(run) : null;
    const board = run && ask && this.boards.read(run);
    if (!ask || !board) return null;
    const pieceOf = (mark: string): GameCharacter | null => board.cast.find((one) => one.mark === mark)?.piece ?? null;
    const piece = pieceOf(ask.asked.who);
    if (!piece) return null;
    this.objectChange.versionOf(piece.identifier)();
    const one = board.cast.find(({ mark }) => mark === ask.asked.who);
    const by = one ? answererOf(board.cast, one).piece : piece;
    return {
      ask,
      piece,
      mayAnswer: this.adventure.mayPlay(by),
      isAnothers: this.adventure.isAnothers(by),
      words: board.words,
      board,
      pieceOf,
    };
  });

  /** Whether what is asked now has been answered here, and nothing has come of it yet. */
  readonly isSent = computed(() => {
    const asks = this.adventure.run()?.asks;
    return !!asks && this.sent() === asks;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stopWaiting());
  }

  /** Answers what is asked now with one of what may be done, by its name, or with `PASS`. */
  answer(pick: string): void {
    const run = this.adventure.run();
    const now = this.now();
    if (!run || !now?.mayAnswer || this.isSent()) return;
    this.hold(run);
    const { asked, nth } = now.ask;
    const order = { run: run.identifier, who: asked.who, nth, key: HAND_ANSWER, answer: { key: asked.key, pick } };
    callHandOrder(order, seatToAsk(run));
  }

  private hold({ asks }: DungeonRun): void {
    this.stopWaiting();
    this.sent.set(asks);
    this.sentTimer = setTimeout(() => {
      this.sentTimer = null;
      this.sent.set(null);
    }, ANSWER_HEARD_MS);
  }

  private stopWaiting(): void {
    if (this.sentTimer !== null) clearTimeout(this.sentTimer);
    this.sentTimer = null;
  }
}
