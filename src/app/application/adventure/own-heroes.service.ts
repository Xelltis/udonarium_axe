import { computed, inject, Injectable } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import { type OwnSheet, readOwnSheet } from '@axe/domain/adventure/own-hero';
import { readRulesKey } from '@axe/domain/adventure/rules-key';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';

/** A character somebody may bring of their own, and what an adventure would play it by. */
export interface OwnStanding {
  readonly piece: GameCharacter;
  readonly sheet: OwnSheet;
  /** The hit points it has now, of the most it has. */
  readonly hp: number;
  /** Whether it can go at all, which takes hit points to lose. */
  readonly isReady: boolean;
}

/** Whether a piece is on an adventure as a character of somebody's own. */
export function isOwnHero(piece: GameCharacter): boolean {
  const key = readRulesKey(piece.rulesKey);
  return key !== null && 'own' in key;
}

/** The characters of the room this seat may take down a dungeon, and what their sheets make of them. */
@Injectable({ providedIn: 'root' })
export class OwnHeroesService {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly permission = inject(RolePermissionService);
  private readonly vision = inject(VisionService);
  private readonly store = inject(ObjectStore);

  /** Those this seat may bring: first the ones that are its own, then by their names. */
  readonly all = computed((): readonly GameCharacter[] => {
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    const me = PeerCursor.myCursor?.userId ?? '';
    const isMine = ({ owner }: GameCharacter): boolean => me !== '' && owner === me;
    return this.store
      .getObjects<GameCharacter>(GameCharacter)
      .filter((piece) => this.mayBring(piece))
      .sort(
        (a, b) => Number(isMine(b)) - Number(isMine(a)) || a.name.localeCompare(b.name, undefined, { numeric: true })
      );
  });

  /** A character by its identifier, where this seat may bring it. */
  find(identifier: string): GameCharacter | null {
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    const piece = this.store.get(identifier);
    return piece instanceof GameCharacter && this.mayBring(piece) ? piece : null;
  }

  /**
   * What an adventure plays a character by as its sheet stands, read again as that changes. One that is
   * on an adventure already is read as it was settled to be; any other has what it goes by guessed at.
   */
  standing(piece: GameCharacter): OwnStanding {
    this.objectChange.versionOf(piece.identifier)();
    const sheet = readOwnSheet(piece, !isOwnHero(piece));
    const picked = sheet.picks.get('hp');
    const left = picked && 'item' in picked ? Math.max(0, Number(picked.item.currentValue) || 0) : 0;
    return { piece, sheet, hp: left, isReady: sheet.numbers.hp > 0 };
  }

  /** Changes what an adventure plays a character by, which is no step of the table's to take back. */
  change(piece: GameCharacter, write: () => void): void {
    if (this.permission.canHandle(piece)) GameObject.unwatched(() => GameObject.batch(write));
  }

  private mayBring(piece: GameCharacter): boolean {
    this.objectChange.versionOf(piece.identifier)();
    if (piece.isWrittenAsPart || piece.location.name === 'graveyard' || !this.permission.canHandle(piece)) return false;
    if (piece.hideInventory && !this.permission.canSeeHidden()) return false;
    const holder = PeerCursor.findByPeerId(piece.location.name);
    return (!holder || holder === PeerCursor.myCursor) && this.vision.mayBeNamed(piece);
  }
}
