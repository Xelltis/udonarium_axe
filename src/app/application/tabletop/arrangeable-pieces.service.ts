import { inject, Injectable } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { PieceLinksService } from '@axe/application/tabletop/piece-links.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { piecesToShift } from '@axe/domain/tabletop/arrange/untangle-pieces';
import type { GameTable } from '@axe/domain/tabletop/game-table';
import { isLockedInPlace } from '@axe/domain/tabletop/lockable';
import { moveGridOf } from '@axe/domain/tabletop/move/move-grid';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { standsInPlay } from '@axe/domain/tabletop/table-surface';

/**
 * Which pieces this seat may line up or shift apart on the table in view, which is all its menu has to
 * know to offer either; `PieceArrangeService`, fetched once one is chosen, does it.
 *
 * Only the pieces this seat may move are moved: on the table's floor, not locked in place, and handled
 * by this seat.
 */
@Injectable({ providedIn: 'root' })
export class ArrangeablePiecesService {
  private readonly objectStore = inject(ObjectStore);
  private readonly links = inject(PieceLinksService);
  private readonly permission = inject(RolePermissionService);
  private readonly vision = inject(VisionService);

  /** Whether this seat may line pieces up or shift them apart at all, as every seat but a guest may. */
  canArrange(): boolean {
    return this.permission.canEditTabletop();
  }

  /** Whether this seat may line up every piece on the table by its group, as only the master may. */
  canArrangeAll(): boolean {
    return this.permission.isGameMaster();
  }

  /** Of the pieces named, those this seat may line up: pieces on the table's floor that it may move. */
  among(identifiers: Iterable<string>): GameCharacter[] {
    if (!this.canArrange()) return [];
    const pieces: GameCharacter[] = [];
    for (const identifier of identifiers) {
      const piece = this.objectStore.get<GameCharacter>(identifier);
      if (piece instanceof GameCharacter && this.mayMove(piece)) pieces.push(piece);
    }
    return pieces;
  }

  /**
   * The pieces shifting apart would move, as this seat may, the larger of two staying where it is: none
   * where none overlap.
   */
  overlapping(): GameCharacter[] {
    const table = this.table();
    if (!table || !this.canArrange()) return [];
    const seen = this.onFloor().filter(
      (piece) =>
        this.links.anchorOf(piece) === piece && (this.permission.canSeeHidden() || this.vision.isTokenVisible(piece))
    );
    return piecesToShift(moveGridOf(table), table.gridSize, seen, (piece) => this.mayMove(piece));
  }

  /** Whether this seat may move a piece: one on the table's floor, not locked in place, that it handles. */
  mayMove(piece: GameCharacter): boolean {
    if (!piece.isVisibleOnTable || !standsInPlay(piece) || isLockedInPlace(piece)) return false;
    return this.permission.canHandle(piece);
  }

  /** The pieces on the table's floor, in the order the room holds them. */
  onFloor(): GameCharacter[] {
    return this.objectStore
      .getObjects<GameCharacter>(GameCharacter)
      .filter((piece) => piece.isVisibleOnTable && standsInPlay(piece));
  }

  /** The table in view, or null where there is none whose cells pieces can be put in. */
  table(): GameTable | null {
    const table = TableSelecter.instance?.viewTable ?? null;
    return table && table.gridSize > 0 ? table : null;
  }
}
