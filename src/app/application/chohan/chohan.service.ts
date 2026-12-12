import { inject, Injectable } from '@angular/core';
import {
  cryptoBytes,
  MinigameRound,
  type MinigameRoundRefusal,
  type MinigameSeatBet,
} from '@axe/application/minigame/minigame-round';
import {
  type MinigameSettlement,
  type MinigameStakeRefusal,
  MinigameStakeService,
} from '@axe/application/minigame/minigame-stake.service';
import { type ChohanBet, readBet, writeBet } from '@axe/domain/chohan/chohan-bet';
import { CHOHAN_DIE_COUNT, type ChohanDice, type ChohanSide, payoutOf } from '@axe/domain/chohan/chohan-rules';
import { CHOHAN_TABLE_IDENTIFIER, type ChohanTable } from '@axe/domain/chohan/chohan-table';
import { clampStake, type MinigameStake } from '@axe/domain/minigame/minigame-stake';
import type { MinigamePhase } from '@axe/domain/minigame/minigame-table';
import type { PeerCursor } from '@axe/domain/peer/peer-cursor';

/**
 * Why something was not done at the chō-han table: why the round was not moved on (see
 * `MinigameRoundRefusal`), nothing to stake, or the stake may not be bet (see `MinigameStakeRefusal`).
 */
export type ChohanRefusal = MinigameRoundRefusal | 'noAmount' | MinigameStakeRefusal;

/** A bet on the round open, and the seat that put it down. */
export type ChohanSeatBet = MinigameSeatBet<ChohanBet>;

/**
 * The room's chō-han table, which its panel and the handler that settles bets go through.
 *
 * A round goes as at every game of the room's (see `MinigameRound`): two dice are thrown on the screen
 * that calls it. A seat bets on one side an amount no more than its stake holds, and settles it on its
 * own screen once the throw is shown.
 *
 * Every read follows what it reads, so a computed or a template asking it follows the table and the
 * seats.
 */
@Injectable({ providedIn: 'root' })
export class ChohanService {
  private readonly stakes = inject(MinigameStakeService);
  private readonly round = new MinigameRound<ChohanDice, ChohanBet>(
    CHOHAN_TABLE_IDENTIFIER,
    CHOHAN_DIE_COUNT,
    (cursor) => readBet(cursor.chohanBet),
    (cursor, bet) => (cursor.chohanBet = bet ? writeBet(bet) : '')
  );

  /** The room's table, or null before the room has made it. */
  table(): ChohanTable | null {
    return this.round.table() as ChohanTable | null;
  }

  /** Where the round stands. */
  phase(): MinigamePhase {
    return this.round.phase();
  }

  /** Whether a round is open and taking bets. */
  isOpen(): boolean {
    return this.round.isOpen();
  }

  /** Whether this reader may play, which every role but a guest's may. */
  mayPlay(): boolean {
    return this.round.mayPlay();
  }

  /** The seat dealing the round, or null where it has left. */
  dealer(): PeerCursor | null {
    return this.round.dealer();
  }

  /** Whether this reader may put the cup down for a new round: none may while one is open. */
  mayShake(): boolean {
    return this.round.mayShake();
  }

  /** Puts the cup down for a new round with this reader dealing. Why it was not, or null where it was. */
  shake(): ChohanRefusal | null {
    return this.round.shake();
  }

  /**
   * Whether this reader may call the round or sweep it: the dealer may, and anyone who may play where
   * the dealer has left or only watches now.
   */
  mayCall(): boolean {
    return this.round.mayCall();
  }

  /**
   * Lifts the cup: throws the two dice here, from the browser's source fit for a game of chance, and
   * shows them to every screen. Why it was not, or null where it was.
   */
  call(randomBytes: (count: number) => Uint8Array = cryptoBytes): ChohanRefusal | null {
    return this.round.call(randomBytes);
  }

  /** Calls the round off with no throw, every bet on it coming to nothing. Why it was not, or null. */
  sweep(): ChohanRefusal | null {
    return this.round.sweep();
  }

  /** This reader's bet on the round open or last shown, or null where they have none on it. */
  myBet(): ChohanBet | null {
    return this.round.myBet();
  }

  /** The bets on the round open or last shown, seat by seat. */
  bets(): ChohanSeatBet[] {
    return this.round.bets();
  }

  /**
   * Puts this reader's bet down on the round open, or changes it: how much is held to what the stake
   * holds. Why it was not, or null where it was.
   */
  bet(side: ChohanSide, amount: number, stake: MinigameStake): ChohanRefusal | null {
    const open = this.round.openForBets();
    if (typeof open === 'string') return open;
    const held = this.stakes.heldIn(stake);
    if (typeof held !== 'number') return held;
    const staked = clampStake(amount, held);
    if (staked < 1) return 'noAmount';
    open.cursor.chohanBet = writeBet({ round: open.table.round, side, amount: staked, stake });
    return null;
  }

  /** Takes this reader's bet back off the round open. Why it was not, or null where it was. */
  withdraw(): ChohanRefusal | null {
    return this.round.withdraw();
  }

  /**
   * Settles this reader's bet once the throw it was on is shown, on this screen alone and once only (see
   * `MinigameStakeService.settle`), and writes on the seat's cursor what it came to. What it came to, or
   * null where there was nothing to settle.
   */
  settleMine(): MinigameSettlement | null {
    return this.round.settleMine((bet, dice) => payoutOf(bet.side, bet.amount, dice));
  }
}
