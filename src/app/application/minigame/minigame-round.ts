import { inject } from '@angular/core';
import { type MinigameSettlement, MinigameStakeService } from '@axe/application/minigame/minigame-stake.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { getMyPeerId } from '@axe/core/network/peer-context-source';
import { ObjectStore } from '@axe/core/sync/object-store';
import { generateUuid } from '@axe/core/util/uuid';
import { isBetClosed, isBetOn, type MinigameBet } from '@axe/domain/minigame/minigame-bet';
import { throwFaces } from '@axe/domain/minigame/minigame-dice';
import type { MinigamePhase, MinigameTable } from '@axe/domain/minigame/minigame-table';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { canRoleEdit } from '@axe/domain/peer/peer-role';

/**
 * Why a round was not moved on at one of the room's games of chance: the seat only watches, the room
 * has no table yet, a round is open already or none is, or the seat may not call this round.
 */
export type MinigameRoundRefusal = 'guest' | 'missing' | 'open' | 'closed' | 'notCaller';

/** A bet on the round open, and the seat that put it down. */
export interface MinigameSeatBet<Bet extends MinigameBet> {
  readonly peerId: string;
  /** The seat's name. */
  readonly seat: string;
  /** Whether it is this reader's own. */
  readonly mine: boolean;
  readonly bet: Bet;
}

/** Random bytes from the browser's source fit for a game of chance. */
export function cryptoBytes(count: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(count));
}

/**
 * How a round goes at any of the room's games of chance, which each game's service holds one of for
 * its own table and its own bets: made where something may be injected.
 *
 * Whoever puts the cup down deals the round; bets are taken until the dealer calls it, or anyone may
 * where the dealer has left or only watches; calling it throws the dice on the screen that calls, so
 * that no screen holds the throw before. Each seat writes only its own bet, on its own cursor, and
 * settles it on its own screen once the throw is shown (see `MinigameStakeService.settle`). A seat that
 * only watches does none of it.
 *
 * Every read follows what it reads, so a computed or a template asking it follows the table and the
 * seats.
 */
export class MinigameRound<Dice extends readonly number[], Bet extends MinigameBet> {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly stakes = inject(MinigameStakeService);

  /**
   * @param identifier the identifier of the game's table in the room.
   * @param dieCount how many dice the game throws.
   * @param betOn reads a seat's bet at the game off its cursor, or null where it has none.
   * @param writeBetOn writes this seat's bet at the game on its cursor, or with null takes it off.
   */
  constructor(
    private readonly identifier: string,
    private readonly dieCount: Dice['length'],
    private readonly betOn: (cursor: PeerCursor) => Bet | null,
    private readonly writeBetOn: (cursor: PeerCursor, bet: Bet | null) => void
  ) {}

  /** The room's table, or null before the room has made it. */
  table(): MinigameTable<Dice> | null {
    this.objectChange.versionOf(this.identifier)();
    return this.objectStore.get<MinigameTable<Dice>>(this.identifier);
  }

  /** Where the round stands. */
  phase(): MinigamePhase {
    return this.table()?.currentPhase ?? 'idle';
  }

  /** Whether a round is open and taking bets. */
  isOpen(): boolean {
    return this.phase() === 'open';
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
  shake(): MinigameRoundRefusal | null {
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
  call(randomBytes: (count: number) => Uint8Array = cryptoBytes): MinigameRoundRefusal | null {
    const table = this.calledTable();
    if (typeof table === 'string') return table;
    table.show(throwFaces(this.dieCount, randomBytes) as unknown as Dice, Date.now());
    return null;
  }

  /** Calls the round off with no throw, every bet on it coming to nothing. Why it was not, or null. */
  sweep(): MinigameRoundRefusal | null {
    const table = this.calledTable();
    if (typeof table === 'string') return table;
    table.sweep(Date.now());
    return null;
  }

  /**
   * The table with a round open that this reader may bet on, and this reader's cursor to write the bet
   * on; why not where it may not.
   */
  openForBets(): { readonly table: MinigameTable<Dice>; readonly cursor: PeerCursor } | MinigameRoundRefusal {
    const table = this.table();
    if (!this.mayPlay()) return 'guest';
    if (!table) return 'missing';
    if (table.currentPhase !== 'open') return 'closed';
    const cursor = PeerCursor.myCursor;
    return cursor ? { table, cursor } : 'guest';
  }

  /** Takes this reader's bet back off the round open. Why it was not, or null where it was. */
  withdraw(): MinigameRoundRefusal | null {
    const open = this.openForBets();
    if (typeof open === 'string') return open;
    this.writeBetOn(open.cursor, null);
    return null;
  }

  /** This reader's bet on the round open or last shown, or null where they have none on it. */
  myBet(): Bet | null {
    const round = this.table()?.round ?? '';
    this.objectChange.trackMyCursor();
    const cursor = PeerCursor.myCursor;
    const bet = cursor ? this.betOn(cursor) : null;
    return isBetOn(bet, round) ? bet : null;
  }

  /** The bets on the round open or last shown, seat by seat. */
  bets(): MinigameSeatBet<Bet>[] {
    const round = this.table()?.round ?? '';
    if (round.length < 1) return [];
    this.objectChange.collectionOf(PeerCursor.aliasName)();
    const found: MinigameSeatBet<Bet>[] = [];
    for (const cursor of this.objectStore.getObjects<PeerCursor>(PeerCursor)) {
      this.objectChange.versionOf(cursor.identifier)();
      const bet = this.betOn(cursor);
      if (isBetOn(bet, round))
        found.push({ peerId: cursor.peerId, seat: cursor.name, mine: cursor.isMine === true, bet });
    }
    return found;
  }

  /**
   * Settles this reader's bet once the throw it was on is shown, on this screen alone and once only,
   * by what it comes to on that throw, and writes on the seat's cursor what it came to. What it came
   * to, or null where there was nothing to settle.
   */
  settleMine(payoutOf: (bet: Bet, dice: Dice) => number): MinigameSettlement | null {
    const table = this.objectStore.get<MinigameTable<Dice>>(this.identifier);
    const dice = table?.shownDice;
    const cursor = PeerCursor.myCursor;
    if (!table || !dice || !cursor) return null;
    const bet = this.betOn(cursor);
    if (!isBetOn(bet, table.round) || isBetClosed(bet)) return null;
    const settlement = this.stakes.settle(`${table.round}/${cursor.identifier}`, bet.stake, payoutOf(bet, dice));
    if (!settlement) return null;
    this.writeBetOn(
      cursor,
      settlement.kind === 'voided'
        ? { ...bet, voided: true }
        : { ...bet, settled: { from: settlement.from, to: settlement.to } }
    );
    return settlement;
  }

  /** The table with a round open that this reader may call or sweep, or why not. */
  private calledTable(): MinigameTable<Dice> | MinigameRoundRefusal {
    const table = this.table();
    if (!this.mayPlay()) return 'guest';
    if (!table) return 'missing';
    if (table.currentPhase !== 'open') return 'closed';
    if (!this.mayCall()) return 'notCaller';
    return table;
  }

  private myPeerId(): string {
    const fromCursor = PeerCursor.myCursor?.peerId ?? '';
    return fromCursor.length > 0 ? fromCursor : (getMyPeerId() ?? '');
  }
}
