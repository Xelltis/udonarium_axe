import { computed, inject, Injectable } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { FaintConcealedService } from '@axe/application/tabletop/faint-concealed.service';
import { FirstPersonService } from '@axe/application/tabletop/first-person.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { TablePiecesService } from '@axe/application/tabletop/table-pieces.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { blockFaceOf, blockSideFacing } from '@axe/domain/tabletop/board-switch/block-face';
import { BoardSwitch, switchesOf, switchPressedOn } from '@axe/domain/tabletop/board-switch/board-switch';
import { SwitchFace, TOP_SWITCH_FACE, WHOLE_SWITCH_FACE } from '@axe/domain/tabletop/board-switch/switch-face';
import { hostStandsOn, switchHostCells } from '@axe/domain/tabletop/board-switch/switch-host';
import { TableRay } from '@axe/domain/tabletop/camera/table-camera';
import { headingVector } from '@axe/domain/tabletop/first-person/first-person-lattice';
import { CellGrid, cellIndexAt, CellPoint } from '@axe/domain/tabletop/fog/cell-grid';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TERRAIN_PICK_LAYER } from '@axe/domain/tabletop/pick/terrain-pick';
import { TableTrigger } from '@axe/domain/tabletop/table-trigger';
import { surfaceOf, TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { terrainBoxOf } from '@axe/domain/tabletop/terrain-box';
import { SwitchPressAnswer, SwitchPressService } from '@axe/features/tabletop/board-switch/switch-press.service';

/**
 * How far past the face a line of sight meets the press is taken to land, in table pixels, so that
 * a press on the side of a block lands on the cell of the block rather than on the edge between cells.
 */
const INTO_FACE_PX = 0.5;

/**
 * Presses the switches on the table from the first-person view, as the piece looked out of.
 *
 * Its hand reaches what lies just ahead of it and what it stands on (`FirstPersonService.handPoints`):
 * of a block there, the switch on the side turned towards the piece, or on the top of the block it
 * stands on, else the one on the whole block; else the switch of anything else laid on the table
 * there; else that of a thing put out of sight that this seat draws faint there
 * (`FaintConcealedService`); else that of the ground painted there. A press on the view presses what
 * the line of sight through it meets first, on the face it meets, a thing drawn faint among them.
 * Whichever way, the switch is pressed as it is on the table, held to its reach and its sight, with
 * the piece looked out of as the one pressing it.
 */
@Injectable({ providedIn: 'root' })
export class FirstPersonSwitchService {
  private readonly firstPerson = inject(FirstPersonService);
  private readonly presses = inject(SwitchPressService);
  private readonly pick = inject(TablePickService);
  private readonly pieces = inject(TablePiecesService);
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly faint = inject(FaintConcealedService);

  /**
   * The switch the hand of the piece looked out of reaches, where this seat walks it: at the nearest
   * of the points it reaches, a locked block's switch, else that of anything else laid there, else
   * that of the ground painted there. A block or a thing this seat is not shown is passed over as
   * though it were not there.
   */
  readonly ahead = computed<BoardSwitch | null>(() => {
    const table = this.firstPerson.table();
    const piece = this.firstPerson.piece();
    const grid = this.firstPerson.grid();
    const points = this.firstPerson.handPoints();
    if (!table || !piece || points.length === 0 || !this.firstPerson.canWalk()) return null;
    this.objectChange.collectionOf(Terrain.aliasName)();
    this.objectChange.collectionOf(BoardSwitch.aliasName)();
    this.objectChange.collectionOf(TableTrigger.aliasName)();
    this.objectChange.versionOf(piece.identifier)();
    const look = headingVector(piece.rotate);
    const standing = points[points.length - 1];
    const things = grid ? this.thingsWithSwitches(table) : [];
    for (const point of points) {
      const facing = point === standing ? TOP_SWITCH_FACE : look;
      const found =
        this.blockSwitchAt(table, point, facing) ??
        (grid ? this.thingSwitchAt(things, grid, point) : null) ??
        this.faintSwitchAt(table, grid, point, facing) ??
        this.groundSwitchAt(point);
      if (found) return found;
    }
    return null;
  });

  /** Presses the switch the hand reaches ({@link ahead}), and answers how it went; null where there is none. */
  async pressAhead(): Promise<SwitchPressAnswer | null> {
    const piece = this.firstPerson.piece();
    const held = this.ahead();
    return piece && held ? this.presses.pressAnswering(held, { presser: piece }) : null;
  }

  /**
   * Presses what a line of sight from the eye meets first, where it is a switch, and answers how it
   * went; null where it is none, or this seat does not walk the piece looked out of. A locked block
   * with a switch is pressed itself, on the face the line meets, and any other locked block, as the
   * floor, presses the ground painted where the line meets it. A block not locked is not pressed
   * through. Anything else laid on the table that carries a switch is pressed itself. A thing put out
   * of sight drawn faint nearer the eye than what the line meets on the table is pressed first, on the
   * face the line meets, where it carries a switch, and passed through where it carries none.
   */
  async pressAlong(ray: TableRay): Promise<SwitchPressAnswer | null> {
    const piece = this.firstPerson.piece();
    const table = this.firstPerson.table();
    if (!piece || !table || !this.firstPerson.canWalk()) return null;
    const hit = this.pick.landingAlong(ray);
    const faint = this.pick.faintAlong(ray);
    if (faint && (!hit || faint.t < hit.t)) {
      const struck = this.objectStore.get(faint.target.id);
      const face =
        struck instanceof Terrain && faint.target.layer === TERRAIN_PICK_LAYER
          ? blockFaceOf(struck, table.gridSize, table.gridType, faint.face)
          : WHOLE_SWITCH_FACE;
      const held = struck instanceof TabletopObject ? switchPressedOn(struck, face) : null;
      if (held) return this.presses.pressAnswering(held, { presser: piece });
    }
    if (!hit) return null;
    const struck = this.objectStore.get(hit.target.id);
    if (hit.target.layer === TERRAIN_PICK_LAYER && struck instanceof Terrain) {
      const face = blockFaceOf(struck, table.gridSize, table.gridType, hit.face);
      const held = struck.pressedSwitchOn(face);
      if (held && this.pieces.isBlockShown(struck)) return this.presses.pressAnswering(held, { presser: piece });
      if (!struck.isLocked) return null;
    } else if (struck instanceof TabletopObject && !(struck instanceof Terrain)) {
      const held = switchPressedOn(struck, WHOLE_SWITCH_FACE);
      if (held && this.pieces.isShown(struck)) return this.presses.pressAnswering(held, { presser: piece });
    }
    const x = hit.point.x + ray.direction.x * INTO_FACE_PX;
    const y = hit.point.y + ray.direction.y * INTO_FACE_PX;
    return this.presses.pressGroundAt(x, y, { presser: piece });
  }

  /**
   * The switch of a locked block at a point: on the face given, or on the side turned towards one
   * looking along the way given, else on the whole block.
   */
  private blockSwitchAt(
    table: GameTable,
    point: CellPoint,
    facing: SwitchFace | { readonly x: number; readonly y: number }
  ): BoardSwitch | null {
    for (const block of table.terrains) {
      this.objectChange.versionOf(block.identifier)();
      if (surfaceOf(block) !== 'floor' || !block.isPressable) continue;
      for (const held of switchesOf(block)) this.objectChange.versionOf(held.identifier)();
      const box = terrainBoxOf(block, table.gridSize);
      if (point.x < box.minX || point.x > box.maxX || point.y < box.minY || point.y > box.maxY) continue;
      if (!this.pieces.isBlockShown(block)) continue;
      const face = typeof facing === 'string' ? facing : blockSideFacing(block, table.gridSize, table.gridType, facing);
      const held = block.pressedSwitchOn(face);
      if (held) return held;
    }
    return null;
  }

  /**
   * The switch of a thing put out of sight that this seat draws faint at a point: of a block there on
   * the floor, the switch on the face given or turned towards one looking along the way given, else the
   * one on the whole block, whether the block is locked or not, as nothing takes hold of a thing drawn
   * faint; else that of anything else drawn faint whose cells take in the point.
   */
  private faintSwitchAt(
    table: GameTable,
    grid: CellGrid | null,
    point: CellPoint,
    facing: SwitchFace | { readonly x: number; readonly y: number }
  ): BoardSwitch | null {
    const things = this.faint.things();
    if (things.length === 0) return null;
    for (const block of this.faint.terrains()) {
      if (surfaceOf(block) !== 'floor' || !this.pieces.isBlockShown(block)) continue;
      const box = terrainBoxOf(block, table.gridSize);
      if (point.x < box.minX || point.x > box.maxX || point.y < box.minY || point.y > box.maxY) continue;
      const face = typeof facing === 'string' ? facing : blockSideFacing(block, table.gridSize, table.gridType, facing);
      const held = switchPressedOn(block, face);
      if (held) return held;
    }
    if (!grid) return null;
    const others = things.filter(
      (thing) => !(thing instanceof Terrain) && this.pieces.isShown(thing) && switchPressedOn(thing, WHOLE_SWITCH_FACE)
    );
    return this.thingSwitchAt(others, grid, point);
  }

  /**
   * What else laid on the table in view carries a switch it can be pressed by, and is shown to this
   * seat: a piece, a card, a note and the like.
   */
  private thingsWithSwitches(table: GameTable): TabletopObject[] {
    const hosts = new Set<TabletopObject>();
    for (const held of this.objectStore.getObjects<BoardSwitch>(BoardSwitch.aliasName)) {
      this.objectChange.versionOf(held.identifier)();
      const host = held.parent;
      if (!(host instanceof TabletopObject) || host instanceof Terrain || host instanceof TableTrigger) continue;
      if (!hostStandsOn(host, table)) continue;
      this.objectChange.versionOf(host.identifier)();
      if (switchPressedOn(host, WHOLE_SWITCH_FACE) && this.pieces.isShown(host)) hosts.add(host);
    }
    return [...hosts];
  }

  /** The switch of the first of the things given whose cells take in a point. */
  private thingSwitchAt(things: readonly TabletopObject[], grid: CellGrid, point: CellPoint): BoardSwitch | null {
    const cell = cellIndexAt(grid, point.x, point.y);
    if (cell < 0) return null;
    for (const thing of things) {
      if (!switchHostCells(thing, grid).has(cell)) continue;
      const held = switchPressedOn(thing, WHOLE_SWITCH_FACE);
      if (held) return held;
    }
    return null;
  }

  private groundSwitchAt(point: CellPoint): BoardSwitch | null {
    const held = this.presses.groundSwitchAt(point.x, point.y);
    if (held) this.objectChange.versionOf(held.identifier)();
    return held;
  }
}
