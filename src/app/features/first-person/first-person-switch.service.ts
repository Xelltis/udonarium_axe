import { computed, inject, Injectable } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { FirstPersonService } from '@axe/application/tabletop/first-person.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { TablePiecesService } from '@axe/application/tabletop/table-pieces.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { BoardSwitch } from '@axe/domain/tabletop/board-switch/board-switch';
import { TableRay } from '@axe/domain/tabletop/camera/table-camera';
import { CellPoint } from '@axe/domain/tabletop/fog/cell-grid';
import { TERRAIN_PICK_LAYER } from '@axe/domain/tabletop/pick/terrain-pick';
import { TableTrigger } from '@axe/domain/tabletop/table-trigger';
import { surfaceOf } from '@axe/domain/tabletop/tabletop-object';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { terrainBoxOf } from '@axe/domain/tabletop/terrain-box';
import { SwitchPressOutcome, SwitchPressService } from '@axe/features/tabletop/board-switch/switch-press.service';

/**
 * How far past the face a line of sight meets the press is taken to land, in table pixels, so that
 * a press on the side of a block lands on the cell of the block rather than on the edge between cells.
 */
const INTO_FACE_PX = 0.5;

/**
 * Presses the switches on the table from the first-person view, as the piece looked out of.
 *
 * Its hand reaches what lies just ahead of it and what it stands on (`FirstPersonService.handPoints`):
 * the switch of a block there, or of the ground painted there. A press on the view presses what the
 * line of sight through it meets first. Whichever way, the switch is pressed as it is on the table,
 * held to its reach and its sight, with the piece looked out of as the one pressing it.
 */
@Injectable({ providedIn: 'root' })
export class FirstPersonSwitchService {
  private readonly firstPerson = inject(FirstPersonService);
  private readonly presses = inject(SwitchPressService);
  private readonly pick = inject(TablePickService);
  private readonly pieces = inject(TablePiecesService);
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);

  /**
   * The switch the hand of the piece looked out of reaches, where this seat walks it: at the nearest
   * of the points it reaches, a locked block's switch, else that of the ground painted there. A block
   * or ground this seat is not shown is passed over as though it were not there.
   */
  readonly ahead = computed<BoardSwitch | null>(() => {
    const table = this.firstPerson.table();
    const points = this.firstPerson.handPoints();
    if (!table || points.length === 0 || !this.firstPerson.canWalk()) return null;
    this.objectChange.collectionOf(Terrain.aliasName)();
    this.objectChange.collectionOf(BoardSwitch.aliasName)();
    this.objectChange.collectionOf(TableTrigger.aliasName)();
    for (const point of points) {
      const found = this.blockSwitchAt(table.terrains, table.gridSize, point) ?? this.groundSwitchAt(point);
      if (found) return found;
    }
    return null;
  });

  /** Presses the switch the hand reaches ({@link ahead}), and answers how it went; null where there is none. */
  async pressAhead(): Promise<SwitchPressOutcome | null> {
    const piece = this.firstPerson.piece();
    const held = this.ahead();
    return piece && held ? this.presses.press(held, { presser: piece }) : null;
  }

  /**
   * Presses what a line of sight from the eye meets first, where it is a switch, and answers how it
   * went; null where it is none, or this seat does not walk the piece looked out of. A locked block
   * with a switch is pressed itself, and any other locked block, as the floor, presses the ground
   * painted where the line meets it. A block not locked is not pressed through.
   */
  async pressAlong(ray: TableRay): Promise<SwitchPressOutcome | null> {
    const piece = this.firstPerson.piece();
    if (!piece || !this.firstPerson.canWalk()) return null;
    const hit = this.pick.landingAlong(ray);
    if (!hit) return null;
    const block = hit.target.layer === TERRAIN_PICK_LAYER ? this.objectStore.get(hit.target.id) : null;
    if (block instanceof Terrain) {
      const held = block.pressedSwitch;
      if (held && this.pieces.isBlockShown(block)) return this.presses.press(held, { presser: piece });
      if (!block.isLocked) return null;
    }
    const x = hit.point.x + ray.direction.x * INTO_FACE_PX;
    const y = hit.point.y + ray.direction.y * INTO_FACE_PX;
    return this.presses.pressGroundAt(x, y, { presser: piece });
  }

  private blockSwitchAt(blocks: readonly Terrain[], gridSize: number, point: CellPoint): BoardSwitch | null {
    for (const block of blocks) {
      this.objectChange.versionOf(block.identifier)();
      if (surfaceOf(block) !== 'floor') continue;
      const held = block.pressedSwitch;
      if (!held) continue;
      this.objectChange.versionOf(held.identifier)();
      const box = terrainBoxOf(block, gridSize);
      if (point.x < box.minX || point.x > box.maxX || point.y < box.minY || point.y > box.maxY) continue;
      if (this.pieces.isBlockShown(block)) return held;
    }
    return null;
  }

  private groundSwitchAt(point: CellPoint): BoardSwitch | null {
    const held = this.presses.groundSwitchAt(point.x, point.y);
    if (held) this.objectChange.versionOf(held.identifier)();
    return held;
  }
}
