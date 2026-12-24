import { inject, Injectable } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { PartJoinService } from '@axe/application/tabletop/part-join.service';
import { PiecePartsService } from '@axe/application/tabletop/piece-parts.service';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import type { WrittenPart } from '@axe/domain/character/part-line';
import { createPartPiece, giveLife, lifeElementOf, lifeNameFor } from '@axe/domain/character/part-sheet';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { makingOfKind } from '@axe/domain/peer/limit-subject';
import { writtenSeat } from '@axe/domain/tabletop/ride/ride-rules';

/** Which of the two figures a part lives by is written: what is left, or all of it. */
export type LifeFigure = 'now' | 'max';

/** Makes the parts of a body from what is written of them, and writes what they live by. */
@Injectable({ providedIn: 'root' })
export class PartSetupService {
  private readonly parts = inject(PiecePartsService);
  private readonly partJoin = inject(PartJoinService);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly objectStore = inject(ObjectStore);

  /** Whether this reader may make new parts of a body: where it may have parts, and they may make a character. */
  mayMake(body: GameCharacter): boolean {
    const making = makingOfKind(body.aliasName);
    return this.parts.mayHaveParts(body) && (making === null || this.rolePermission.canMake(making));
  }

  /**
   * Makes a part of a body for each one written, listed after those it has, and gives them back. Each is
   * as large as the body and stands where it stands, shows its picture, belongs to whom it belongs, is
   * told and disclosed as it is, and lives by a resource named as the one the body is marked to live by.
   */
  make(body: GameCharacter, written: readonly WrittenPart[]): GameCharacter[] {
    if (written.length < 1 || !this.mayMake(body)) return [];
    const first = this.partJoin.nextPlaceIn(body);
    const life = lifeNameFor(body);
    const made: GameCharacter[] = [];
    GameObject.batch(() => {
      written.forEach(({ name, now, max }, at) => {
        const full = now === null || max === null ? null : { name: life, now, max };
        const part = createPartPiece(name, body.size, body.shownImageIdentifier, full);
        part.location = { ...body.location };
        part.posZ = body.posZ;
        part.owner = body.owner;
        part.partyIdentifier = body.partyIdentifier;
        part.isNpc = body.isNpc;
        part.folderName = body.folderName;
        part.disclosureMode = body.disclosureMode;
        part.disclosureUserIds = [...body.disclosureUserIds];
        part.engagementZone = body.engagementZone;
        part.offField = body.offField;
        part.ridingOn = body.identifier;
        part.rideSeat = writtenSeat('part');
        part.partOrder = first + at;
        part.update();
        made.push(part);
      });
    });
    SoundEffect.play(PresetSound.piecePut);
    return made;
  }

  /** The pieces on the table that could be made parts of a body (`PiecePartsService.mayJoin`), wherever they stand. */
  joinersOf(body: GameCharacter): GameCharacter[] {
    if (!this.parts.mayHaveParts(body)) return [];
    return this.objectStore
      .getObjects<GameCharacter>(GameCharacter)
      .filter((piece) => this.parts.isOffered(piece) && this.parts.mayJoin(piece, body));
  }

  /** Lists a part one place up or down among the parts of its body. Answers whether it moved. */
  movePlace(part: GameCharacter, by: -1 | 1): boolean {
    const body = this.parts.bodyOf(part);
    if (!body || !this.rolePermission.canHandle(part)) return false;
    const listed = this.parts.partsOf(body);
    const from = listed.indexOf(part);
    const to = from + by;
    if (from < 0 || to < 0 || to >= listed.length) return false;
    [listed[from], listed[to]] = [listed[to], listed[from]];
    GameObject.batch(() => listed.forEach((one, at) => (one.partOrder = at + 1)));
    return true;
  }

  /**
   * Writes what a part has left of what it lives by, or all of it, giving one that marks no resource
   * one to live by, full. Answers whether the figure could be written.
   */
  writeLife(part: GameCharacter, body: GameCharacter, figure: LifeFigure, value: number): boolean {
    if (!this.rolePermission.canHandle(part) || !Number.isFinite(value)) return false;
    const element = lifeElementOf(part);
    if (!element) giveLife(part, { name: lifeNameFor(body), now: value, max: value });
    else if (figure === 'now') element.currentValue = value;
    else element.value = value;
    return true;
  }
}
