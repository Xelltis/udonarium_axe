import { inject, Injectable } from '@angular/core';
import { MinigamePurseService } from '@axe/application/minigame/minigame-purse.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { writeElementField } from '@axe/domain/character/alias-mate-follow';
import { GRAVEYARD_LOCATION } from '@axe/domain/character/character-control';
import { GameCharacter } from '@axe/domain/character/game-character';
import { SAID_HIDDEN_NAME, shownNameOf } from '@axe/domain/character/hidden-name';
import { DataElement } from '@axe/domain/data/data-element';
import {
  type MinigameStake,
  type StakeableItem,
  stakeableItemOf,
  stakeableItemsOf,
  stakeAfter,
} from '@axe/domain/minigame/minigame-stake';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';

/**
 * Why a stake may not be bet: the room keeps numbers on sheets from being staked, the character is not
 * the seat's to stake, or the item is gone or holds no number.
 */
export type MinigameStakeRefusal = 'itemStakesOff' | 'notYours' | 'noItem';

/** A character whose sheet holds numbers that may be staked, and those numbers. */
export interface MinigameStakeChoice {
  readonly character: GameCharacter;
  readonly items: readonly StakeableItem[];
}

/** A character's number a bet is staked out of, as it stands now. */
export interface ResolvedStake {
  readonly character: GameCharacter;
  readonly item: StakeableItem;
}

/** What settling a bet came to: what its stake went from and to, or nothing, its stake gone. */
export type MinigameSettlement =
  | { readonly kind: 'settled'; readonly from: number; readonly to: number; readonly payout: number }
  | { readonly kind: 'voided' };

/**
 * What a seat at the room's games of chance may play with, every game alike: whether it may play at
 * all, the points this browser keeps, and the numbers on characters' sheets it may stake, which the
 * game master may keep the room from staking. A seat stakes the numbers of the characters it owns, and
 * the game master those of every character, none in the graveyard.
 *
 * Every read follows what it reads, so a computed or a template asking it follows the characters,
 * their sheets and the room's config.
 */
@Injectable({ providedIn: 'root' })
export class MinigameStakeService {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly permission = inject(RolePermissionService);
  private readonly purse = inject(MinigamePurseService);

  /** Whether this reader may play, which every role but a guest's may. */
  mayPlay(): boolean {
    return this.permission.canEditTabletop();
  }

  /** The points this browser holds. */
  points(): number {
    return this.purse.points();
  }

  /** Whether the room lets numbers on sheets be staked, and this reader may play. */
  mayStakeItems(): boolean {
    this.objectChange.versionOf('Config')();
    const config = this.objectStore.get<Config>('Config');
    return this.mayPlay() && (config?.minigameItemStakes ?? true);
  }

  /**
   * The characters whose numbers this reader may stake, each with those numbers, in the order the
   * room holds them: their own, and every one for the game master, none in the graveyard.
   */
  stakeChoices(): MinigameStakeChoice[] {
    if (!this.mayStakeItems()) return [];
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    const choices: MinigameStakeChoice[] = [];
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
  resolveStake(stake: MinigameStake): ResolvedStake | null {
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
  stakeNames(stake: MinigameStake): { readonly character: string; readonly item: string } | null {
    if (stake.kind !== 'item') return null;
    const character = this.objectStore.get<GameCharacter>(stake.character);
    const element = this.objectStore.get<DataElement>(stake.item);
    if (!(character instanceof GameCharacter) || !(element instanceof DataElement)) return null;
    this.objectChange.versionOf(character.identifier)();
    const sees = this.permission.canSeeHidden() || character.isOwnedBy(PeerCursor.myUserId);
    return { character: shownNameOf(character, sees, SAID_HIDDEN_NAME), item: element.name };
  }

  /**
   * How much a stake holds to be bet out of: the points this browser holds, or what the character's
   * number holds now. Why it may not be bet where it may not.
   */
  heldIn(stake: MinigameStake): number | MinigameStakeRefusal {
    if (stake.kind === 'points') return this.purse.points();
    if (!this.mayStakeItems()) return 'itemStakesOff';
    const character = this.objectStore.get<GameCharacter>(stake.character);
    if (character instanceof GameCharacter && !this.mayStakeOutOf(character)) return 'notYours';
    return this.resolveStake(stake)?.item.value ?? 'noItem';
  }

  /**
   * Settles a bet this reader won or lost, on this screen alone and once only under the key its game
   * settles it by: the points this browser holds, or the character's number staked, which never goes
   * below nothing nor past its maximum. A stake that is gone, or no longer this reader's to stake,
   * comes to nothing. What it came to, or null where the key was settled here already.
   */
  settle(key: string, stake: MinigameStake, payout: number): MinigameSettlement | null {
    if (this.purse.hasSettled(key)) return null;
    if (stake.kind === 'points') {
      const moved = this.purse.settle(key, payout);
      return moved ? { kind: 'settled', ...moved, payout } : null;
    }
    const resolved = this.isItemStakeAllowed() ? this.resolveStake(stake) : null;
    this.purse.remember(key);
    if (!resolved) return { kind: 'voided' };
    const { element, value, upperBound } = resolved.item;
    const to = stakeAfter(value, payout, upperBound);
    writeElementField(element, element.isNumberResource ? 'currentValue' : 'value', to);
    return { kind: 'settled', from: value, to, payout };
  }

  /** Whether the room lets numbers on sheets be staked, read without following anything. */
  private isItemStakeAllowed(): boolean {
    return this.objectStore.get<Config>('Config')?.minigameItemStakes ?? true;
  }

  /** Whether this reader may stake a character's numbers: their own, any for the game master. */
  private mayStakeOutOf(character: GameCharacter): boolean {
    if (character.location.name === GRAVEYARD_LOCATION) return false;
    return this.permission.isGameMaster() || character.isOwnedBy(PeerCursor.myUserId);
  }
}
