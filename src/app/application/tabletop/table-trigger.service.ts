import { inject, Injectable } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { StoreyViewService } from '@axe/application/tabletop/storey-view.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { CellBits } from '@axe/domain/tabletop/fog/cell-bits';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { groundInSight } from '@axe/domain/tabletop/ground-in-sight';
import { storeyOf } from '@axe/domain/tabletop/storeys/storey-tag';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TableTrigger, triggersOn } from '@axe/domain/tabletop/table-trigger';

/**
 * The ground that goes off, as this seat is allowed to see it.
 *
 * A trap nobody has found is a trap nobody is shown: the ground is on the table for everyone,
 * since whoever moves a piece has to be able to spring it, but only the master, whatever was
 * painted open, and whatever the reader's own eyes have come upon is drawn.
 */
@Injectable({ providedIn: 'root' })
export class TableTriggerService {
  private get tableSelecter(): TableSelecter {
    return TableSelecter.instance;
  }
  private readonly objectChange = inject(ObjectChangeService);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly vision = inject(VisionService);
  private readonly storeys = inject(StoreyViewService);

  /** Every piece of trigger ground on the table, whether or not this seat may see it. */
  all(): TableTrigger[] {
    this.objectChange.collectionOf(TableTrigger.aliasName)();
    this.objectChange.versionOf(this.tableSelecter.identifier)();
    const table = this.tableSelecter.viewTable;
    if (table) this.objectChange.trackFieldsAndMembers(table.identifier);
    const triggers = triggersOn(table);
    for (const trigger of triggers) this.objectChange.versionOf(trigger.identifier)();
    return triggers;
  }

  /**
   * The ones to draw of the storeys this seat is shown: everything for the master, and whatever the rest have been shown.
   *
   * Pressed ground the master has put away is the master's alone to see again, and ground laid wholly
   * where the fog still lies over ground nobody has walked to is not shown however it was painted, as
   * nothing else painted on the ground is (see `VisionService.isGroundShown`).
   */
  shown(): TableTrigger[] {
    this.objectChange.trackMyCursor();
    const all = this.all().filter((trigger) => storeyOf(trigger) <= this.storeys.shown());
    if (this.rolePermission.canSeeHidden()) return all;
    const table = this.tableSelecter.viewTable;
    const grid =
      table && table.gridSize > 0 ? cellGridOf(table.width, table.height, table.gridSize, table.gridType) : null;
    const triggers = all.filter(
      (trigger) => !trigger.pressSwitch?.retired && (grid === null || this.vision.isGroundShown(grid, trigger.rect))
    );
    if (!triggers.some((trigger) => trigger.shows === 'sight')) {
      return triggers.filter((trigger) => trigger.isShown);
    }
    const seen = this.seenCells();
    return triggers.filter(
      (trigger) =>
        trigger.isShown || (trigger.shows === 'sight' && grid !== null && groundInSight(grid, trigger.rect, seen))
    );
  }

  /**
   * The cells this reader's eyes reach, or nothing where nothing on the table is hidden.
   *
   * A table with neither dark nor fog on it hides nothing, so ground shown to whoever can see
   * it is shown to everyone, which is what the table already looks like.
   */
  private seenCells(): CellBits | null {
    return this.vision.overlayVision()?.visible ?? null;
  }
}
