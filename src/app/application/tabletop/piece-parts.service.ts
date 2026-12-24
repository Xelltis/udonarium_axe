import { inject, Injectable } from '@angular/core';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { PieceLinksService } from '@axe/application/tabletop/piece-links.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { pieceCentreOf, pieceCentreOffsetPx } from '@axe/domain/tabletop/move/piece-on-grid';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';

/**
 * The parts of a piece, as the head and the arms of a creature of many parts are each a piece of
 * their own: a part rides its body as a part, goes where the body goes, is drawn as the body alone
 * with its own name, bars and buffs listed under the body's, and acts in the body's turn. Nothing is a
 * part of a part. This reads what is a part of what and may be; `PartJoinService` writes it.
 */
@Injectable({ providedIn: 'root' })
export class PiecePartsService {
  private readonly objectStore = inject(ObjectStore);
  private readonly links = inject(PieceLinksService);
  private get tableSelecter(): TableSelecter {
    return TableSelecter.instance;
  }
  private readonly rolePermission = inject(RolePermissionService);
  private readonly vision = inject(VisionService);
  private readonly names = inject(PieceNameService);

  /** The piece this one is a part of, where the body is on the table; null otherwise. */
  bodyOf(piece: GameCharacter): GameCharacter | null {
    return this.links.bodyOf(piece);
  }

  /** The pieces on the table that are parts of this one. */
  partsOf(body: GameCharacter): GameCharacter[] {
    return this.links.partsOf(body);
  }

  /** The parts of a body on the table, as {@link partsOf} finds them, followed as any piece changes. */
  partsOfFollowed(body: GameCharacter): readonly GameCharacter[] {
    return this.links.followedPartsOf(body);
  }

  /** The pieces a piece could be made a part of ({@link mayJoin}): those whose base its middle stands on. */
  bodiesFor(piece: GameCharacter): GameCharacter[] {
    if (!this.isFreeToJoin(piece)) return [];
    return this.objectStore
      .getObjects<GameCharacter>(GameCharacter)
      .filter((body) => this.takesAsPart(body, piece) && this.standsOn(piece, body));
  }

  /**
   * Whether a piece could be made a part of another: both on the table, the piece riding nothing,
   * ridden by nobody, with no parts of its own, neither held on to nor holding on to another, and the
   * other a body ({@link mayHaveParts}). Never for one who may not handle both
   * (`RolePermissionService.canHandle`), as the part comes to answer as its body.
   */
  mayJoin(piece: GameCharacter, body: GameCharacter): boolean {
    return this.isFreeToJoin(piece) && this.takesAsPart(body, piece);
  }

  /**
   * Whether a piece may be given parts by this reader: one on the table they may handle, not written
   * down as a part of one on the table (`PieceLinksService.standsAsBody`). A piece kept from their
   * sight, or whose name is kept from them, is not, as what offers it would name it.
   */
  mayHaveParts(body: GameCharacter): boolean {
    return (
      body.isVisibleOnTable &&
      this.links.standsAsBody(body) &&
      this.isOffered(body) &&
      this.rolePermission.canHandle(body)
    );
  }

  private isFreeToJoin(piece: GameCharacter): boolean {
    if (!this.rolePermission.canHandle(piece) || !piece.isVisibleOnTable || this.bodyOf(piece)) return false;
    if (this.links.mountOf(piece) || this.partsOf(piece).length > 0 || this.isRidden(piece)) return false;
    // One held on to, or holding on to another, goes where the hold takes it, not where a body goes.
    return !this.links.holderOf(piece) && this.links.captivesOf(piece).length < 1;
  }

  private takesAsPart(body: GameCharacter, piece: GameCharacter): boolean {
    return body !== piece && body.ridingOn !== piece.identifier && this.mayHaveParts(body);
  }

  /** Whether a piece may be named to this reader as one to choose: one they see, its name not kept from them. */
  isOffered(piece: GameCharacter): boolean {
    return this.vision.isTokenVisible(piece) && !this.names.isKept(piece);
  }

  /** Whether anybody rides a piece, or holds on to it, so that it goes with others already. */
  private isRidden(piece: GameCharacter): boolean {
    return this.objectStore
      .getObjects<GameCharacter>(GameCharacter)
      .some((one) => one !== piece && one.isVisibleOnTable && one.ridingOn === piece.identifier);
  }

  /** Whether a piece's middle stands on another's base. */
  private standsOn(piece: GameCharacter, body: GameCharacter): boolean {
    const gridSize = this.tableSelecter.viewTable?.gridSize ?? 50;
    const middle = pieceCentreOf(piece, gridSize);
    const base = pieceCentreOf(body, gridSize);
    const half = pieceCentreOffsetPx(body, gridSize);
    return Math.abs(middle.x - base.x) <= half + 1e-6 && Math.abs(middle.y - base.y) <= half + 1e-6;
  }
}
