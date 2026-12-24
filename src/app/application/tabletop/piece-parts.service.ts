import { inject, Injectable } from '@angular/core';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { PieceLinksService } from '@axe/application/tabletop/piece-links.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { pieceCentreOf, pieceCentreOffsetPx } from '@axe/domain/tabletop/move/piece-on-grid';
import { isPartOf, type PartTurns, writtenPartTurns, writtenSeat } from '@axe/domain/tabletop/ride/ride-rules';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';

/** How a part is drawn on its body, as its look is written down; all empty for none. */
export interface PartLookWritten {
  readonly layer: string;
  readonly mask: string;
  readonly faces: string;
}

/** Whether a part is drawn on its body in any way. */
export function hasPartLook(look: PartLookWritten): boolean {
  return look.layer !== '' || look.mask !== '' || look.faces !== '';
}

/**
 * The parts of a piece, as the head and the arms of a creature of many parts are each a piece of
 * their own: a part rides its body as a part, goes where the body goes, is drawn as the body alone
 * with its own name, bars and buffs listed under the body's, and acts in the body's turn. A piece is
 * made a part of one standing where it stands, and nothing is a part of a part.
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

  /** The pieces on the table that could be made parts of a body ({@link mayJoin}), wherever they stand. */
  joinersOf(body: GameCharacter): GameCharacter[] {
    if (!this.mayHaveParts(body)) return [];
    return this.objectStore
      .getObjects<GameCharacter>(GameCharacter)
      .filter((piece) => this.isOffered(piece) && this.mayJoin(piece, body));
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

  private isOffered(piece: GameCharacter): boolean {
    return this.vision.isTokenVisible(piece) && !this.names.isKept(piece);
  }

  /**
   * Makes a piece a part of one it may be made a part of ({@link mayJoin}), its middle put on the
   * body's, listed after the parts the body has. Answers whether it was. How it was drawn on a body before, laid over its picture, painted on it or on its model's
   * faces, is let go of: it was worked out on that body's picture and model, not this one's. A body
   * written down as a part of one off the table, or gone, is that no longer, as nothing is a part of a
   * part: it would leave its parts when that one came back to the table.
   */
  attach(part: GameCharacter, body: GameCharacter): boolean {
    if (!this.mayJoin(part, body)) return false;
    const place = this.nextPlaceIn(body);
    GameObject.batch(() => {
      if (isPartOf({ id: body.identifier, ridingOn: body.ridingOn, rideSeat: body.rideSeat })) {
        body.ridingOn = '';
        body.rideSeat = '';
        body.update();
      }
      part.ridingOn = body.identifier;
      part.rideSeat = writtenSeat('part');
      part.partOrder = place;
      part.partLayer = '';
      part.partMask = '';
      part.partFaces = '';
      this.links.standAt(part, body);
      part.update();
    });
    return true;
  }

  /** The place a part joining a body is listed at: after every part it has. */
  nextPlaceIn(body: GameCharacter): number {
    return Math.max(0, ...this.partsOf(body).map((part) => Number(part.partOrder) || 0)) + 1;
  }

  /** Lists a part one place up or down among the parts of its body. Answers whether it moved. */
  movePlace(part: GameCharacter, by: -1 | 1): boolean {
    const body = this.bodyOf(part);
    if (!body || !this.rolePermission.canHandle(part)) return false;
    const listed = this.partsOf(body);
    const from = listed.indexOf(part);
    const to = from + by;
    if (from < 0 || to < 0 || to >= listed.length) return false;
    [listed[from], listed[to]] = [listed[to], listed[from]];
    GameObject.batch(() => listed.forEach((one, at) => (one.partOrder = at + 1)));
    return true;
  }

  /** How a piece is drawn on its body: laid over its picture, painted on it, and painted on its model's faces. */
  lookOf(part: GameCharacter): PartLookWritten {
    return { layer: part.partLayer, mask: part.partMask, faces: part.partFaces };
  }

  /**
   * Puts back how a part was drawn, as {@link lookOf} read it before {@link attach} let go of it,
   * while it is still in the room and a part of the body it was made a part of. Answers whether it was.
   */
  putBackLook(part: GameCharacter, body: GameCharacter, look: PartLookWritten): boolean {
    if (!this.rolePermission.canHandle(part)) return false;
    if (this.objectStore.get(part.identifier) !== part || this.bodyOf(part) !== body) return false;
    GameObject.batch(() => {
      part.partLayer = look.layer;
      part.partMask = look.mask;
      part.partFaces = look.faces;
    });
    return true;
  }

  /**
   * Takes a part off its body, leaving it standing where the body stands. Answers whether it was a part
   * this reader may handle (`RolePermissionService.canHandle`), which a part answers for as its body.
   */
  detach(part: GameCharacter): boolean {
    if (!this.rolePermission.canHandle(part) || !this.bodyOf(part)) return false;
    GameObject.batch(() => {
      part.ridingOn = '';
      part.rideSeat = '';
    });
    return true;
  }

  /**
   * Has the parts of a body act in its turn, or each take a turn of their own. Answers whether it was a
   * body this reader may handle (`RolePermissionService.canHandle`).
   */
  setPartTurns(body: GameCharacter, turns: PartTurns): boolean {
    if (!this.rolePermission.canHandle(body) || this.bodyOf(body)) return false;
    const written = writtenPartTurns(turns);
    if (body.partTurns !== written) body.partTurns = written;
    return true;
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
