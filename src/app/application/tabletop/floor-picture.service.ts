import { computed, inject, Injectable, untracked } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ProtocolMarksService } from '@axe/application/sync/protocol-marks.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { copyBeside } from '@axe/application/ui/tabletop-context-menu-actions';
import {
  FloorPicture,
  floorPictureCellsOf,
  hasRoomForFloorPicture,
  MAX_FLOOR_PICTURES,
} from '@axe/domain/tabletop/floor-picture';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { moveToBottommost, moveToTopmost } from '@axe/domain/tabletop/tabletop-object-util';
import { boardShapeOf, nearestPointOnBoardShape } from '@axe/domain/tabletop/world/table-world';

/** A picture to lay on the floor: the identifier it is kept under, what it is called and its size in pixels where known. */
export interface FloorPictureSource {
  readonly identifier: string;
  readonly name: string;
  readonly size: { readonly width: number; readonly height: number } | null;
}

/**
 * Lays pictures on the floor of a table, copies them and puts them over or under one another, and
 * answers who may.
 *
 * Who may change one and take it away is asked of {@link canEdit} alone, and who may lay or copy one of
 * {@link canLay}, so a rule of the room that keeps the board to the game master, or keeps its players
 * from making things, changes it there for every way of doing so. Laying one says nothing on this
 * seat's screen, as the AI lays them too: what a person lays one through tells
 * them why nothing was laid ({@link hasRoomOn}) and whom it does not reach ({@link tellUnawareSeats}).
 */
@Injectable({ providedIn: 'root' })
export class FloorPictureService {
  private readonly permission = inject(RolePermissionService);
  private readonly snackbar = inject(SnackbarService);
  private readonly protocolMarks = inject(ProtocolMarksService);
  private readonly t = inject(TRANSLATE_FN);

  /**
   * How many others in the room now run a version that knows nothing of pictures laid on the floor:
   * their screens show none, and a room one of them saves again has lost every one. Follows the seats
   * coming and going.
   */
  readonly unawareSeats = computed(() => this.protocolMarks.seatsWithout('floorPictureProtocol').length);

  /**
   * Whether this seat may lay pictures on the floor, change them and take them away: every seat that may
   * change the board (`RolePermissionService.canEditBoard`), as they are part of it.
   */
  canEdit(): boolean {
    return this.permission.canEditBoard();
  }

  /**
   * Whether this seat may lay a picture on the floor or copy one: one that may change them
   * ({@link canEdit}) and may make things on the table (`RolePermissionService.canMake`), which the
   * room may keep from its players.
   */
  canLay(): boolean {
    return this.canEdit() && this.permission.canMake('thing');
  }

  /**
   * Whether this seat may take hold of a picture laid on the floor, to move it, turn it or open its own
   * menu: one it may change that is not locked in place. Any other is pressed as the bare table is.
   */
  canTake(picture: FloorPicture): boolean {
    return this.canEdit() && !picture.isLock;
  }

  /**
   * Whether a table has room for one more picture on its floor (`hasRoomForFloorPicture`, counting those
   * put out of sight). Where it has none, this seat is told why nothing is laid: what a person lays,
   * copies or brings in one through asks this before it does.
   */
  hasRoomOn(table: GameTable): boolean {
    if (hasRoomForFloorPicture(table)) return true;
    this.tellTableFull();
    return false;
  }

  /** Tells this seat that a table holds as many pictures on its floor as it may, so nothing more came onto it. */
  tellTableFull(): void {
    this.snackbar.show(this.t('feature.floorPicture.full', { count: MAX_FLOOR_PICTURES }));
  }

  /**
   * Tells this seat how many in the room its pictures do not reach, where any run a version that knows
   * nothing of them (see {@link unawareSeats}); nothing where none do. Said once a person has laid one.
   */
  tellUnawareSeats(): void {
    const unaware = untracked(this.unawareSeats);
    if (unaware > 0) this.snackbar.show(this.t('feature.floorPicture.unaware', { count: unaware }));
  }

  /**
   * Lays a picture on the floor of the table in view with its middle on a point, in table pixels, kept on
   * the board as the board is drawn (`nearestPointOnBoardShape`): its longer side four cells and the
   * other in the picture's proportions, over every picture there, unlocked, unturned and wholly opaque.
   * Nothing is laid, and null is answered, where this seat may not ({@link canLay}), where the table
   * given is no longer the one in view, or where it has no room for another (`hasRoomForFloorPicture`).
   * It says nothing on this seat's screen either way.
   */
  lay(
    table: GameTable,
    source: FloorPictureSource,
    middle: { readonly x: number; readonly y: number }
  ): FloorPicture | null {
    if (!this.canLay() || TableSelecter.instance.viewTable !== table || !hasRoomForFloorPicture(table)) return null;
    const cells = floorPictureCellsOf(source.size);
    const picture = FloorPicture.create(source.name, source.identifier, cells.width, cells.height);
    const shape = boardShapeOf(table.width, table.height, table.gridSize, table.gridType);
    const kept = nearestPointOnBoardShape(shape, middle);
    picture.location.x = kept.x - (cells.width * table.gridSize) / 2;
    picture.location.y = kept.y - (cells.height * table.gridSize) / 2;
    table.appendChild(picture);
    moveToTopmost(picture);
    picture.update();
    return picture;
  }

  /**
   * Lays an unlocked copy of a picture a cell down and to the right of it on its table, over every
   * picture there. Nothing is laid, and null is answered, where this seat may not ({@link canLay}), the
   * picture lies on no table, or its table has no room for another, which this seat is told: a copy is
   * only ever made by a person, from the picture's menu or the list of things.
   */
  copy(picture: FloorPicture): FloorPicture | null {
    const table = picture.parent;
    if (!this.canLay() || !(table instanceof GameTable) || !this.hasRoomOn(table)) return null;
    const copy = copyBeside(picture, table.gridSize, (clone) => {
      clone.isLock = false;
    });
    moveToTopmost(copy);
    return copy;
  }

  /** Puts a picture over every other picture on the floor of its table, where this seat may. */
  bringToFront(picture: FloorPicture): void {
    if (this.canEdit()) moveToTopmost(picture);
  }

  /** Puts a picture under every other picture on the floor of its table, where this seat may. */
  sendToBack(picture: FloorPicture): void {
    if (this.canEdit()) moveToBottommost(picture);
  }
}
