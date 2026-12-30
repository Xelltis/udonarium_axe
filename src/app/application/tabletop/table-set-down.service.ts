import { computed, inject, Injectable } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { BundledModelIntakeService } from '@axe/application/tabletop/bundled-model-intake.service';
import { FunctionalPaintService } from '@axe/application/tabletop/functional-paint.service';
import { TableHistoryService } from '@axe/application/tabletop/history/table-history.service';
import { newId } from '@axe/domain/map-editor/scene';
import { blockOfThing, type SceneThing, thingsOfBlocks } from '@axe/domain/map-editor/scene-things';
import { cellsFilledBy, isWall, type ThingInHand } from '@axe/domain/map-editor/thing-catalogue';
import type { MapSpot } from '@axe/domain/map-editor/thing-hands';
import { standOf } from '@axe/domain/map-editor/thing-stand';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';

/** What came of setting things down: done, or why nothing was. */
export type SetDownResult = 'done' | 'noTable' | 'notAllowed' | 'modelMissing';

/**
 * Sets things of the map editor's shelf down on the table in view, or takes some off it, as one action of this seat's
 * to be taken back. The models they are drawn as are held in the room first, and nothing is set down without them.
 */
@Injectable({ providedIn: 'root' })
export class TableSetDownService {
  private readonly paint = inject(FunctionalPaintService);
  private readonly bundledModels = inject(BundledModelIntakeService);
  private readonly history = inject(TableHistoryService);
  private readonly rolePermission = inject(RolePermissionService);

  /** Whether this seat may set anything down on the table. */
  readonly mayLay = computed(() => this.rolePermission.canEditBoard() && this.rolePermission.canMake('thing'));

  /** Sets things down where they stand, and takes the blocks named off the table. */
  async setDown(things: readonly SceneThing[], remove: readonly string[] = []): Promise<SetDownResult> {
    if (!this.mayLay()) return 'notAllowed';
    const models = await this.bundledModels.identifiersOf(things.flatMap(({ look }) => look.model || []));
    if ([...models.values()].some((held) => held.length < 1)) return 'modelMissing';
    const snapshot = this.paint.snapshot();
    if (!snapshot) return 'noTable';
    if (!this.mayLay()) return 'notAllowed';
    const { cols, rows, cellPx, gridType } = snapshot;
    const grid = cellGridOf(cols, rows, cellPx, gridType);
    const add = things.flatMap((thing) => {
      const block = blockOfThing(thing, grid, (model) => models.get(model) ?? model);
      return block ? [{ key: thing.id, block }] : [];
    });
    this.history.record(() => this.paint.setDown({ add, change: [], remove }));
    if (add.length > 0) SoundEffect.play(PresetSound.blockPut);
    return 'done';
  }

  /** Sets one thing down where it would come to stand let go at a point of the table, in cells. */
  async setDownAt(thing: ThingInHand, at: MapSpot): Promise<SetDownResult> {
    const snapshot = this.paint.snapshot();
    if (!snapshot) return 'noTable';
    const { cols, rows, cellPx, gridType, terrainBlocks } = snapshot;
    const grid = cellGridOf(cols, rows, cellPx, gridType);
    const { things } = thingsOfBlocks(terrainBlocks, grid, newId);
    const walls = new Set(things.filter(isWall).flatMap(cellsFilledBy));
    return this.setDown([{ ...thing, ...standOf(thing, at, grid, walls, false), id: newId() }]);
  }
}
