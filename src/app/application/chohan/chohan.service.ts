import { inject, Injectable } from '@angular/core';
import {
  type MinigameSettlement,
  type MinigameStakeRefusal,
  MinigameStakeService,
} from '@axe/application/minigame/minigame-stake.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { getMyPeerId } from '@axe/core/network/peer-context-source';
import { ObjectStore } from '@axe/core/sync/object-store';
import { generateUuid } from '@axe/core/util/uuid';
import { type ChohanBet, isBetClosed, isBetOn, readBet, writeBet } from '@axe/domain/chohan/chohan-bet';
import { type ChohanDice, type ChohanSide, diceFromBytes, payoutOf } from '@axe/domain/chohan/chohan-rules';
import { CHOHAN_TABLE_IDENTIFIER, type ChohanPhase, ChohanTable } from '@axe/domain/chohan/chohan-table';
import { clampStake, type MinigameStake } from '@axe/domain/minigame/minigame-stake';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { canRoleEdit } from '@axe/domain/peer/peer-role';

/**
 * Why something was not done at the chō-han table: the seat only watches, the room has no table yet,
 * a round is open already or none is, the seat may not call this round, there is nothing to stake,
 * or the stake may not be bet (see `MinigameStakeRefusal`).
 */
export type ChohanRefusal = 'guest' | 'missing' | 'open' | 'closed' | 'notCaller' | 'noAmount' | MinigameStakeRefusal;

/** A bet on the round open, and the seat that put it down. */
export interface ChohanSeatBet {
  readonly peerId: string;
  /** The seat's name. */
  readonly seat: string;
  /** Whether it is this reader's own. */
  readonly mine: boolean;
  readonly bet: ChohanBet;
}

/** Random bytes from the browser's source fit for a game of chance. */
function cryptoBytes(count: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(count));
}

/**
 * The room's chō-han table, which its panel and the handler that settles bets go through.
 *
 * Whoever puts the cup down deals the round; bets are taken until the dealer calls it, or anyone may
 * where the dealer has left; calling it throws the dice on the screen that calls, so that no screen
 * holds the throw before. Each seat writes only its own bet, on its own cursor, and settles it on its
 * own screen once the throw is shown: the points this browser keeps, or a number on the sheet of a
 * character the seat may stake, as every game of the room's stakes (see `MinigameStakeService`). A
 * seat that only watches does none of it.
 *
 * Every read follows what it reads, so a computed or a template asking it follows the table and the
 * seats.
 */
@Injectable({ providedIn: 'root' })
export class ChohanService {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly stakes = inject(MinigameStakeService);

  /** The room's table, or null before the room has made it. */
  table(): ChohanTable | null {
    this.objectChange.versionOf(CHOHAN_TABLE_IDENTIFIER)();
    return this.objectStore.get<ChohanTable>(CHOHAN_TABLE_IDENTIFIER);
  }

  /** Where the round stands. */
  phase(): ChohanPhase {
    return this.table()?.currentPhase ?? 'idle';
  }

  /** Whether a round is open and taking bets. */
  isOpen(): boolean {
    return this.phase() === 'open';
  }

  /** Whether a round is open that this reader may bet on and has not, which the menu marks. */
  awaitsBet(): boolean {
    return this.isOpen() && this.mayPlay() && this.myBet() === null;
  }

  /** Whether this reader may play, which every role but a guest's may. */
  mayPlay(): boolean {
    return this.stakes.mayPlay();
  }

  /** The seat dealing the round, or null where it has left. */
  dealer(): PeerCursor | null {
    const table = this.table();
    if (!table || table.dealer.length < 1) return null;
    this.objectChange.collectionOf(PeerCursor.aliasName)();
    const cursor = PeerCursor.findByPeerId(table.dealer);
    if (cursor) this.objectChange.versionOf(cursor.identifier)();
    return cursor;
  }

  /** Whether this reader may put the cup down for a new round: none may while one is open. */
  mayShake(): boolean {
    return this.mayPlay() && this.table() !== null && !this.isOpen();
  }

  /** Puts the cup down for a new round with this reader dealing. Why it was not, or null where it was. */
  shake(): ChohanRefusal | null {
    const table = this.table();
    if (!this.mayPlay()) return 'guest';
    if (!table) return 'missing';
    if (table.currentPhase === 'open') return 'open';
    table.open(generateUuid(), this.myPeerId(), Date.now());
    return null;
  }

  /**
   * Whether this reader may call the round or sweep it: the dealer may, and anyone who may play where
   * the dealer has left or only watches now.
   */
  mayCall(): boolean {
    if (!this.mayPlay() || !this.isOpen()) return false;
    const dealer = this.dealer();
    return !dealer || dealer.isMine || !canRoleEdit(dealer.role);
  }

