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
import type { GroundSurface } from '@axe/domain/tabletop/ground/ground-surface';
import { pieceGroundLiftAt } from '@axe/domain/tabletop/ground/piece-ground-lift';
import { clearRunAlong } from '@axe/domain/tabletop/move/blocked-path';
import { storeyOf } from '@axe/domain/tabletop/storeys/storey-tag';
import { benchIdOf, surfaceOf, TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { Terrain } from '@axe/domain/tabletop/terrain';
import {
  buildClimbBlocks,
  buildContactProbe,
  type ClimbBlock,
  climbSpread,
  contactRiderOf,
  ProbeTable,
} from '@axe/ui/directives/piece-contact-probe';

/** How far short of a sheer face a piece is put down, so whole pixels keep it on the outside. */
const BLOCK_GAP_PX = 1;
/** Where a piece in hand would be, how high over the board what it rests on there is, and what that is. */
interface HeldAt {
  readonly at: { x: number; y: number; z: number };
  readonly reach: number;
  readonly on?: string;
}

/** How many heights a piece in hand is looked for at before it is left at the foot of what it does not get onto. */
const MOST_LOOKS = 8;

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
  /** The ground what is on the floor stands on. */
  readonly ground: () => GroundSurface;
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
  private climbBlocks: ClimbBlock[] | null = null;
  /** Whether the table has storeys to be carried up to and along; worked out once per drag. */
  private storeyed: boolean | null = null;
  /** How high the piece was last found to stand, over the board where it is on the floor of a table with raised ground. */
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
    const groundPx = this.groundUnder(self, centerX, centerY);
    const rider = this.contactRider(self, groundPx);
    const support = findContactSupport(this.contactProbe, centerX, centerY, rider, groundPx);
    this.dragReachZ = support.z + groundPx;
    this.dragRestingOn = support.on;
    return GravityService.restingPosZ(self, support.kept, rider.altitudePx);
  }

  /**
   * Whether the piece in hand goes up and down with what it is carried over, as on raised ground and up the stairs of a
   * building, so that it is to be looked for at the height it stands there rather than on the board.
   */
  private climbsAlong(self: TabletopObject): boolean {
    if (this.from.floorOnly() || self instanceof Terrain || surfaceOf(self) !== 'floor') return false;
    return !this.from.ground().isFlat || this.hasStoreys();
  }

  private hasStoreys(): boolean {
    this.storeyed ??= this.from.overlap
      .entries()
      .some(({ object }) => object instanceof Terrain && storeyOf(object) > 1);
    return this.storeyed;
  }

  /**
   * How high over its face the piece in hand is drawn: over the board where it goes up and down with the ground, as
   * {@link heldUnder} looks for it, for a hand to keep hold of it by the point it was taken by.
   */
  heldAt(): number {
    const self = this.from.place.piece;
    if (!self || !this.climbsAlong(self)) return this.from.place.posZ;
    return this.dragReachZ ?? this.shownOver(self);
  }

  /**
   * Where the piece in hand comes to stand under a line of sight, on a table it goes up and down on; null on any other.
   * `pointAt` tells where the line goes through a height over the board. The piece is looked for at the height it is at,
   * then at the one it would stand at there, until the two are one. Where they never are, the line meets the side of a
   * block, which the piece is then put on, or goes past the edge of a drop, at the foot of which it waits.
   */
  heldUnder(
    pointAt: (heightPx: number) => { x: number; y: number } | null
  ): { x: number; y: number; z: number } | null {
    const self = this.from.place.piece;
    if (!self || !this.climbsAlong(self)) return null;
    const [reach, on] = [this.dragReachZ, this.dragRestingOn];
    let height = reach ?? this.shownOver(self);
    let lowest: HeldAt | null = null;
    let onto: HeldAt | null = null;
    for (let look = 0; look < MOST_LOOKS; look++) {
      const at = pointAt(height);
      if (!at) return null;
      [this.dragReachZ, this.dragRestingOn] = [reach, on];
      const z = Math.max(0, this.supportZ(at.x, at.y));
      const found = this.dragReachZ ?? height;
      if (Math.abs(found - height) < 1) return { ...at, z };
      const here: HeldAt = { at: { ...at, z }, reach: found, on: this.dragRestingOn };
      if (!lowest || found < lowest.reach) lowest = here;
      if (found > height && this.isBuiltUpFrom(self, here, height)) onto = here;
      height = found;
    }
    const held = onto ?? lowest;
    if (!held) return null;
    [this.dragReachZ, this.dragRestingOn] = [held.reach, held.on];
    return held.at;
  }

  /** Whether what a piece would rest on at a point goes down to a height over the board, with nothing to be under it there. */
  private isBuiltUpFrom(self: TabletopObject, { at, on }: HeldAt, height: number): boolean {
    const under = on === undefined ? undefined : this.contactProbe?.find(({ identifier }) => identifier === on);
    if (!under) return false;
    return under.bottomZ + (under.liftPx ?? this.groundUnder(self, at.x, at.y)) <= height + 1;
  }

  /** How high the ground stands at a point, for a piece carried over it; none for a block, which is built on it. */
  private groundUnder(self: TabletopObject, x: number, y: number): number {
    const ground = this.from.ground();
    if (ground.isFlat || self instanceof Terrain || surfaceOf(self) !== 'floor') return 0;
    const gridSize = this.from.gridSize();
    return ground.heightAt(x / gridSize, y / gridSize) * gridSize;
  }

  /** How high over the board the piece in hand stands where it is shown. */
  private shownOver(self: TabletopObject): number {
    const { posX, posY, posZ, width, height } = this.from.place;
    const ground = this.from.ground();
    if (ground.isFlat || self instanceof Terrain || surfaceOf(self) !== 'floor') return posZ;
    const blocks = this.from.overlap
      .entries()
      .map(({ object }) => object)
      .filter((object) => object instanceof Terrain);
    const [x, y] = [posX + width / 2, posY + height / 2];
    return posZ + pieceGroundLiftAt(ground, this.from.gridSize(), this.from.gridType(), blocks, x, y, posZ);
  }

  /**
   * Steps the piece in hand to the next level it can stand on above or below the one it rests at,
   * where it is shown; false where there is none that way. Lifted off by hand, it is no longer following
   * the surface it was resting on.
   */
  stepLevel(self: TabletopObject, isUp: boolean): boolean {
    if (this.isKeptToWalk()) return false;
    if (this.contactProbe === null) this.contactProbe = this.buildContactProbe();
    const { posX, posY, width, height } = this.from.place;
    const at = { x: posX + width / 2, y: posY + height / 2 };
    const groundPx = this.groundUnder(self, at.x, at.y);
    const rider = this.contactRider(self, groundPx);
    const levels = contactRestLevels(this.contactProbe, at.x, at.y, rider, groundPx);
    const next = nextContactLevel(levels, rider.restingZ, isUp);
    if (next === null) return false;
    this.dragReachZ = next + groundPx;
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
    // Over the edge of a cliff the height a piece is kept at no longer says how high it was.
    if (this.climbsAlong(self)) this.dragReachZ = this.shownOver(self);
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
    const blocks = this.climbBlocks.filter((block) => this.isMetBy(block));
    if (blocks.length < 1) return;
    const middleX = place.width / 2;
    const middleY = place.height / 2;
    const run = clearRunAlong(
      { x: fromX + middleX, y: fromY + middleY },
      { x: place.posX + middleX, y: place.posY + middleY },
      blocks,
      BLOCK_GAP_PX
    );
    if (run >= 1) return;
    place.posX = fromX + (place.posX - fromX) * run;
    place.posY = fromY + (place.posY - fromY) * run;
    place.posZ = this.supportZ(place.posX + middleX, place.posY + middleY);
  }

  /** Whether a block stands in the way of the piece where it is, rather than on a storey over or under it. */
  private isMetBy({ footPx, topPx }: ClimbBlock): boolean {
    if (!this.hasStoreys() || this.dragReachZ === null) return true;
    return this.dragReachZ < topPx - 1 && this.dragReachZ + this.from.gridSize() * 0.9 > footPx;
  }

  /** Forgets what the piece could stand on and walk onto, until the next drag. */
  forget(): void {
    this.storeyed = null;
    this.contactProbe = null;
    this.climbBlocks = null;
    this.dragReachZ = null;
    this.dragRestingOn = undefined;
  }

  private contactRider(self: TabletopObject, groundPx: number): ContactRider {
    return contactRiderOf(self, this.from.gridSize(), {
      posZ: this.from.place.posZ,
      reachZ: this.dragReachZ === null ? null : this.dragReachZ - groundPx,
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
    return { gridSize: this.from.gridSize(), gridType: this.from.gridType(), ground: this.from.ground() };
  }

  /** The ground the piece in hand may not walk onto. */
  private buildClimbBlocks(): ClimbBlock[] {
    const self = this.from.place.piece;
    if (!self) return [];
    const gridSize = this.from.gridSize();
    return buildClimbBlocks(
      self,
      this.from.overlap.entries(),
      gridSize,
      climbSpread(this.from.place.width, this.from.place.height, gridSize),
      this.from.ground()
    );
  }
}
