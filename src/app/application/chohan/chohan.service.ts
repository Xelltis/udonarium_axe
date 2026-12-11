import { inject, Injectable } from '@angular/core';
import { ChohanPurseService } from '@axe/application/chohan/chohan-purse.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { getMyPeerId } from '@axe/core/network/peer-context-source';
import { ObjectStore } from '@axe/core/sync/object-store';
import { generateUuid } from '@axe/core/util/uuid';
import { writeElementField } from '@axe/domain/character/alias-mate-follow';
import { GRAVEYARD_LOCATION } from '@axe/domain/character/character-control';
import { GameCharacter } from '@axe/domain/character/game-character';
import { SAID_HIDDEN_NAME, shownNameOf } from '@axe/domain/character/hidden-name';
import {
  type ChohanBet,
  type ChohanStake,
  isBetClosed,
  isBetOn,
  readBet,
  writeBet,
} from '@axe/domain/chohan/chohan-bet';
import {
  type ChohanDice,
  type ChohanSide,
  clampStake,
  diceFromBytes,
  payoutOf,
  stakeAfter,
} from '@axe/domain/chohan/chohan-rules';
import { type StakeableItem, stakeableItemOf, stakeableItemsOf } from '@axe/domain/chohan/chohan-stake';
import { CHOHAN_TABLE_IDENTIFIER, type ChohanPhase, ChohanTable } from '@axe/domain/chohan/chohan-table';
import { DataElement } from '@axe/domain/data/data-element';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { canRoleEdit } from '@axe/domain/peer/peer-role';

/**
 * Why something was not done at the chō-han table: the seat only watches, the room has no table yet,
 * a round is open already or none is, the seat may not call this round, there is nothing to stake,
 * the room keeps numbers on sheets from being staked, the character is not the seat's to stake, or
 * the item is gone or holds no number.
 */
export type ChohanRefusal =
  'guest' | 'missing' | 'open' | 'closed' | 'notCaller' | 'noAmount' | 'itemStakesOff' | 'notYours' | 'noItem';

/** A bet on the round open, and the seat that put it down. */
export interface ChohanSeatBet {
  readonly peerId: string;
  /** The seat's name. */
  readonly seat: string;
  /** Whether it is this reader's own. */
  readonly mine: boolean;
  readonly bet: ChohanBet;
}

/** A character whose sheet holds numbers that may be staked, and those numbers. */
export interface ChohanStakeChoice {
  readonly character: GameCharacter;
  readonly items: readonly StakeableItem[];
}

/** A character's number a bet is staked out of, as it stands now. */
export interface ResolvedStake {
  readonly character: GameCharacter;
  readonly item: StakeableItem;
}

/** What settling this seat's bet came to: what it went from and to, or nothing, its stake gone. */
export type ChohanSettlement =
  | { readonly kind: 'settled'; readonly from: number; readonly to: number; readonly payout: number }
  | { readonly kind: 'voided' };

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
 * character the seat may stake. A seat that only watches does none of it.
 *
 * Every read follows what it reads, so a computed or a template asking it follows the table, the
 * seats and the room's config.
 */
@Injectable({ providedIn: 'root' })
export class ChohanService {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly permission = inject(RolePermissionService);
  private readonly purse = inject(ChohanPurseService);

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
    return this.permission.canEditTabletop();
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

  /** The points this browser holds. */
  points(): number {
    return this.purse.points();
  }

  /** Whether the room lets numbers on sheets be staked, and this reader may play. */
  mayStakeItems(): boolean {
    this.objectChange.versionOf('Config')();
    const config = this.objectStore.get<Config>('Config');
    return this.mayPlay() && (config?.chohanItemStakes ?? true);
  }

  /**
   * The characters whose numbers this reader may stake, each with those numbers, in the order the
   * room holds them: their own, and every one for the game master, none in the graveyard.
   */
  stakeChoices(): ChohanStakeChoice[] {
    if (!this.mayStakeItems()) return [];
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    const choices: ChohanStakeChoice[] = [];
    for (const character of this.objectStore.getObjects<GameCharacter>(GameCharacter)) {
      this.objectChange.versionOf(character.identifier)();
      if (!this.mayStakeOutOf(character)) continue;
      const items = stakeableItemsOf(character.detailDataElement);
      if (items.length > 0) choices.push({ character, items });
    }
    return choices;
  }

