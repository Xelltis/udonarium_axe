import { computed, inject, Injectable } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { BundledModelIntakeService } from '@axe/application/tabletop/bundled-model-intake.service';
import { FunctionalPaintService } from '@axe/application/tabletop/functional-paint.service';
import { GroundService } from '@axe/application/tabletop/ground.service';
import { TableHistoryService } from '@axe/application/tabletop/history/table-history.service';
import { StoreyViewService } from '@axe/application/tabletop/storey-view.service';
import { newId } from '@axe/domain/map-editor/scene';
import { isAsLaid, type LaidThings, planThings, type SceneThing } from '@axe/domain/map-editor/scene-things';
import { storeysOf } from '@axe/domain/map-editor/storeys';
import { mapOfTable, standingOnMap, withSetDown } from '@axe/domain/map-editor/table-as-map';
import type { ThingInHand } from '@axe/domain/map-editor/thing-catalogue';
import type { MapSpot } from '@axe/domain/map-editor/thing-hands';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { type CellGrid, cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import type { TableSnapshot } from '@axe/domain/tabletop/table-snapshot';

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
  private readonly ground = inject(GroundService);
  private readonly storeys = inject(StoreyViewService);

  /** Whether this seat may set anything down on the table. */
  readonly mayLay = computed(() => this.rolePermission.canEditBoard() && this.rolePermission.canMake('thing'));

  /**
   * Has the table hold the things given as they stand, `laid` being those it was read as holding: sets down what is new,
   * changes what was changed and takes off what is gone. What came to the table or was changed there since is left be.
   */
  async lay(things: readonly SceneThing[], laid: LaidThings): Promise<SetDownResult> {
    if (!this.mayLay()) return 'notAllowed';
    const written = things.filter((thing) => !isAsLaid(thing, laid));
    const models = await this.bundledModels.identifiersOf(written.flatMap(({ look }) => look.model || []));
    if ([...models.values()].some((held) => held.length < 1)) return 'modelMissing';
    const snapshot = this.paint.snapshot();
    if (!snapshot) return 'noTable';
    if (!this.mayLay()) return 'notAllowed';
    const plan = planThings(
      things,
      laid,
      snapshot.terrainBlocks,
      gridOf(snapshot),
      (model) => models.get(model) ?? model
    );
    this.history.record(() => this.paint.setDown(plan));
    if (plan.add.length + plan.change.length > 0) SoundEffect.play(PresetSound.blockPut);
    return 'done';
  }

  /** Sets one thing down where it would come to stand let go at a point of the table, in cells, on the storey seen there. */
  async setDownAt(thing: ThingInHand, at: MapSpot): Promise<SetDownResult> {
    const snapshot = this.paint.snapshot();
    if (!snapshot) return 'noTable';
    const [ground, grid] = [this.ground.surface(), gridOf(snapshot)];
    const scene = mapOfTable(snapshot, ground, newId);
    const storeys = storeysOf(scene);
    const seen = this.storeys.storeySeenAt(at.x * grid.sizePx, at.y * grid.sizePx);
    const storey = storeys[Math.min(seen, storeys.length) - 1];
    storey.things = withSetDown(storey.things ?? [], thing, at, { grid, newId });
    const { things, laid } = standingOnMap(scene, ground);
    return this.lay(things, laid);
  }
}

function gridOf({ cols, rows, cellPx, gridType }: TableSnapshot): CellGrid {
  return cellGridOf(cols, rows, cellPx, gridType);
}
