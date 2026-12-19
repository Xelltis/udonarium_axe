import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { GravityService } from '@axe/application/tabletop/gravity.service';
import { HeldPieceService } from '@axe/application/tabletop/held-piece.service';
import { MoveWardenService } from '@axe/application/tabletop/move-warden.service';
import { TabletopOverlapService } from '@axe/application/ui/tabletop-overlap.service';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ALTITUDE_STEP_CELLS, steppedAltitude } from '@axe/domain/tabletop/altitude-step';
import {
  ContactFootprint,
  contactRestLevels,
  ContactRider,
  findContactSupport,
  findContactSupportZ,
  nextContactLevel,
} from '@axe/domain/tabletop/contact-support';
import { GridType } from '@axe/domain/tabletop/game-table';
import { clearRunAlong, MoveBlock } from '@axe/domain/tabletop/move/blocked-path';
import { benchIdOf, surfaceOf, TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import {
  buildClimbBlocks,
  buildContactProbe,
  climbSpread,
  contactRiderOf,
  ProbeTable,
} from '@axe/ui/directives/piece-contact-probe';

/** How far short of a sheer face a piece is put down, so whole pixels keep it on the outside. */
const BLOCK_GAP_PX = 1;

/** The piece in hand and where it is shown, which holding it at a block moves. */
export interface MovableFootingPlace {
  readonly piece: TabletopObject | null;
  posX: number;
  posY: number;
  posZ: number;
  readonly width: number;
  readonly height: number;
}

/** What the footing of a piece in hand is worked out from. */
export interface MovableFootingSources {
  readonly overlap: TabletopOverlapService;
  readonly rolePermission: RolePermissionService;
  readonly heldPiece: HeldPieceService;
  /** Whoever has a say of their own in how pieces get about, which may keep the piece to where it would walk. */
  readonly warden: MoveWardenService;
  /** The piece in hand and where it is shown. */
  readonly place: MovableFootingPlace;
  /** Whether the piece lies on the floor alone, standing on nothing. */
  readonly floorOnly: () => boolean;
  /** How wide a cell is on the table being looked at. */
  readonly gridSize: () => number;
  /** How the table being looked at is ruled. */
  readonly gridType: () => GridType;
}

/**
 * Where a piece in hand stands and how high: on what is under it, stepped up or down by the wheel,
 * lifted into the air off the floor, and held at the near face of what it may not walk over.
 *
 * What it can stand on and what it may not walk onto are gathered once per drag, and forgotten as
 * the drag ends.
 */
export class MovableFooting {
  private contactProbe: ContactFootprint[] | null = null;
  private climbBlocks: MoveBlock[] | null = null;
  private dragReachZ: number | null = null;
  private dragRestingOn: string | undefined = undefined;

  constructor(private readonly from: MovableFootingSources) {}

  /**
   * The height a held piece rests at with its middle at the given point on its surface.
   *
   * What it can stand on is gathered from the pieces on the same surface once per drag. The
   * level found is remembered, so turning the wheel steps up or down from there.
   */
  supportZ(centerX: number, centerY: number): number {
    if (this.from.floorOnly()) return 0;
    const walked = this.walkedFootingAt(centerX, centerY);
    if (walked !== null) return walked;
    if (this.contactProbe === null) this.contactProbe = this.buildContactProbe();
    const self = this.from.place.piece;
    if (!self) return findContactSupportZ(this.contactProbe, centerX, centerY);
    const rider = this.contactRider(self);
    const support = findContactSupport(this.contactProbe, centerX, centerY, rider);
    this.dragReachZ = support.z;
    this.dragRestingOn = support.on;
    return GravityService.restingPosZ(self, support.z, rider.altitudePx);
  }

  /**
   * Steps the piece in hand to the next level it can stand on above or below the one it rests at,
   * under the point `center` gives; false where there is none that way. Lifted off by hand, it is
   * no longer following the surface it was resting on.
   */
  stepLevel(self: TabletopObject, center: () => { x: number; y: number }, isUp: boolean): boolean {
    if (this.isKeptToWalk()) return false;
    if (this.contactProbe === null) this.contactProbe = this.buildContactProbe();
    const rider = this.contactRider(self);
    const at = center();
    const levels = contactRestLevels(this.contactProbe, at.x, at.y, rider);
    const next = nextContactLevel(levels, rider.restingZ, isUp);
    if (next === null) return false;
    this.dragReachZ = next;
    this.dragRestingOn = undefined;
    return true;
  }

  /**
   * Holding a piece off the ground, rather than putting it down on what is under it.
   *
   * The wheel alone walks whatever the piece can stand on, which is what a table wants of it
   * nearly always. Held with it, the wheel leaves the ground behind: the height goes into the
   * piece's own altitude, which is the only height a piece keeps - what it is standing on is
   * gravity's to write, and gravity would put a floating piece straight back down.
   */
  sendAloft(self: TabletopObject, isUp: boolean): boolean {
    if (surfaceOf(self) !== 'floor' || this.isKeptToWalk()) return false;

    const next = steppedAltitude(self.altitude, isUp, ALTITUDE_STEP_CELLS);
    if (next !== self.altitude) {
      self.altitude = next;
      self.update();
    }
    this.showHeldPiece(next);
    return true;
  }

  /**
   * What is in hand, said for as long as it is in hand.
   *
   * A drag can be turned into more than a drag, and the turns it takes are worth hearing
   * about while the piece is held and worth nothing afterwards. Said from the moment the
   * piece is picked up rather than once the wheel has already been turned, since somebody
   * who does not know the wheel does anything never turns it.
   */
  takeUp(): void {
    const self = this.from.place.piece;
    if (!self) return;
    this.showHeldPiece(self.altitude);
  }

  /** Says again what is in hand, where it now stands, while it is the piece in hand. */
  followHeld(): void {
    const self = this.from.place.piece;
    if (!self || this.from.heldPiece.held()?.identifier !== self.identifier) return;
    this.showHeldPiece(self.altitude);
  }

  /**
   * Whether the piece in hand is held to what the terrain will let it walk over.
   *
   * The rule is about walking a piece around the table, so it is asked of characters alone:
   * terrain is being built rather than moved. The master is building either way.
   */
  walksTheTable(): boolean {
    const piece = this.from.place.piece;
    return piece instanceof GameCharacter && benchIdOf(piece) === '' && !this.from.rolePermission.isGameMaster();
  }

  /** Holds the piece at the near face of anything it may not walk over. */
  holdAtBlocks(fromX: number, fromY: number): void {
    const place = this.from.place;
    if (place.posX === fromX && place.posY === fromY) return;
    if (this.climbBlocks === null) this.climbBlocks = this.buildClimbBlocks();
    if (this.climbBlocks.length < 1) return;
    const middleX = place.width / 2;
    const middleY = place.height / 2;
    const run = clearRunAlong(
      { x: fromX + middleX, y: fromY + middleY },
      { x: place.posX + middleX, y: place.posY + middleY },
      this.climbBlocks,
      BLOCK_GAP_PX
    );
    if (run >= 1) return;
    place.posX = fromX + (place.posX - fromX) * run;
    place.posY = fromY + (place.posY - fromY) * run;
    place.posZ = this.supportZ(place.posX + middleX, place.posY + middleY);
  }

  /** Forgets what the piece could stand on and walk onto, until the next drag. */
  forget(): void {
    this.contactProbe = null;
    this.climbBlocks = null;
    this.dragReachZ = null;
    this.dragRestingOn = undefined;
  }

  private contactRider(self: TabletopObject): ContactRider {
    return contactRiderOf(self, this.from.gridSize(), {
      posZ: this.from.place.posZ,
      reachZ: this.dragReachZ,
      restingOn: this.dragRestingOn,
    });
  }

  /**
   * How high the piece in hand stands over a point, in table pixels, where whoever has a say in how
   * pieces get about keeps it to the ground it would walk onto there (see `MoveWarden.footingAt`); null
   * where it stands on what is under it.
   */
  private walkedFootingAt(x: number, y: number): number | null {
    const self = this.from.place.piece;
    if (!(self instanceof GameCharacter)) return null;
    return this.from.warden.current?.footingAt(self, x, y) ?? null;
  }

  /** Whether the piece in hand is kept to the ground it would walk onto where it is now. */
  private isKeptToWalk(): boolean {
    const { posX, posY, width, height } = this.from.place;
    return this.walkedFootingAt(posX + width / 2, posY + height / 2) !== null;
  }

  private showHeldPiece(altitude: number): void {
    const self = this.from.place.piece;
    if (!self) return;
    const place = this.from.place;
    const keptToWalk = this.isKeptToWalk();
    this.from.heldPiece.take({
      identifier: self.identifier,
      x: place.posX,
      y: place.posY,
      widthPx: place.width,
      heightPx: place.height,
      altitude,
      gridSize: this.from.gridSize(),
      liftable: surfaceOf(self) === 'floor' && !keptToWalk,
      ...(keptToWalk ? { keptToWalk } : {}),
    });
  }

  private buildContactProbe(): ContactFootprint[] {
    const self = this.from.place.piece;
    if (!self) return [];
    return buildContactProbe(self, this.from.overlap.entries(), this.probeTable(), this.walksTheTable());
  }

  /** The table the piece is dragged over, as the probe asks of it. */
  private probeTable(): ProbeTable {
    return { gridSize: this.from.gridSize(), gridType: this.from.gridType() };
  }

  /** The ground the piece in hand may not walk onto. */
  private buildClimbBlocks(): MoveBlock[] {
    const self = this.from.place.piece;
    if (!self) return [];
    const gridSize = this.from.gridSize();
    return buildClimbBlocks(
      self,
      this.from.overlap.entries(),
      gridSize,
      climbSpread(this.from.place.width, this.from.place.height, gridSize)
    );
  }
}
