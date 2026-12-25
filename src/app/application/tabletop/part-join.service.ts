import { inject, Injectable } from '@angular/core';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { PieceLinksService } from '@axe/application/tabletop/piece-links.service';
import { PiecePartsService } from '@axe/application/tabletop/piece-parts.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { isPartOf, type PartTurns, writtenPartTurns, writtenSeat } from '@axe/domain/tabletop/ride/ride-rules';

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

/** A part whose look on a body before was let go of as it joined another, and that look. */
interface LetGo {
  readonly part: GameCharacter;
  readonly was: PartLookWritten;
}

/**
 * Writes what is a part of what, apart from `PiecePartsService`, which reads it and which the table is
 * drawn with. Makes pieces parts of a body wherever it is asked for: from the menu of a piece, of several chosen
 * together, from the panel of a body's parts, and at the foot of the screen as a piece is put down on a
 * body that has parts already.
 */
@Injectable({ providedIn: 'root' })
export class PartJoinService {
  private readonly objectStore = inject(ObjectStore);
  private readonly links = inject(PieceLinksService);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly parts = inject(PiecePartsService);
  private readonly names = inject(PieceNameService);
  private readonly snackbar = inject(SnackbarService);
  private readonly t = inject(TRANSLATE_FN);

  /**
   * Makes each of the pieces that may be one a part of a body, and gives those that became one. Where
   * how one was drawn on a body before was let go of, says so, with a press that puts it back while it
   * is still a part of this body.
   */
  join(pieces: readonly GameCharacter[], body: GameCharacter): GameCharacter[] {
    const letGo: LetGo[] = [];
    const joined: GameCharacter[] = [];
    GameObject.batch(() => {
      for (const piece of pieces) {
        const was = this.lookOf(piece);
        if (!this.attach(piece, body)) continue;
        joined.push(piece);
        if (hasPartLook(was)) letGo.push({ part: piece, was });
      }
    });
    if (letGo.length > 0) this.tellLetGo(letGo, body);
    return joined;
  }

  /**
   * Offers, at the foot of the screen, to make a piece just put down a part of a body it stands on that
   * has parts already. Nothing over any other piece, as pieces come to stand on one another for much
   * else. Answers whether it offered.
   */
  offer(piece: GameCharacter): boolean {
    const body = this.parts.bodiesFor(piece).find((one) => this.parts.partsOf(one).length > 0);
    if (!body) return false;
    this.snackbar.show(
      this.t('feature.ride.part.offer', { name: this.names.shown(piece), body: this.names.shown(body) }),
      { action: { label: this.t('feature.ride.part.offerAction'), run: () => this.join([piece], body) } }
    );
    return true;
  }

  /**
   * Makes a piece a part of one it may be made a part of (`PiecePartsService.mayJoin`), its middle put on the
   * body's, listed after the parts the body has. Answers whether it was. How it was drawn on a body
   * before, laid over its picture, painted on it or on its model's faces, is let go of: it was worked
   * out on that body's picture and model, not this one's. A body written down as a part of one off the table, or gone, is that no longer, as nothing is a part of a
   * part: it would leave its parts when that one came back to the table.
   */
  attach(part: GameCharacter, body: GameCharacter): boolean {
    if (!this.parts.mayJoin(part, body)) return false;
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
    return Math.max(0, ...this.parts.partsOf(body).map((part) => Number(part.partOrder) || 0)) + 1;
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
    if (this.objectStore.get(part.identifier) !== part || this.parts.bodyOf(part) !== body) return false;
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
    if (!this.rolePermission.canHandle(part) || !this.parts.bodyOf(part)) return false;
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
    if (!this.rolePermission.canHandle(body) || this.parts.bodyOf(body)) return false;
    const written = writtenPartTurns(turns);
    if (body.partTurns !== written) body.partTurns = written;
    return true;
  }

  private tellLetGo(letGo: readonly LetGo[], body: GameCharacter): void {
    const said = (key: string) => this.t(`feature.ride.part.look.${key}`);
    const kinds = [
      letGo.some(({ was }) => was.layer) ? said('lookLayer') : '',
      letGo.some(({ was }) => was.mask) ? said('lookMask') : '',
      letGo.some(({ was }) => was.faces) ? said('lookFaces') : '',
    ].filter((kind) => kind.length > 0);
    const what =
      kinds.length > 1
        ? kinds.slice(0, -1).join(said('lookJoin')) + said('lookJoinLast') + kinds[kinds.length - 1]
        : (kinds[0] ?? '');
    const name = letGo.map(({ part }) => this.names.shown(part)).join(said('lookJoin'));
    this.snackbar.show(this.t('feature.ride.part.look.letGo', { name, what }), {
      action: {
        label: said('putBack'),
        run: () => letGo.forEach(({ part, was }) => this.putBackLook(part, body, was)),
      },
    });
  }
}
