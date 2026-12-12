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
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import type { MinigameStake } from '@axe/domain/minigame/minigame-stake';
import type { MinigamePhase } from '@axe/domain/minigame/minigame-table';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import {
  chipsOf,
  payoutOf,
  readBet,
  type SicboBet,
  type SicboChip,
  stakedOf,
  writeBet,
} from '@axe/domain/sicbo/sicbo-bet';
import type { SicboDice } from '@axe/domain/sicbo/sicbo-rules';
import { SICBO_DIE_COUNT, SICBO_TABLE_IDENTIFIER, type SicboTable } from '@axe/domain/sicbo/sicbo-table';

/**
 * Why something was not done at the sic bo table: why the round was not moved on (see
 * `MinigameRoundRefusal`), no chip on the layout, more points on it than the stake holds, or the stake
 * may not be bet (see `MinigameStakeRefusal`).
 */
export type SicboRefusal = MinigameRoundRefusal | 'noAmount' | 'overHeld' | MinigameStakeRefusal;

/** A bet on the round open, and the seat that put it down. */
export type SicboSeatBet = MinigameSeatBet<SicboBet>;

/**
 * The room's sic bo table, which its panel and the handler that settles bets go through.
 *
 * A round goes as at every game of the room's (see `MinigameRound`): three dice are thrown on the
 * screen that calls it. A seat lays its chips out on any of the spots, all staked out of the one stake
 * and no more than it holds, and puts the lot down at once; it settles the lot on its own screen once
 * the throw is shown, by what every spot comes to on it.
 *
 * Every read follows what it reads, so a computed or a template asking it follows the table and the
 * seats.
 */
@Injectable({ providedIn: 'root' })
export class SicboService {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly stakes = inject(MinigameStakeService);
  private readonly round = new MinigameRound<SicboDice, SicboBet>(
    SICBO_TABLE_IDENTIFIER,
    SICBO_DIE_COUNT,
    (cursor) => readBet(cursor.sicboBets),
    (cursor, bet) => (cursor.sicboBets = bet ? writeBet(bet) : '')
  );

  /** The room's table, or null before the room has made it. */
  table(): SicboTable | null {
    return this.round.table() as SicboTable | null;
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
  shake(): SicboRefusal | null {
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
   * Lifts the cup: throws the three dice here, from the browser's source fit for a game of chance, and
   * shows them to every screen. Why it was not, or null where it was.
   */
  call(randomBytes: (count: number) => Uint8Array = cryptoBytes): SicboRefusal | null {
    return this.round.call(randomBytes);
  }

  /** Calls the round off with no throw, every bet on it coming to nothing. Why it was not, or null. */
  sweep(): SicboRefusal | null {
    return this.round.sweep();
  }

  /** This reader's bet on the round open or last shown, or null where they have none on it. */
  myBet(): SicboBet | null {
    return this.round.myBet();
  }

  /**
   * The chips of the bet this reader last put down on a round before the one open or last shown, for
   * laying the same out again; none where they have put none down since that one.
   */
  previousChips(): readonly SicboChip[] {
    const round = this.table()?.round ?? '';
    this.objectChange.trackMyCursor();
    const bet = readBet(PeerCursor.myCursor?.sicboBets);
    return bet && bet.round !== round ? bet.chips : [];
  }

  /** The bets on the round open or last shown, seat by seat. */
  bets(): SicboSeatBet[] {
    return this.round.bets();
  }

  /**
   * Puts this reader's chips down on the round open all at once, in place of any they had down: every
   * spot's points added up, and the lot no more than the stake holds. Why it was not, or null where it
   * was.
   */
  bet(chips: readonly SicboChip[], stake: MinigameStake): SicboRefusal | null {
    const open = this.round.openForBets();
    if (typeof open === 'string') return open;
    const held = this.stakes.heldIn(stake);
    if (typeof held !== 'number') return held;
    const laid = chipsOf(chips.map((chip) => [chip.spot, chip.amount] as const));
    const staked = stakedOf(laid);
    if (staked < 1) return 'noAmount';
    if (staked > held) return 'overHeld';
    open.cursor.sicboBets = writeBet({ round: open.table.round, chips: laid, stake });
    return null;
  }

  /** Takes this reader's bet back off the round open. Why it was not, or null where it was. */
  withdraw(): SicboRefusal | null {
    return this.round.withdraw();
  }

  /**
   * Settles this reader's bet once the throw it was on is shown, on this screen alone and once only (see
   * `MinigameStakeService.settle`), by what every spot comes to on it, and writes on the seat's cursor
   * what it came to. What it came to, or null where there was nothing to settle.
   */
  settleMine(): MinigameSettlement | null {
    return this.round.settleMine((bet, dice) => payoutOf(bet.chips, dice));
  }
}