  /**
   * Lifts the cup: throws the dice here, from the browser's source fit for a game of chance, and shows
   * them to every screen. Why it was not, or null where it was.
   */
  call(randomBytes: (count: number) => Uint8Array = cryptoBytes): ChohanRefusal | null {
    const table = this.table();
    if (!this.mayPlay()) return 'guest';
    if (!table) return 'missing';
    if (table.currentPhase !== 'open') return 'closed';
    if (!this.mayCall()) return 'notCaller';
    let dice: ChohanDice | null = null;
    while (!dice) dice = diceFromBytes(randomBytes(8));
    table.show(dice, Date.now());
    return null;
  }

  /** Calls the round off with no throw, every bet on it coming to nothing. Why it was not, or null. */
  sweep(): ChohanRefusal | null {
    const table = this.table();
    if (!this.mayPlay()) return 'guest';
    if (!table) return 'missing';
    if (table.currentPhase !== 'open') return 'closed';
    if (!this.mayCall()) return 'notCaller';
    table.sweep(Date.now());
    return null;
  }

  /** This reader's bet on the round open or last shown, or null where they have none on it. */
  myBet(): ChohanBet | null {
    const round = this.table()?.round ?? '';
    this.objectChange.trackMyCursor();
    const bet = readBet(PeerCursor.myCursor?.chohanBet);
    return isBetOn(bet, round) ? bet : null;
  }

  /** The bets on the round open or last shown, seat by seat. */
  bets(): ChohanSeatBet[] {
    const round = this.table()?.round ?? '';
    if (round.length < 1) return [];
    this.objectChange.collectionOf(PeerCursor.aliasName)();
    const found: ChohanSeatBet[] = [];
    for (const cursor of this.objectStore.getObjects<PeerCursor>(PeerCursor)) {
      this.objectChange.versionOf(cursor.identifier)();
      const bet = readBet(cursor.chohanBet);
      if (isBetOn(bet, round))
        found.push({ peerId: cursor.peerId, seat: cursor.name, mine: cursor.isMine === true, bet });
    }
    return found;
  }

  /**
   * Puts this reader's bet down on the round open, or changes it: how much is held to what the stake
   * holds. Why it was not, or null where it was.
   */
  bet(side: ChohanSide, amount: number, stake: MinigameStake): ChohanRefusal | null {
    const table = this.table();
    if (!this.mayPlay()) return 'guest';
    if (!table) return 'missing';
    if (table.currentPhase !== 'open') return 'closed';
    const cursor = PeerCursor.myCursor;
    if (!cursor) return 'guest';
    const held = this.stakes.heldIn(stake);
    if (typeof held !== 'number') return held;
    const staked = clampStake(amount, held);
    if (staked < 1) return 'noAmount';
    cursor.chohanBet = writeBet({ round: table.round, side, amount: staked, stake });
    return null;
  }

  /** Takes this reader's bet back off the round open. Why it was not, or null where it was. */
  withdraw(): ChohanRefusal | null {
    const table = this.table();
    if (!this.mayPlay()) return 'guest';
    if (!table) return 'missing';
    if (table.currentPhase !== 'open') return 'closed';
    const cursor = PeerCursor.myCursor;
    if (cursor) cursor.chohanBet = '';
    return null;
  }

  /**
   * Settles this reader's bet once the throw it was on is shown, on this screen alone and once only (see
   * `MinigameStakeService.settle`), and writes on the seat's cursor what it came to. What it came to, or
   * null where there was nothing to settle.
   */
  settleMine(): MinigameSettlement | null {
    const table = this.objectStore.get<ChohanTable>(CHOHAN_TABLE_IDENTIFIER);
    const dice = table?.shownDice;
    const cursor = PeerCursor.myCursor;
    if (!table || !dice || !cursor) return null;
    const bet = readBet(cursor.chohanBet);
    if (!isBetOn(bet, table.round) || isBetClosed(bet)) return null;
    const settlement = this.stakes.settle(
      `${table.round}/${cursor.identifier}`,
      bet.stake,
      payoutOf(bet.side, bet.amount, dice)
    );
    if (!settlement) return null;
    cursor.chohanBet = writeBet(
      settlement.kind === 'voided'
        ? { ...bet, voided: true }
        : { ...bet, settled: { from: settlement.from, to: settlement.to } }
    );
    return settlement;
  }

  private myPeerId(): string {
    const fromCursor = PeerCursor.myCursor?.peerId ?? '';
    return fromCursor.length > 0 ? fromCursor : (getMyPeerId() ?? '');
  }
}