  /**
   * A character's number a stake names, as it stands now, or null where the piece or the item is gone,
   * no longer holds a number, or is not this reader's to stake.
   */
  resolveStake(stake: ChohanStake): ResolvedStake | null {
    if (stake.kind !== 'item') return null;
    const character = this.objectStore.get<GameCharacter>(stake.character);
    if (!(character instanceof GameCharacter)) return null;
    this.objectChange.versionOf(character.identifier)();
    if (!this.mayStakeOutOf(character)) return null;
    const element = this.objectStore.get<DataElement>(stake.item);
    const sheet = character.detailDataElement;
    if (!(element instanceof DataElement) || !sheet?.contains(element)) return null;
    const item = stakeableItemOf(element);
    return item ? { character, item } : null;
  }

  /**
   * What a stake of a character's number is named by on this screen: the character, by a hidden name
   * where this reader may not see its own, and the item; null for points or where either is gone.
   */
  stakeNames(stake: ChohanStake): { readonly character: string; readonly item: string } | null {
    if (stake.kind !== 'item') return null;
    const character = this.objectStore.get<GameCharacter>(stake.character);
    const element = this.objectStore.get<DataElement>(stake.item);
    if (!(character instanceof GameCharacter) || !(element instanceof DataElement)) return null;
    this.objectChange.versionOf(character.identifier)();
    const sees = this.permission.canSeeHidden() || character.isOwnedBy(PeerCursor.myUserId);
    return { character: shownNameOf(character, sees, SAID_HIDDEN_NAME), item: element.name };
  }

  /**
   * Puts this reader's bet down on the round open, or changes it: how much is held to what the stake
   * holds. Why it was not, or null where it was.
   */
  bet(side: ChohanSide, amount: number, stake: ChohanStake): ChohanRefusal | null {
    const table = this.table();
    if (!this.mayPlay()) return 'guest';
    if (!table) return 'missing';
    if (table.currentPhase !== 'open') return 'closed';
    const cursor = PeerCursor.myCursor;
    if (!cursor) return 'guest';
    let held: number;
    if (stake.kind === 'item') {
      if (!this.mayStakeItems()) return 'itemStakesOff';
      const character = this.objectStore.get<GameCharacter>(stake.character);
      if (character instanceof GameCharacter && !this.mayStakeOutOf(character)) return 'notYours';
      const resolved = this.resolveStake(stake);
      if (!resolved) return 'noItem';
      held = resolved.item.value;
    } else {
      held = this.purse.points();
    }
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
   * Settles this reader's bet once the throw it was on is shown, on this screen alone and once only:
   * the points this browser holds, or the character's number staked, which never goes below nothing
   * nor past its maximum. A bet whose stake is gone, or is no longer this reader's to stake, comes to
   * nothing. What it came to, or null where there was nothing to settle.
   */
  settleMine(): ChohanSettlement | null {
    const table = this.objectStore.get<ChohanTable>(CHOHAN_TABLE_IDENTIFIER);
    const dice = table?.shownDice;
    const cursor = PeerCursor.myCursor;
    if (!table || !dice || !cursor) return null;
    const bet = readBet(cursor.chohanBet);
    if (!isBetOn(bet, table.round) || isBetClosed(bet)) return null;
    const key = `${table.round}/${cursor.identifier}`;
    if (this.purse.hasSettled(key)) return null;
    const payout = payoutOf(bet.side, bet.amount, dice);

    if (bet.stake.kind === 'points') {
      const moved = this.purse.settle(key, payout);
      if (!moved) return null;
      cursor.chohanBet = writeBet({ ...bet, settled: moved });
      return { kind: 'settled', ...moved, payout };
    }

    const resolved = this.isItemStakeAllowed() ? this.resolveStake(bet.stake) : null;
    this.purse.remember(key);
    if (!resolved) {
      cursor.chohanBet = writeBet({ ...bet, voided: true });
      return { kind: 'voided' };
    }
    const { element, value, upperBound } = resolved.item;
    const to = stakeAfter(value, payout, upperBound);
    writeElementField(element, element.isNumberResource ? 'currentValue' : 'value', to);
    cursor.chohanBet = writeBet({ ...bet, settled: { from: value, to } });
    return { kind: 'settled', from: value, to, payout };
  }

  /** Whether the room lets numbers on sheets be staked, read without following anything. */
  private isItemStakeAllowed(): boolean {
    return this.objectStore.get<Config>('Config')?.chohanItemStakes ?? true;
  }

  /** Whether this reader may stake a character's numbers: their own, any for the game master. */
  private mayStakeOutOf(character: GameCharacter): boolean {
    if (character.location.name === GRAVEYARD_LOCATION) return false;
    return this.permission.isGameMaster() || character.isOwnedBy(PeerCursor.myUserId);
  }

  private myPeerId(): string {
    const fromCursor = PeerCursor.myCursor?.peerId ?? '';
    return fromCursor.length > 0 ? fromCursor : (getMyPeerId() ?? '');
  }
}
